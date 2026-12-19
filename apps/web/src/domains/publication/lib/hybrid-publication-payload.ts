import { DEFAULT_QUIZ_PASSING_SCORE } from "../../materials/lib/quiz-policy";
import { academyQuizzes } from "../../course-delivery/lib/session-quality";
import { z } from "zod";
import { selectLatestComponentsByType } from "../../materials/lib/material-component-versions";
import { academyLessonId, academyScope } from "../../course-delivery/lib/academy-scope";
import { buildHybridSessionTemplate } from "../../course-delivery/services/delivery-live-payload";
import type { DeliveryContext } from "../../course-delivery/services/delivery-repository";
import type { DeliveryWorkspace } from "../../course-delivery/types/delivery.schemas";
import { hybridPublicationPackageSchema, type HybridPublicationPackage } from "../contracts/hybrid-publication-package";
import type { HybridPublicationAsset } from "../contracts/hybrid-publication-preparation";
import type { PublicationDataResult, PublicationLesson, PublicationRequestRecord } from "../types/publication.types";
import { resolveHybridHostedVideo } from "./hybrid-publication-video";
import { buildActivities, buildTranscription, getArtifactDescription, readQuizQuestions, transformQuizContent } from "./publication-payload-builders";

const curriculumSchema = z.array(z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1),
  lessons: z.array(z.object({ id: z.string().trim().min(1).optional(), title: z.string().trim().min(1) })),
}));

type AsyncLesson = HybridPublicationPackage["lessons"][number];
type FileResolver = (input: {
  path: string; lessonId: string; purpose: "video" | "attachment"; expectedSha256?: string;
}) => Promise<HybridPublicationAsset>;

const quizMetadataSchema = z.object({
  title: z.string().trim().min(1),
  passing_score: z.number().min(0).max(100).optional(),
});

const quizQuestionsSchema = z.array(z.object({
  id: z.string().trim().min(1),
}).passthrough()).min(1);

function hybridQuiz(lesson: PublicationLesson, id: string, content: unknown): AsyncLesson["activities"][number] {
  const metadata = quizMetadataSchema.safeParse(content);
  const questions = quizQuestionsSchema.safeParse(readQuizQuestions(content));
  const label = `La evaluación de «${lesson.title}»`;
  if (!metadata.success) throw new Error(`${label} requiere un título y una calificación mínima válida.`);
  if (!questions.success) throw new Error(`${label} requiere preguntas con identificadores.`);

  const normalized = transformQuizContent({
    ...metadata.data,
    questions: questions.data.map(question => {
      const type = String(question.questionType || question.question_type || question.type || "multiple_choice").toLowerCase();
      const trueFalse = ["true_false", "true-false", "truefalse", "verdadero_falso"].includes(type);
      if (!trueFalse && type !== "multiple_choice") {
        throw new Error(`${label} incluye una pregunta de tipo ${type} que Academy no admite en el envío híbrido.`);
      }
      if (trueFalse && (question.options == null || (Array.isArray(question.options) && question.options.length === 0))) {
        return { ...question, questionType: "true_false", options: ["Verdadero", "Falso"] };
      }
      return question;
    }),
  });
  if (!normalized.questions?.length) throw new Error(`${label} no tiene preguntas vigentes.`);
  return {
    id, type: "quiz", title: metadata.data.title, passing_score: metadata.data.passing_score ?? normalized.passing_score,
    questions: normalized.questions.map(({ id, question, options, correctAnswer, explanation, points }) => ({
      id, question, options, correct_answer: correctAnswer, explanation, points,
    })),
  };
}

function activitiesFor(lesson: PublicationLesson): AsyncLesson["activities"] {
  return selectLatestComponentsByType(lesson.components).flatMap<AsyncLesson["activities"][number]>(component => {
    const id = component.type.toLowerCase();
    if (component.type === "QUIZ") {
      return [hybridQuiz(lesson, id, component.content)];
    }
    const activities = buildActivities([component]);
    if (["READING", "EXERCISE", "DEMO_GUIDE", "DIALOGUE"].includes(component.type) && !activities.length) {
      throw new Error("Un componente aprobado de Academy no contiene una actividad publicable.");
    }
    return activities.map(activity => {
      if (activity.type === "ai_chat") {
        const configuration = z.object({ interactionType: z.literal("soflia_dialogue") }).passthrough().parse(activity.activity_config);
        return { id, type: "ai_chat", title: activity.title, configuration };
      }
      const body = typeof activity.data === "string" ? activity.data : activity.data.content;
      return {
        id, type: component.type === "READING" ? "reading" : "exercise", title: activity.title,
        body: z.string().min(1).parse(body),
      };
    });
  });
}

async function videoFor(lesson: PublicationLesson, request: PublicationRequestRecord, resolveFile: FileResolver) {
  const mapping = request.lesson_videos[lesson.id];
  const duration_seconds = Math.round(mapping?.duration || lesson.auto_duration || 0);
  if (!Number.isFinite(duration_seconds) || duration_seconds < 1) {
    throw new Error(`Confirma la duración del video de ${lesson.title}.`);
  }
  const videoPath = mapping?.video_id || lesson.auto_video_url;
  if (!videoPath) throw new Error(`Asigna el video aprobado de ${lesson.title}.`);
  const hosted = resolveHybridHostedVideo(videoPath, mapping?.video_provider);
  if (hosted) return { duration_seconds, video: hosted };
  if (mapping?.video_provider === "youtube" || mapping?.video_provider === "vimeo") {
    const provider = mapping.video_provider === "youtube" ? "YouTube" : "Vimeo";
    throw new Error(`El video de «${lesson.title}» requiere un ID o enlace válido de ${provider}.`);
  }
  const asset = await resolveFile({ path: videoPath, lessonId: lesson.id, purpose: "video" });
  return { duration_seconds, video: { provider: "file" as const, asset_id: asset.id } };
}

export async function buildHybridPublicationPackage(input: {
  workspace: DeliveryWorkspace;
  context: Pick<DeliveryContext, "modules" | "sources">;
  publication: PublicationDataResult & { request: PublicationRequestRecord };
  organizationSlug: string;
  instructorId: string;
  publicationId: string;
  publicationRevision: number;
  resolveFile: FileResolver;
}): Promise<HybridPublicationPackage> {
  const { workspace, context, publication, resolveFile } = input;
  const { document } = workspace;
  if (document.config.mode !== "HYBRID" || !document.hybridRoute || publication.artifact.id !== workspace.artifact_id) {
    throw new Error("El paquete no corresponde al taller híbrido vigente.");
  }
  const scope = academyScope(document, context.modules);
  const storedCurriculum = curriculumSchema.parse(context.modules);
  // Los IDs históricos dependen del orden. Una revisión posterior necesita IDs guardados.
  if (input.publicationRevision > 1 && storedCurriculum.some(module => !module.id || module.lessons.some(lesson => !lesson.id))) {
    throw new Error("El temario histórico requiere identificadores guardados antes de publicar otra revisión.");
  }
  const curriculum = curriculumSchema.parse(scope.curriculum).map(module => ({
    module_id: module.id, title: module.title,
    lessons: module.lessons.map(lesson => ({ lesson_id: lesson.id, title: lesson.title })),
  }));
  const approvedLessons = new Map(publication.lessons.map(lesson => [academyLessonId(lesson.id), lesson]));
  const { request } = publication;
  const selected = request.selected_lessons && new Set(request.selected_lessons.map(academyLessonId));
  if (approvedLessons.size !== publication.lessons.length || approvedLessons.size !== scope.lessonIds.length ||
    scope.lessonIds.some(id => !approvedLessons.has(id)) ||
    (selected && (selected.size !== scope.lessonIds.length || scope.lessonIds.some(id => !selected.has(id))))) {
    throw new Error("La selección de lecciones debe coincidir con el tramo de Academy del recorrido aprobado.");
  }

  const assets = new Map<string, HybridPublicationAsset>();
  const collectFile: FileResolver = async reference => {
    let asset: HybridPublicationAsset;
    try {
      asset = await resolveFile(reference);
    } catch (error) {
      const title = approvedLessons.get(academyLessonId(reference.lessonId))?.title ?? reference.lessonId;
      const type = reference.purpose === "video" ? "Video" : "Adjunto";
      const message = error instanceof Error ? error.message : "No se pudo comprobar el archivo aprobado.";
      throw new Error(`${type} de «${title}»: ${message}`, { cause: error });
    }
    if (reference.expectedSha256 && asset.sha256 !== reference.expectedSha256) {
      throw new Error("La huella del archivo ya no coincide con la aprobación.");
    }
    const prior = assets.get(asset.id);
    if (prior && (prior.sha256 !== asset.sha256 || prior.mime !== asset.mime || prior.bytes !== asset.bytes)) {
      throw new Error("Un identificador de archivo refiere binarios distintos.");
    }
    assets.set(asset.id, asset);
    return asset;
  };
  const sessionQuizzes = new Map<string, AsyncLesson["activities"]>();
  if (academyQuizzes(document.config)) {
    for (const session of document.agenda) {
      const plan = document.plans[session.id];
      const target = plan?.quizLessonId;
      const quizzes = document.materials[session.id]?.quizzes;
      if (!target || !approvedLessons.has(target) || !plan.nexusLinks.some(link => link.lessonId === target) || !quizzes?.length) {
        throw new Error("Revisa el destino de los quizzes en las lecciones vigentes de Academy.");
      }
      const activities = sessionQuizzes.get(target) || [];
      activities.push({
        id: "session-" + session.id, title: session.title, type: "quiz", passing_score: DEFAULT_QUIZ_PASSING_SCORE,
        questions: quizzes.map(quiz => ({
          id: quiz.id, question: quiz.question, options: quiz.options, correct_answer: quiz.options[quiz.correct],
          explanation: quiz.explanation, points: 1,
        })),
      });
      sessionQuizzes.set(target, activities);
    }
  }
  const lessons = [];
  for (const lessonId of scope.lessonIds) {
    const lesson = approvedLessons.get(lessonId)!;
    const files = (publication.materialsPackage?.files || []).filter(file => academyLessonId(file.lesson_id) === lessonId);
    const attachments = [];
    for (const file of files) {
      if (!/^[a-f0-9]{64}$/.test(file.hash)) throw new Error("El archivo aprobado requiere una huella SHA-256.");
      const asset = await collectFile({ path: file.path, lessonId: lesson.id, purpose: "attachment", expectedSha256: file.hash });
      attachments.push({ id: file.component.toLowerCase(), asset_id: asset.id, title: `Recurso: ${file.component}` });
    }
    lessons.push({
      lesson_id: lessonId, ...(await videoFor(lesson, request, collectFile)), attachments,
      summary: lesson.summary ?? "", transcription: buildTranscription(lesson.components), activities: [...activitiesFor(lesson), ...(sessionQuizzes.get(lessonId) || [])],
    });
  }

  const preparationRevision = document.materialsApproval?.revision;
  const sessions = document.agenda.map(session => ({
    session_id: session.id, title: session.title, minutes: session.minutes, preparation_revision: preparationRevision,
    coverage: session.coverage.map(item => ({ lesson_id: item.lessonId, review: item.review })),
  }));
  return hybridPublicationPackageSchema.parse({
    source: {
      platform: "courseengine", version: "2.0", organization_id: workspace.organization_id, organization_slug: input.organizationSlug,
      artifact_id: workspace.artifact_id, publication_id: input.publicationId, revision: input.publicationRevision,
    },
    course: {
      title: publication.artifact.title, slug: request.slug, description: getArtifactDescription(publication.artifact),
      instructor_id: input.instructorId, category: request.category, level: request.level,
      ...(request.thumbnail_url ? { thumbnail_url: request.thumbnail_url } : {}),
    },
    delivery: {
      mode: "HYBRID", approach: document.config.approach, curriculum, academy_lesson_ids: scope.lessonIds, sessions,
      route: document.hybridRoute.map(segment => segment.kind === "SYNCHRONOUS"
        ? { kind: segment.kind, session_id: segment.sessionId }
        : { kind: segment.kind, segment_id: segment.id, title: segment.title, minutes: segment.minutes, lesson_ids: segment.lessonIds }),
    },
    lessons,
    assets: [...assets.values()],
    session_preparations: document.agenda.map(session => ({
      session_id: session.id, revision: preparationRevision,
      template: buildHybridSessionTemplate(workspace, session.id, context),
    })),
  });
}
