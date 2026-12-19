import { Handler } from "@netlify/functions";
import { prepareCourseGeneration } from "../../src/domains/course-sources/course-source-generation.service";
import { attestGeneratedSyllabus } from "../../src/domains/syllabus/lib/syllabus-documentary-recovery";
import { readSyllabusWithOrigin } from "../../src/domains/syllabus/services/syllabus-workflow-read";
import {
  createOpenAiClient,
  createServiceRoleClient,
  resolveModelSetting,
} from "./shared/bootstrap";
import { getErrorMessage } from "./shared/errors";
import {
  methodNotAllowedResponse,
  parseVerifiedBackgroundBody,
  backgroundGuardFailureResponse,
} from "./shared/http";
import { SYLLABUS_PROMPT } from "../../src/domains/syllabus/config/syllabus.config";
import {
  buildSyllabusResearchPrompt,
  buildSyllabusGenerationPrompt,
  buildSyllabusIterationContext,
  calculateSyllabusEstimatedHours,
  parseSyllabusResponseText,
  SyllabusGenerationContent,
} from "../../src/domains/syllabus/lib/syllabus-generation";
import { SyllabusGenerationMetadata } from "../../src/domains/syllabus/types/syllabus.types";
import { applyGeneratedLessonDurationEstimates } from "../../src/domains/syllabus/lib/lesson-duration-estimator";
import { resolveArtifactVideoDurationPolicy } from "../../src/domains/video-duration/video-duration-policy";
import {
  runAllValidations,
  validateCourseDuration,
} from "../../src/domains/syllabus/validators/syllabus.validators";
import {
  resolvePromptWithFallback,
  resolvePromptWithMetadata,
} from "../../src/shared/config/prompts/prompt-resolver.service";
import {
  SYLLABUS_PROMPT_CODE,
  SYLLABUS_RESEARCH_PROMPT_CODE,
  renderPromptTemplate,
  syllabusResearchPromptDefault,
} from "../../src/shared/config/prompts/pipeline.prompts";
import {
  canIterateSyllabus,
  getNextSyllabusIteration,
  SYLLABUS_MAX_ITERATIONS,
} from "../../src/domains/syllabus/lib/syllabus-iteration";
import {
  generateSyllabusJson,
  generateSyllabusResearch,
  type SyllabusModelClients,
} from "../../src/domains/syllabus/lib/syllabus-model-provider";
import { COURSE_TEXT_MODELS } from "../../src/shared/ai/text-model-provider";
import { syllabusGenerationBackgroundRequestSchema } from "../../src/domains/syllabus/syllabus-generation-request.schema";

function buildCorrectionRules(objectiveCount: number) {
  return `
        REGLAS DE ORO (CRÍTICAS):
        1. Cantidad de Módulos: Debes generar EXACTAMENTE ${objectiveCount} módulos. Un módulo por cada objetivo principal, en el mismo orden.
        2. Cantidad de Lecciones: Cada módulo debe tener ENTRE 3 y 6 lecciones. Ni menos de 3, ni más de 6.
        3. Verbos Bloom: Cada 'objective_specific' de las lecciones DEBE iniciar con un verbo de acción (Bloom) en infinitivo o tercera persona (ej: Analizar, Evalúa, Diseñar).
        4. No Duplicados: No repitas títulos de lecciones ni objetivos.
        `;
}

function appendValidationFeedback(prompt: string, validationErrors: string[]) {
  if (!validationErrors.length) {
    return prompt;
  }

  return `${prompt}\n\nREPORTE DE ERRORES DEL INTENTO ANTERIOR (CORRIGE ESTO):
${validationErrors.join("\n")}

Asegúrate de cumplir TODAS las REGLAS DE ORO. Genera el JSON corregido completo.`;
}

function validateGeneratedContent(
  content: SyllabusGenerationContent,
  objectiveCount: number,
) {
  const validationErrors: string[] = [];

  if (content.modules.length !== objectiveCount) {
    validationErrors.push(
      `Error: Se generaron ${content.modules.length} módulos, pero se esperaban exactamente ${objectiveCount} (uno por objetivo).`,
    );
  }

  content.modules.forEach((module, index) => {
    if (module.lessons.length < 3 || module.lessons.length > 6) {
      validationErrors.push(
        `Error en Módulo ${index + 1}: Tiene ${module.lessons.length} lecciones. Debe tener entre 3 y 6.`,
      );
    }
  });

  const durationCheck = validateCourseDuration(content.modules);
  if (!durationCheck.pass) {
    validationErrors.push(`Error de duración: ${durationCheck.message}.`);
  }

  return validationErrors;
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return methodNotAllowedResponse();
  }

  let verifiedBody: unknown;
  try {
    verifiedBody = await parseVerifiedBackgroundBody<unknown>(event);
  } catch (error) {
    return backgroundGuardFailureResponse(error);
  }

  const parsedBody = syllabusGenerationBackgroundRequestSchema.safeParse(verifiedBody);
  if (!parsedBody.success) {
    return { statusCode: 400, body: "Invalid syllabus generation payload" };
  }

  const {
    artifactId,
    objetivos,
    ideaCentral,
    route,
    iterationInstructions,
    iterationNumber,
    promptOverride,
    sourceDocuments = [],
  } = parsedBody.data;

  console.log(
    `[Syllabus Background] Iniciando generación para artifact: ${artifactId}`,
  );

  const supabase = createServiceRoleClient();
  let activeIteration = iterationNumber;
  try {
    const { data: currentSyllabus, error: syllabusLookupError } = await readSyllabusWithOrigin(supabase, artifactId, "iteration_count,state,modules");

    if (syllabusLookupError) {
      throw syllabusLookupError;
    }
    if (currentSyllabus?.input_mode === "PROVIDED_SYLLABUS") return { statusCode: 409, body: "Use the confirmed syllabus import instead of free generation" };

    if (
      iterationNumber === undefined &&
      !canIterateSyllabus(currentSyllabus?.iteration_count)
    ) {
      await supabase
        .from("syllabus")
        .update({ state: "STEP_READY_FOR_QA", updated_at: new Date().toISOString() })
        .eq("artifact_id", artifactId);

      return {
        statusCode: 409,
        body: JSON.stringify({
          error: `El temario alcanzo el limite de ${SYLLABUS_MAX_ITERATIONS} iteraciones.`,
        }),
      };
    }

    const nextIteration = iterationNumber === undefined
      ? getNextSyllabusIteration(currentSyllabus?.iteration_count)
      : iterationNumber;
    activeIteration = nextIteration;

    if (
      !Number.isInteger(nextIteration) ||
      nextIteration < 1 ||
      nextIteration > SYLLABUS_MAX_ITERATIONS
    ) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Numero de iteracion invalido." }),
      };
    }

    if (iterationNumber === undefined) {
      const { error: reservationError } = await supabase
        .from("syllabus")
        .update({
          iteration_count: nextIteration,
          state: "STEP_GENERATING",
          updated_at: new Date().toISOString(),
        })
        .eq("artifact_id", artifactId)
        .eq("iteration_count", currentSyllabus?.iteration_count || 0);

      if (reservationError) {
        throw reservationError;
      }
    }

    const { data: artifactScope } = await supabase
      .from("artifacts")
      .select("generation_metadata, organization_id")
      .eq("id", artifactId)
      .maybeSingle();

    const sourceContext = await prepareCourseGeneration(supabase, artifactId, "SYLLABUS", null, undefined, `syllabus:${nextIteration}`, { objectives: objetivos });
    const modelConfig = await resolveModelSetting(supabase, "SYLLABUS", {
      ...COURSE_TEXT_MODELS,
      temperature: 0.7,
      thinkingLevel: "medium",
    }, artifactScope?.organization_id || null);
    console.log(`[Syllabus Background] Model config: ${modelConfig.model} / ${modelConfig.fallbackModel}`);

    const configuredModels = Array.from(
      new Set([modelConfig.model, modelConfig.fallbackModel].filter(Boolean)),
    );
    const clients: SyllabusModelClients = { openai: createOpenAiClient() };

    const promptOrganizationId = artifactScope?.organization_id || null;
    const videoDurationPolicy = resolveArtifactVideoDurationPolicy(
      artifactScope?.generation_metadata,
    );
    const syllabusResearchPromptTemplate = await resolvePromptWithFallback(
      supabase,
      SYLLABUS_RESEARCH_PROMPT_CODE,
      syllabusResearchPromptDefault,
      promptOrganizationId,
    );
    const resolvedSyllabusPrompt = await resolvePromptWithMetadata(
      supabase,
      SYLLABUS_PROMPT_CODE,
      SYLLABUS_PROMPT,
      promptOrganizationId,
    );

    const searchModelName = modelConfig.fallbackModel || modelConfig.model;
    let researchContext = "";
    let searchQueries: string[] = [];
    let searchSources: Awaited<ReturnType<typeof generateSyllabusResearch>>["groundingMetadata"] | undefined;

    try {
      if (!sourceContext) {
      const searchResult = await generateSyllabusResearch({
        clients,
        model: searchModelName,
        prompt: renderPromptTemplate(syllabusResearchPromptTemplate, {
          ideaCentral,
          objetivos: objetivos.map((objetivo, index) => `${index + 1}. ${objetivo}`).join("\n"),
        }) || buildSyllabusResearchPrompt(ideaCentral, objetivos),
        temperature: 0.7,
        telemetry: {
          supabase,
          context: {
            artifactId,
            attempt: activeIteration,
            operation: "research_syllabus",
            organizationId: promptOrganizationId,
            pipelineStep: "SYLLABUS",
          },
        },
      });

      researchContext = searchResult.text;
      searchQueries = searchResult.searchQueries;
      searchSources = searchResult.groundingMetadata;

      console.log("[Syllabus Background] Investigación completada.");
      console.log(
        `[Syllabus Background] Búsquedas ejecutadas: ${searchQueries.length}`,
        searchQueries,
      );
      console.log(
        `[Syllabus Background] Proveedor de research: OpenAI`,
      );
      }
    } catch (researchError) {
      const message = getErrorMessage(researchError, "Error desconocido");
      console.warn(
        `[Syllabus Background] Falló research con ${searchModelName}:`,
        message,
      );
      researchContext =
        "Investigación no disponible por error técnico. Usar conocimiento base.";
    }

    const mainModelName = modelConfig.model;
    const iterationContext = buildSyllabusIterationContext(currentSyllabus?.modules, iterationInstructions);
    const basePrompt = buildSyllabusGenerationPrompt({
      promptTemplate: promptOverride?.trim() || resolvedSyllabusPrompt.content,
      ideaCentral,
      objetivos,
      route,
      researchContext,
      sourceDocuments,
      courseContext: sourceContext,
      additionalContext: [buildCorrectionRules(objetivos.length), iterationContext].filter(Boolean).join("\n\n"),
    });

    let attempts = 0;
    const maxAttempts = 3;
    let content: SyllabusGenerationContent | null = null;
    let validationErrors: string[] = [];
    const attemptErrors: string[] = [];
    const generationModels = configuredModels.length > 0
      ? configuredModels
      : [mainModelName];
    let architectModelName = mainModelName;

    while (attempts < maxAttempts) {
      attempts += 1;
      const attemptModel = generationModels[(attempts - 1) % generationModels.length];
      console.log(
        `[Syllabus Background] Intento de generación #${attempts} con ${attemptModel}...`,
      );

      try {
        const responseText = await generateSyllabusJson({
          clients,
          model: attemptModel,
          prompt: appendValidationFeedback(basePrompt, validationErrors),
          temperature: modelConfig.temperature,
          telemetry: {
            supabase,
            context: {
              artifactId,
              attempt: attempts,
              operation: "generate_syllabus",
              organizationId: promptOrganizationId,
              pipelineStep: "SYLLABUS",
            },
          },
        });

        content = parseSyllabusResponseText(responseText);
        architectModelName = attemptModel;
        content.modules = applyGeneratedLessonDurationEstimates(
          content.modules,
          videoDurationPolicy,
        );
        validationErrors = validateGeneratedContent(content, objetivos.length);

        if (!validationErrors.length) {
          console.log(
            `[Syllabus Background] Validación interna pasada en intento ${attempts}.`,
          );
          break;
        }

        console.warn(
          `[Syllabus Background] Validación fallida en intento ${attempts}:`,
          validationErrors,
        );
      } catch (generationError) {
        const message = sourceContext ? "El proveedor no pudo generar el temario documental. No se registra su contenido." : getErrorMessage(generationError, "Error desconocido");
        console.error(
          `[Syllabus Background] Error con ${attemptModel} en intento ${attempts}:`,
          message,
        );
        attemptErrors.push(`${attemptModel} (intento ${attempts}): ${message}`);
        validationErrors = [
          `El intento con ${attemptModel} fallo: ${message}`,
        ];
      }
    }

    if (!content) {
      throw new Error(
        `No se pudo generar un JSON válido después de varios intentos. ${attemptErrors.join(" | ")}`,
      );
    }
    if (validationErrors.length > 0) {
      throw new Error(
        `El temario no superó la validación después de ${attempts} intentos: ${validationErrors.join(" | ")}`,
      );
    }

    const initialValidation = runAllValidations(content.modules, objetivos);
    if (!initialValidation.passed) {
      throw new Error(`El temario no superó la validación estructural: ${initialValidation.checks.filter(check => !check.pass).map(check => check.message).join(" | ")}`);
    }
    const grounded = await attestGeneratedSyllabus({
      admin: supabase, context: sourceContext, modules: content.modules, model: architectModelName,
      models: configuredModels, ideaCentral, objetivos, videoDurationPolicy, iterationContext,
      regenerate: (prompt, model, timeoutMs) => generateSyllabusJson({
        clients, model, prompt, timeoutMs, temperature: modelConfig.temperature,
        telemetry: { supabase, context: { artifactId, attempt: attempts + 1, operation: "generate_syllabus", organizationId: promptOrganizationId, pipelineStep: "SYLLABUS" } },
      }),
    });
    content.modules = grounded.modules;
    architectModelName = grounded.model;
    if (grounded.repaired) attempts++;

    content.total_estimated_hours = calculateSyllabusEstimatedHours(
      content.modules,
      videoDurationPolicy,
    );

    const metadata: SyllabusGenerationMetadata = {
      research_summary: researchContext,
      search_queries: searchQueries,
      search_sources: searchSources,
      models: {
        search: searchModelName,
        architect: architectModelName,
      },
      generated_at: new Date().toISOString(),
      validation_attempts: attempts,
      final_validation_errors: validationErrors,
      files: sourceDocuments.map((document) => ({
        character_count: document.characterCount,
        file_id: document.fileId,
        filename: document.filename,
        mime: document.mimeType,
        size_bytes: document.sizeBytes,
      })),
      source_documents: sourceDocuments,
      prompt_override_applied: Boolean(promptOverride?.trim()),
      prompt_source: promptOverride?.trim()
        ? "override"
        : resolvedSyllabusPrompt.source,
      prompt_version: promptOverride?.trim()
        ? "ad-hoc"
        : resolvedSyllabusPrompt.version,
    };

    content.generation_metadata = metadata;
    const validation = runAllValidations(content.modules, objetivos);
    if (!validation.passed) {
      throw new Error(
        `El temario no superó la validación estructural: ${validation.checks
          .filter((check) => !check.pass)
          .map((check) => check.message)
          .join(" | ")}`,
      );
    }

    const sourceEvidenceId = grounded.sourceEvidenceId;
    const { data: savedSyllabus, error: syllabusError } = await supabase
      .from("syllabus")
      .update({
        ...(sourceEvidenceId ? { source_evidence_id: sourceEvidenceId, upstream_dirty: false, upstream_dirty_source: null } : {}),
        route,
        modules: content.modules,
        source_summary: metadata,
        validation: {
          automatic_pass: true,
          checks: validation.checks,
        },
        qa: { status: "PENDING" },
        state: "STEP_READY_FOR_QA",
        iteration_count: nextIteration,
        updated_at: new Date().toISOString(),
      })
      .eq("artifact_id", artifactId)
      .eq("state", "STEP_GENERATING")
      .eq("iteration_count", nextIteration)
      .select("id")
      .maybeSingle();

    if (syllabusError) {
      throw syllabusError;
    }
    if (!savedSyllabus) {
      return {
        statusCode: 200,
        body: JSON.stringify({ superseded: true }),
      };
    }

    console.log("[Syllabus Background] Proceso completado exitosamente.");
    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        modulesCount: content.modules.length,
      }),
    };
  } catch (error) {
    const message = getErrorMessage(error, "Error fatal desconocido");

    console.error("[Syllabus Background] Error fatal:", message);

    if (activeIteration !== undefined) {
      await supabase
        .from("syllabus")
        .update({
          state: "STEP_ESCALATED",
          source_summary: { error: message },
          updated_at: new Date().toISOString(),
        })
        .eq("artifact_id", artifactId)
        .eq("state", "STEP_GENERATING")
        .eq("iteration_count", activeIteration);
    }

    return {
      statusCode: 500,
      body: JSON.stringify({ error: message }),
    };
  }
};
