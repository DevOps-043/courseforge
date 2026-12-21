import { createHash } from "node:crypto";
import { enginePreparationSchema, enginePreparationRevision, engineSessionTemplateSchema } from "../types/engine-preparation.contract";
import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { composeSessionDocuments } from "./delivery-documents";
import type { DeliveryContext } from "./delivery-repository";
import { hybridPlanIssues } from "../lib/hybrid-route";
import { academyQuizzes, sessionReviewIssues } from "../lib/session-quality";
import { sessionQuizIssues } from "../lib/session-quiz-policy";
import { planIssues, sessionSources } from "../lib/delivery-policy";
import { practiceInstructionsForDelivery, practiceLengthIssues } from "../lib/delivery-practice-policy";

export class DeliveryTemplateValidationError extends Error {}

type SessionContext = Pick<DeliveryContext, "sources"> & Partial<Pick<DeliveryContext, "lessons">>;

function stableId(key: string) {
  const value = createHash("sha256").update(key).digest("hex");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-5${value.slice(13, 16)}-a${value.slice(17, 20)}-${value.slice(20, 32)}`;
}

function sessionContent(
  workspace: DeliveryWorkspace,
  sourceSessionId: string,
  context?: SessionContext,
) {
  if (workspace.document.config.mode === "NEXUS") throw new Error("El curso utiliza publicación Nexus.");
  const session = workspace.document.agenda.find(item => item.id === sourceSessionId);
  const material = workspace.document.materials[sourceSessionId];
  const plan = workspace.document.plans[sourceSessionId];
  if (!session || !material || !plan) throw new Error("Elige una sesión con plan y materiales completos.");
  if (material.documents && !context) throw new Error("Verifica las fuentes antes de preparar los documentos.");
  const quizIssues = sessionQuizIssues(plan, material, context ? sessionSources(session, context.sources).map(source => source.id) : undefined);
  if (quizIssues.length) throw new Error(quizIssues.join(" "));
  const practiceIssues = practiceLengthIssues(material.activities);
  if (practiceIssues.length) throw new DeliveryTemplateValidationError(`${session.title}. ${practiceIssues.join(" ")}`);

  const issues = [...planIssues(session, plan, workspace.document.config, context?.lessons), ...hybridPlanIssues(workspace.document, session, plan), ...sessionReviewIssues(workspace.document, session, material, context?.lessons)];
  if (issues.length) throw new Error("Revisa tiempos y contenido. " + issues.join(" "));

  const scenes = material.slides.map((slide, index) => ({
    id: stableId(`${sourceSessionId}:slide:${index}`),
    name: `Lámina ${index + 1}`,
    kind: "slide" as const,
    title: slide.title,
    description: slide.points.join("\n"),
  }));
  const practices = material.activities.map(activity => ({
    id: stableId(`${sourceSessionId}:activity:${activity.id}`),
    title: activity.title,
    instructions: practiceInstructionsForDelivery(activity),
  }));
  const practiceIds = new Map(material.activities.map((activity, index) => [activity.id, practices[index].id]));
  return {
    scenes, practices, materials: [],
    quizzes: academyQuizzes(workspace.document.config) ? [] : material.quizzes!.map(quiz => ({
      id: stableId(`${sourceSessionId}:quiz:${quiz.id}`),
      question: quiz.question, options: quiz.options, correct: quiz.correct,
    })),
    preparation: {
      ...(material.documents && context ? { documents: composeSessionDocuments(workspace, session, plan, material, context) } : {}),
      minutes: session.minutes,
      blocks: plan.blocks.map(block => ({
        id: block.id, purpose: block.purpose, minutes: block.minutes,
        explanation: block.explanation, activity: block.activity, criteria: block.criteria,
        practice_ids: practiceIds.has(block.id) ? [practiceIds.get(block.id)!] : [],
      })),
      speaker_notes: material.slides.flatMap((slide, index) => slide.notes.trim()
        ? [{ scene_id: scenes[index].id, content: slide.notes.trim() }] : []),
    },
  };
}

export function buildHybridSessionTemplate(workspace: DeliveryWorkspace, sessionId: string, context: SessionContext) {
  const content = sessionContent(workspace, sessionId, context);
  const result = engineSessionTemplateSchema.safeParse(content);
  if (result.success) return result.data;
  const session = workspace.document.agenda.find(item => item.id === sessionId);
  const issues = result.error.issues.map(issue => {
    const [area, group, index, audience, sectionIndex, field] = issue.path;
    const document = area === "preparation" && group === "documents" && typeof index === "number"
      ? content.preparation.documents?.[index]
      : undefined;
    if (document && (audience === "participant_sections" || audience === "facilitator_sections") &&
        typeof sectionIndex === "number" && field === "heading" && issue.code === "too_big") {
      const scope = audience === "participant_sections" ? "participantes" : "instructor";
      return `${document.title}, sección ${sectionIndex + 1} de ${scope}: acorta el encabezado a ${issue.maximum} caracteres como máximo.`;
    }
    const location = issue.path.map(String).join(".") || "preparación";
    return issue.code === "too_big"
      ? `${location}: supera el máximo permitido (${issue.maximum}).`
      : `${location}: no cumple el contrato de preparación.`;
  });
  throw new DeliveryTemplateValidationError(`${session?.title || "Sesión"}. ${issues.join(" ")}`);
}

export function buildEnginePreparation(
  workspace: DeliveryWorkspace,
  sourceSessionId: string,
  target: { organization_slug: string; session_id: string; course_id: string },
  actorId: string,
  context?: SessionContext,
) {
  const result = enginePreparationSchema.safeParse({
    version: 1, actor_id: actorId, artifact_id: workspace.artifact_id,
    source_session_id: sourceSessionId, source_revision: workspace.revision,
    organization_slug: target.organization_slug, session_id: target.session_id,
    manifest: {
      version: 1,
      course_id: target.course_id,
      revision: enginePreparationRevision(workspace.artifact_id, sourceSessionId, workspace.revision),
      ...sessionContent(workspace, sourceSessionId, context),
    },
  });
  if (!result.success) {
    throw new Error("Adapta la preparación al aula: hasta 12 láminas (título 160 y contenido 500 caracteres) y 20 prácticas (título 160 e instrucciones 2000). Revisa los tiempos e identificadores del plan. No se envió contenido parcial.");
  }
  return result.data;
}
