import { Handler } from "@netlify/functions";
import { prepareCourseGeneration, attestCourseGeneration, assertCourseGenerationCurrent } from "../../src/domains/course-sources/course-source-generation.service";
import { courseSourcePrompt } from "../../src/domains/course-sources/course-source-generation";
import { CourseSourceError, sourceGroundingFailure } from "../../src/domains/course-sources/course-source-error";
import { generateObject } from "ai";
import { COURSE_TEXT_MODELS, getTextModelProvider, isOpenAiReasoningModel, withTextModelFallback } from "../../src/shared/ai/text-model-provider";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolvePromptWithFallback } from "../../src/shared/config/prompts/prompt-resolver.service";
import { GLOBAL_VIDEO_DURATION_PROMPTS } from "../../src/shared/config/prompts/global-video-duration.prompts";
import {
  INSTRUCTIONAL_PLAN_CONTEXT_PROMPT_CODE,
  INSTRUCTIONAL_PLAN_SYSTEM_PROMPT_CODE,
  instructionalPlanContextPromptDefault,
  renderPromptTemplate,
} from "../../src/shared/config/prompts/pipeline.prompts";
import {
  createServiceRoleClient,
  getSupabaseServiceKey,
  getSupabaseUrl,
  resolveAiModel,
  resolveModelSetting,
} from "./shared/bootstrap";
import { getErrorMessage } from "./shared/errors";
import { backgroundGuardFailureResponse, methodNotAllowedResponse, parseVerifiedBackgroundBody } from "./shared/http";
import {
  resolveArtifactVideoDurationPolicy,
  type VideoDurationPolicy,
} from "../../src/domains/video-duration/video-duration-policy";
import { applyVideoDurationPolicyToPlan } from "../../src/domains/video-duration/video-duration-plan";
import {
  canIteratePlan,
  getPlanIterationCount,
  getNextPlanIteration,
  getPreviousPlanIteration,
  PLAN_MAX_ITERATIONS,
} from "../../src/domains/plan/lib/plan-iteration";
import {
  GeneratedInstructionalPlanSchema,
  type GeneratedInstructionalPlanBlocker,
  type GeneratedInstructionalPlanLesson,
} from "../../src/domains/plan/lib/instructional-plan-generation.schema";
import { ACADEMY_DOCUMENTARY_PLAN_RULES, buildAcademyDocumentaryRepair, buildInstructionalPlanContextPrompt } from "../../src/domains/plan/lib/instructional-plan-prompt";
import { PIPELINE_GENERATION_LIMITS } from "../../src/lib/pipeline-generation-policy";
import { getInstructionalPlanCompletenessIssues } from "../../src/domains/plan/lib/plan-completeness";
import { alignPlanLessonsById } from "../../src/domains/plan/lib/plan-lesson-identity";
import { readSyllabusWithOrigin } from "../../src/domains/syllabus/services/syllabus-workflow-read";
import { readAcademyScope } from "../../src/domains/course-delivery/services/academy-scope.server";
import { assertAcademyPlans } from "../../src/domains/course-delivery/lib/academy-scope";
import { recordAiFailure, recordAiSdkUsage } from "../../src/shared/ai/usage-telemetry";

type BackgroundSupabaseClient = SupabaseClient;
type GeneratedLessonPlan = GeneratedInstructionalPlanLesson;
type GeneratedBlocker = GeneratedInstructionalPlanBlocker;

interface RequestBody {
  artifactId?: string;
  customPrompt?: string;
  iterationInstructions?: string;
  iterationNumber?: number;
  organizationId?: string | null;
  useCustomPrompt?: boolean;
}

interface ArtifactRecord {
  generation_metadata?: unknown;
  idea_central: string;
  nombres?: string[] | null;
  organization_id?: string | null;
}

interface SyllabusLessonRecord {
  topics?: string[];
  estimated_minutes?: number | null;
  id: string;
  objective_specific?: string | null;
  title: string;
}

interface SyllabusModuleRecord {
  delivery_module_index?: number;
  id?: string | null;
  lessons?: SyllabusLessonRecord[] | null;
  title: string;
}

interface SyllabusRecord {
  modules?: unknown;
  state?: string;
  input_mode?: string;
  content_version?: number;
}

function createBackgroundSupabaseClient() {
  return createClient(getSupabaseUrl(), getSupabaseServiceKey());
}

function normalizeSyllabusModules(rawModules: unknown): SyllabusModuleRecord[] {
  if (!Array.isArray(rawModules)) {
    throw new Error("Syllabus modules is empty or not an array.");
  }

  const modules = rawModules as SyllabusModuleRecord[];
  if (modules.length === 0) {
    throw new Error("Syllabus modules is empty or not an array.");
  }

  return modules;
}

function renderLessonsText(lessons: SyllabusLessonRecord[]) {
  return lessons
    .map(
      (lesson, index) =>
        `${index + 1}. ID: ${lesson.id}\n   Leccion: ${lesson.title}\n   Temas obligatorios: ${(lesson.topics || []).join("; ")}\n   OA Original: ${lesson.objective_specific || "N/A"}\n   Tiempo total estimado de aprendizaje: ${lesson.estimated_minutes || "N/A"} minutos`,
    )
    .join("\n\n");
}

async function prepareInstructionalPlanRecord(
  supabase: BackgroundSupabaseClient,
  artifactId: string,
  reservedIteration?: number,
) {
  const { data: existingPlan, error: lookupError } = await supabase
    .from("instructional_plans")
    .select("id, iteration_count, lesson_plans")
    .eq("artifact_id", artifactId)
    .maybeSingle();

  if (lookupError) {
    throw lookupError;
  }

  const currentIteration = getPlanIterationCount(
    existingPlan?.iteration_count,
    Array.isArray(existingPlan?.lesson_plans) &&
      existingPlan.lesson_plans.length > 0,
  );
  const nextIteration =
    reservedIteration === undefined
      ? getNextPlanIteration(currentIteration)
      : reservedIteration;

  if (
    !Number.isInteger(nextIteration) ||
    nextIteration < 1 ||
    nextIteration > PLAN_MAX_ITERATIONS
  ) {
    throw new Error("Numero de iteracion del plan invalido.");
  }

  if (reservedIteration === undefined && !canIteratePlan(currentIteration)) {
    throw new Error(
      `El plan instruccional alcanzo el limite de ${PLAN_MAX_ITERATIONS} iteraciones.`,
    );
  }

  if (existingPlan) {
    let reservationQuery = supabase
      .from("instructional_plans")
      .update({
        validation: null,
        last_error: null,
        state: "STEP_PROCESSING",
        iteration_count: nextIteration,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingPlan.id);

    if (reservedIteration === undefined) {
      reservationQuery = reservationQuery.eq(
        "iteration_count",
        existingPlan.iteration_count || 0,
      );
    } else {
      reservationQuery = reservationQuery.eq(
        "iteration_count",
        reservedIteration,
      );
    }

    const { data: preparedPlan, error: reservationError } =
      await reservationQuery.select("id").maybeSingle();

    if (reservationError) {
      throw reservationError;
    }
    if (!preparedPlan) {
      throw new Error("Otra iteracion del plan fue iniciada al mismo tiempo.");
    }
    return nextIteration;
  }

  const { error: insertError } = await supabase
    .from("instructional_plans")
    .insert({
      artifact_id: artifactId,
      lesson_plans: [],
      blockers: [],
      validation: null,
      last_error: null,
      state: "STEP_PROCESSING",
      iteration_count: nextIteration,
    });

  if (insertError) {
    throw insertError;
  }

  return nextIteration;
}

async function generateModulePlans(params: {
  artifact: ArtifactRecord;
  contextPromptTemplate: string;
  module: SyllabusModuleRecord;
  moduleIndex: number;
  modelName: string;
  systemPromptTemplate: string;
  temperature: number;
  videoDurationPolicy: VideoDurationPolicy;
  artifactId: string;
  attempt: number;
  organizationId?: string | null;
  supabase: SupabaseClient;
  privateSources?: boolean;
  sourceInstructions?: string;
  deadline?: number;
}) {
  const {
    artifact,
    contextPromptTemplate,
    module,
    moduleIndex,
    modelName,
    systemPromptTemplate,
    temperature,
    videoDurationPolicy,
    artifactId,
    attempt,
    organizationId,
    supabase,
  } = params;
  const lessons = module.lessons || [];
  const lessonsText = renderLessonsText(lessons);
  const promptVariables = {
    courseName: artifact.nombres?.[0] || artifact.idea_central,
    currentModule: module.title,
    ideaCentral: artifact.idea_central,
    lessonCount: lessons.length,
    lessonsText,
  };
  const finalSystemPrompt = renderPromptTemplate(
    systemPromptTemplate,
    promptVariables,
  );
  const finalContextPrompt = renderPromptTemplate(
    contextPromptTemplate,
    promptVariables,
  );

  const startedAt = Date.now();
  const timeoutMs = params.deadline === undefined ? undefined : Math.min(PIPELINE_GENERATION_LIMITS.requestTimeoutMs, params.deadline - startedAt);
  if (timeoutMs !== undefined && timeoutMs < 1000) throw new Error("Se agotó el tiempo para generar el plan documental de Academy.");
  let result;
  try {
    result = await generateObject({
      model: resolveAiModel(modelName),
      schema: GeneratedInstructionalPlanSchema,
      prompt: `${finalSystemPrompt}\n\nMODULO ACTUAL: ${module.title}\n${finalContextPrompt}${params.sourceInstructions ?? ""}`,
      ...(isOpenAiReasoningModel(modelName) ? {} : { temperature }),
      ...(getTextModelProvider(modelName) === "openai" ? { providerOptions: { openai: { store: false } } } : {}),
      maxRetries: 0,
      ...(timeoutMs === undefined ? {} : { abortSignal: AbortSignal.timeout(timeoutMs) }),
    });
  } catch (failure) {
    const error = params.privateSources ? new Error("El proveedor no pudo generar el plan documental. No se registra su contenido.") : failure;
    await recordAiFailure({
      context: {
        artifactId,
        attempt,
        operation: "generate_instructional_plan_module",
        organizationId,
        pipelineStep: "PLAN",
      },
      error,
      model: modelName,
      provider: "openai",
      startedAt,
      supabase,
    });
    throw error;
  }
  await recordAiSdkUsage({
    context: {
      artifactId,
      attempt,
      operation: "generate_instructional_plan_module",
      organizationId,
      pipelineStep: "PLAN",
    },
    model: modelName,
    startedAt,
    supabase,
    usage: result.usage,
  });

  const identifiedLessons = lessons.map((lesson, lessonIndex) => ({ ...lesson, id: lesson.id || `lesson-${moduleIndex + 1}-${lessonIndex + 1}` }));
  const orderedPlans = alignPlanLessonsById(identifiedLessons, result.object.lesson_plans);
  const moduleLessonPlans = orderedPlans.map((lessonPlan, lessonIndex) => {
    const syllabusLesson = lessons[lessonIndex];
    return {
      ...lessonPlan,
      // IDs are pipeline keys, not generative content. Preserve the syllabus
      // identity even if the model emits the literal string "undefined".
      lesson_id:
        syllabusLesson?.id ||
        `lesson-${moduleIndex + 1}-${lessonIndex + 1}`,
      lesson_title: syllabusLesson?.title || lessonPlan.lesson_title,
      module_id: module.id || `mod-${moduleIndex}`,
      module_title: module.title,
      module_index: moduleIndex,
    };
  }) as GeneratedLessonPlan[];
  const lessonPlans = applyVideoDurationPolicyToPlan(
    moduleLessonPlans,
    videoDurationPolicy,
  ) as GeneratedLessonPlan[];

  return {
    blockers: result.object.blockers as GeneratedBlocker[],
    lessonPlans,
  };
}

export const handler: Handler = async (event) => {
  const documentaryDeadline = Date.now() + 13 * 60_000;
  if (event.httpMethod !== "POST") {
    return methodNotAllowedResponse();
  }

  let artifactId: string | undefined;
  let activeIteration: number | undefined;
  let supabase: BackgroundSupabaseClient | undefined;
  let body: RequestBody;
  try {
    body = await parseVerifiedBackgroundBody(event);
  } catch (error) {
    return backgroundGuardFailureResponse(error);
  }

  try {
    artifactId = body.artifactId;
    activeIteration = body.iterationNumber;

    if (!artifactId) {
      return { statusCode: 400, body: "Missing required fields" };
    }

    console.log(
      `[Background Job] Starting Instructional Plan generation for artifacts/${artifactId}`,
    );

    supabase = createBackgroundSupabaseClient();

    const [
      { data: rawArtifact, error: artifactError },
      { data: rawSyllabus, error: syllabusError },
    ] = await Promise.all([
      supabase.from("artifacts").select("*").eq("id", artifactId).single(),
      readSyllabusWithOrigin(supabase, artifactId, "modules,state"),
    ]);

    if (artifactError || !rawArtifact) {
      throw new Error(`Artifact not found: ${artifactError?.message}`);
    }

    if (rawArtifact.organization_id !== (body.organizationId ?? null)) {
      return { statusCode: 404, body: "Artifact not found" };
    }

    if (syllabusError) {
      throw new Error(`Syllabus not found: ${syllabusError.message}`);
    }

    const syllabusRecord = (rawSyllabus || null) as SyllabusRecord | null;
    if (!syllabusRecord?.modules) {
      throw new Error("Syllabus record has no modules.");
    }
    if (syllabusRecord.input_mode === "PROVIDED_SYLLABUS" && syllabusRecord.state !== "STEP_APPROVED") {
      throw new Error("Aprueba el temario importado antes de generar el plan.");
    }

    const artifact = rawArtifact as ArtifactRecord;
    const videoDurationPolicy = resolveArtifactVideoDurationPolicy(
      artifact.generation_metadata,
    );
    const academy = await readAcademyScope(supabase, artifactId, artifact.organization_id || undefined);
    const syllabusModules = normalizeSyllabusModules(academy.modules);

    const promptOrganizationId = artifact.organization_id || null;
    const [systemPromptTemplate, contextPromptTemplateFromDb] =
      await Promise.all([
        resolvePromptWithFallback(
          supabase,
          INSTRUCTIONAL_PLAN_SYSTEM_PROMPT_CODE,
          GLOBAL_VIDEO_DURATION_PROMPTS.INSTRUCTIONAL_PLAN_SYSTEM,
          promptOrganizationId,
        ),
        resolvePromptWithFallback(
          supabase,
          INSTRUCTIONAL_PLAN_CONTEXT_PROMPT_CODE,
          instructionalPlanContextPromptDefault,
          promptOrganizationId,
        ),
      ]);

    const configuredContextPrompt = buildInstructionalPlanContextPrompt({
      configuredPrompt: contextPromptTemplateFromDb || instructionalPlanContextPromptDefault,
      customPrompt: body.customPrompt,
      iterationInstructions: body.iterationInstructions,
      useCustomPrompt: body.useCustomPrompt,
    });

    const iterationNumber = await prepareInstructionalPlanRecord(
      supabase,
      artifactId,
      body.iterationNumber,
    );
    activeIteration = iterationNumber;
    const sourceContext = await prepareCourseGeneration(supabase, artifactId, "PLAN", null, undefined, `plan:${iterationNumber}`, { modules: syllabusRecord.modules });
    const sourceInstructions = sourceContext ? `\n\n${ACADEMY_DOCUMENTARY_PLAN_RULES}${courseSourcePrompt(sourceContext)}` : "";
    if (syllabusRecord.input_mode === "PROVIDED_SYLLABUS") {
      const { error: versionError } = await supabase.from("instructional_plans")
        .update({ syllabus_content_version: sourceContext?.syllabusVersion ?? syllabusRecord.content_version }).eq("artifact_id", artifactId).eq("iteration_count", iterationNumber);
      if (versionError) throw versionError;
    }

    const modelConfig = await resolveModelSetting(
      createServiceRoleClient(),
      "INSTRUCTIONAL_PLAN",
      {
        ...COURSE_TEXT_MODELS,
        temperature: 0.7,
        thinkingLevel: "medium",
      },
      promptOrganizationId,
    );
    const modelName = modelConfig.model;
    const generationArtifactId = artifactId;
    const generationAdmin = supabase;
    console.log(
      `[Background Job] Starting incremental generation with ${modelName}`,
    );

    const generatePlan = async (repair?: { explanation: string; previous: GeneratedLessonPlan[] }) => {
      const allGeneratedPlans: GeneratedLessonPlan[] = [];
      const allBlockers: GeneratedBlocker[] = [];

      for (
        let moduleIndex = 0;
        moduleIndex < syllabusModules.length;
        moduleIndex++
      ) {
        const module = syllabusModules[moduleIndex];
        const lessons = module.lessons || [];
        if (lessons.length === 0) {
          continue;
        }

        console.log(
          `[Background Job] Processing Module ${moduleIndex + 1}/${syllabusModules.length}: ${module.title} (${lessons.length} lessons)`,
        );

        try {
          await assertCourseGenerationCurrent(generationAdmin, sourceContext);
          const repairInstructions = repair ? `\n\n${buildAcademyDocumentaryRepair(repair.explanation, repair.previous.filter(plan => lessons.some(lesson => lesson.id === plan.lesson_id)))}` : "";
          const moduleResult = await withTextModelFallback(repair ? modelConfig.fallbackModel : modelName, repair ? modelName : modelConfig.fallbackModel, selectedModel => generateModulePlans({
            artifactId: generationArtifactId,
            attempt: iterationNumber,
            artifact,
            contextPromptTemplate: configuredContextPrompt,
            module,
            moduleIndex: module.delivery_module_index ?? moduleIndex,
            modelName: selectedModel,
            systemPromptTemplate,
            temperature: modelConfig.temperature,
            videoDurationPolicy,
            privateSources: Boolean(sourceContext),
            sourceInstructions: sourceInstructions + repairInstructions,
            deadline: sourceContext ? documentaryDeadline : undefined,
            organizationId: promptOrganizationId,
            supabase: generationAdmin,
          }));

          allGeneratedPlans.push(...moduleResult.lessonPlans.map(lesson => ({ ...lesson,
            ...(academy.routeHash ? { delivery_route_hash: academy.routeHash } : {}),
          })));
          allBlockers.push(...moduleResult.blockers);

          const { data: heartbeat, error: heartbeatError } = await generationAdmin
            .from("instructional_plans")
            .update({ updated_at: new Date().toISOString() })
            .eq("artifact_id", generationArtifactId)
            .eq("state", "STEP_PROCESSING")
            .eq("iteration_count", iterationNumber)
            .select("id")
            .maybeSingle();
          if (heartbeatError) throw heartbeatError;
          if (!heartbeat) {
            throw new Error(
              "La iteracion fue cancelada o reemplazada por una solicitud mas reciente.",
            );
          }

          console.log(
            `[Background Job] Module ${moduleIndex + 1} generated. Total lessons so far: ${allGeneratedPlans.length}`,
          );
        } catch (error: unknown) {
          console.error(
            `[Background Job] Error in module ${moduleIndex + 1}:`,
            error,
          );
          throw new Error(
            `Module ${moduleIndex + 1} generation failed: ${getErrorMessage(error)}`,
          );
        }
      }

      if (allGeneratedPlans.length === 0) {
        throw new Error("La generacion no produjo ninguna leccion para el plan.");
      }
      const completenessIssues = getInstructionalPlanCompletenessIssues(
        syllabusModules,
        allGeneratedPlans,
      );
      if (completenessIssues.length > 0) {
        throw new Error(
          `La generación produjo un plan incompleto: ${completenessIssues.join(" ")}`,
        );
      }

      const currentAcademy = await readAcademyScope(generationAdmin, generationArtifactId, artifact.organization_id || undefined);
      if (currentAcademy.routeHash !== academy.routeHash) throw new Error("El recorrido cambió durante la generación del plan de Academy. Vuelve a generar.");
      assertAcademyPlans(currentAcademy, allGeneratedPlans);
      return { allGeneratedPlans, allBlockers };
    };

    let { allGeneratedPlans, allBlockers } = await generatePlan();
    let explanation = "";
    const reviewDeadline = () => Math.min(documentaryDeadline, Date.now() + PIPELINE_GENERATION_LIMITS.requestTimeoutMs);
    let sourceEvidenceId: string | null;
    try {
      sourceEvidenceId = await attestCourseGeneration(supabase, sourceContext, allGeneratedPlans, [modelName, modelConfig.fallbackModel], reviewDeadline(), detail => { explanation = detail; });
    } catch (error) {
      if (!sourceContext || !(error instanceof CourseSourceError) || error.groundingReason !== "UNSUPPORTED_OUTPUT" || documentaryDeadline - Date.now() < 1000) throw error;
      ({ allGeneratedPlans, allBlockers } = await generatePlan({ explanation, previous: allGeneratedPlans }));
      sourceEvidenceId = await attestCourseGeneration(supabase, sourceContext, allGeneratedPlans, [modelConfig.fallbackModel, modelName], reviewDeadline());
    }
    const { data: completedPlan, error: completionError } = await supabase
      .from("instructional_plans")
      .update({
        ...(sourceEvidenceId ? { source_evidence_id: sourceEvidenceId, upstream_dirty: false, upstream_dirty_source: null } : {}),
        lesson_plans: allGeneratedPlans,
        blockers: allBlockers,
        state:
          allBlockers.length > 0
            ? "STEP_WITH_BLOCKERS"
            : "STEP_READY_FOR_REVIEW",
        iteration_count: iterationNumber,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("artifact_id", artifactId)
      .eq("state", "STEP_PROCESSING")
      .eq("iteration_count", iterationNumber)
      .select("id")
      .maybeSingle();

    if (completionError) {
      throw completionError;
    }
    if (!completedPlan) {
      throw new Error(
        "La iteracion fue reemplazada por una solicitud mas reciente.",
      );
    }

    console.log(
      `[Background Job] Generation finished successfully for ${allGeneratedPlans.length} lessons.`,
    );
    return {
      statusCode: 200,
      body: JSON.stringify({ success: true, count: allGeneratedPlans.length }),
    };
  } catch (error: unknown) {
    console.error("[Background Job] Fatal Error:", error);

    if (supabase && artifactId) {
      const errorMessage = getErrorMessage(error).slice(0, 500);
      const grounding = error instanceof CourseSourceError && (error.groundingReason || error.verificationCode)
        ? sourceGroundingFailure(error) : null;
      const failureUpdate = {
        state: "STEP_FAILED",
        last_error: {
          code: grounding?.code || "INSTRUCTIONAL_PLAN_GENERATION_FAILED",
          message: grounding?.message || errorMessage,
          occurred_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
        ...(activeIteration === undefined
          ? {}
          : { iteration_count: getPreviousPlanIteration(activeIteration) }),
      };
      let failureQuery = supabase
        .from("instructional_plans")
        .update(failureUpdate)
        .eq("artifact_id", artifactId);

      if (activeIteration !== undefined) {
        failureQuery = failureQuery
          .eq("state", "STEP_PROCESSING")
          .eq("iteration_count", activeIteration);
      }

      await failureQuery;
    }

    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: getErrorMessage(error),
      }),
    };
  }
};
