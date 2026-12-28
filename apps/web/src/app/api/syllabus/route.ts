import { assertSyllabusSourcesReady, prepareCourseGeneration } from "@/domains/course-sources/course-source-generation.service";
import { attestGeneratedSyllabus } from "@/domains/syllabus/lib/syllabus-documentary-recovery";
import { attestEditedDocumentarySyllabus } from "@/domains/syllabus/services/syllabus-documentary-edit";
import { readCourseSourcePolicy } from "@/domains/course-sources/course-source-review.service";
import { CourseSourceError, sourcePersistenceError } from "@/domains/course-sources/course-source-error";
import { authorizationUnavailableResponse } from "@/lib/server/authorization-unavailable-response";
import type { SupabaseClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { SYLLABUS_PROMPT } from "@/domains/syllabus/config/syllabus.config";
import {
  buildSyllabusResearchPrompt,
  buildSyllabusGenerationPrompt,
  buildSyllabusIterationContext,
  calculateSyllabusEstimatedHours,
  parseSyllabusResponseText,
  SyllabusOutputValidationError,
} from "@/domains/syllabus/lib/syllabus-generation";
import { SyllabusGenerationMetadata } from "@/domains/syllabus/types/syllabus.types";
import {
  getOpenAIApiKey,
  isNetlifyDeployment,
} from "@/lib/server/env";
import { getPipelineModelSettings } from "@/lib/server/model-settings";
import { createClient } from "@/utils/supabase/server";
import {
  getAuthenticatedUser,
  getAuthorizedArtifactAdminForTenant,
  canReviewContent,
} from "@/lib/server/artifact-action-auth";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import { applyGeneratedLessonDurationEstimates } from "@/domains/syllabus/lib/lesson-duration-estimator";
import { resolveArtifactVideoDurationPolicy } from "@/domains/video-duration/video-duration-policy";
import {
  canIterateSyllabus,
  getNextSyllabusIteration,
  SYLLABUS_MAX_ITERATIONS,
} from "@/domains/syllabus/lib/syllabus-iteration";
import {
  generateSyllabusJson,
  generateSyllabusResearch,
  type SyllabusModelClients,
} from "@/domains/syllabus/lib/syllabus-model-provider";
import { syllabusGenerationRequestSchema } from "@/domains/syllabus/syllabus-generation-request.schema";
import { syllabusManagementRequestSchema } from "@/domains/syllabus/syllabus-management-request.schema";
import { runAllValidations } from "@/domains/syllabus/validators/syllabus.validators";
import { validateSyllabusForMode } from "@/domains/syllabus/validators/syllabus-validation-policy";
import { SyllabusImportRepository } from "@/domains/syllabus/import/syllabus-import.repository";
import { readSyllabusWithOrigin } from "@/domains/syllabus/services/syllabus-workflow-read";
import { recoverStaleSyllabusGeneration } from "@/domains/syllabus/lib/syllabus-generation-recovery";
import { dispatchBackgroundFunctionJson } from "@/lib/server/background-function-client";
import { API_ERROR_CODE, parseJsonRequest } from "@/lib/server/api-contract";
import {
  apiErrorResponse,
  apiSuccessResponse,
} from "@/lib/server/api-response";
import {
  createOperationalLogger,
  resolveCorrelationId,
} from "@/lib/server/operational-logger";
import { resolvePromptWithMetadata } from "@/shared/config/prompts/prompt-resolver.service";
import { SYLLABUS_PROMPT_CODE } from "@/shared/config/prompts/pipeline.prompts";

const MAX_SYLLABUS_REQUEST_BYTES = 768 * 1024;
const MAX_SYLLABUS_MANAGEMENT_REQUEST_BYTES = 256 * 1024;

async function authorizeSyllabusArtifact(artifactId: string) {
  const supabase = await createClient();
  const authenticatedUser = await getAuthenticatedUser(supabase);
  if (!authenticatedUser) {
    return {
      success: false as const,
      code: API_ERROR_CODE.authRequired,
      message: "No autorizado.",
      status: 401,
    };
  }

  const tenant = await resolveActiveTenantContext();
  if (!tenant) {
    return {
      success: false as const,
      code: API_ERROR_CODE.tenantForbidden,
      message: "Empresa no válida o no autorizada.",
      status: 403,
    };
  }

  const authorized = await getAuthorizedArtifactAdminForTenant(
    artifactId,
    tenant,
  );
  if (!authorized) {
    return {
      success: false as const,
      code: API_ERROR_CODE.resourceNotFound,
      message: "Artefacto no encontrado para esta empresa.",
      status: 404,
    };
  }

  return {
    success: true as const,
    admin: authorized.admin,
    tenant,
  };
}

function authorizationErrorResponse(
  authorization: Exclude<
    Awaited<ReturnType<typeof authorizeSyllabusArtifact>>,
    { success: true }
  >,
  requestId: string,
) {
  return apiErrorResponse({
    code: authorization.code,
    message: authorization.message,
    requestId,
    status: authorization.status,
  });
}

export async function GET(request: Request) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  const artifactId = new URL(request.url).searchParams.get("artifactId") || "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      artifactId,
    )
  ) {
    return apiErrorResponse({
      code: API_ERROR_CODE.invalidRequest,
      message: "Identificador de artefacto inválido.",
      requestId,
      status: 400,
    });
  }

  try {
    const authorization = await authorizeSyllabusArtifact(artifactId);
    if (!authorization.success) {
      return authorizationErrorResponse(authorization, requestId);
    }
    const { data, error } = await authorization.admin
      .from("syllabus")
      .select("*")
      .eq("artifact_id", artifactId)
      .maybeSingle();
    if (error) throw error;
    const syllabus = await recoverStaleSyllabusGeneration(
      authorization.admin,
      artifactId,
      data || null,
    );
    return apiSuccessResponse({ syllabus }, { requestId });
  } catch (error) {
    const unavailable = authorizationUnavailableResponse(error, requestId);
    if (unavailable) return unavailable;
    createOperationalLogger("syllabus.read", {
      correlationId: requestId,
    }).error("syllabus.read_failed", error);
    return apiErrorResponse({
      code: API_ERROR_CODE.dependencyUnavailable,
      message:
        "No se pudo consultar temporalmente el temario. Intenta de nuevo.",
      requestId,
      retryable: true,
      status: 503,
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  const parsedRequest = await parseJsonRequest(
    request,
    syllabusManagementRequestSchema,
    MAX_SYLLABUS_MANAGEMENT_REQUEST_BYTES,
  );
  if (!parsedRequest.success) {
    return apiErrorResponse({
      code:
        parsedRequest.reason === "too_large"
          ? API_ERROR_CODE.payloadTooLarge
          : API_ERROR_CODE.invalidRequest,
      message: "Solicitud de actualización de temario inválida.",
      requestId,
      status: parsedRequest.reason === "too_large" ? 413 : 400,
    });
  }

  try {
    const authorization = await authorizeSyllabusArtifact(
      parsedRequest.data.artifactId,
    );
    if (!authorization.success) {
      return authorizationErrorResponse(authorization, requestId);
    }

    if (parsedRequest.data.action === "modules") {
      const { artifactId, modules, expectedContentVersion } = parsedRequest.data;
      const policy = await readCourseSourcePolicy(authorization.admin, artifactId);
      const documentary = Boolean(policy && policy.policy !== "WEB_ONLY");
      const { data: origin, error: originError } = await readSyllabusWithOrigin(
        authorization.admin,
        artifactId,
        documentary ? "state,modules,source_summary,source_evidence_id,updated_at" : "state,updated_at",
      );
      if (originError) throw originError;
      if (origin?.input_mode === "PROVIDED_SYLLABUS")
        return apiErrorResponse({
          requestId,
          status: 409,
          code: API_ERROR_CODE.conflict,
          message:
            "Edita y confirma la estructura desde la revisión del temario importado.",
        });
      if (!origin) return apiErrorResponse({ code: API_ERROR_CODE.resourceNotFound, message: "Temario no encontrado.", requestId, status: 404 });
      if (origin.state === "STEP_GENERATING" || (expectedContentVersion !== undefined && expectedContentVersion !== origin.content_version)) {
        return apiErrorResponse({ code: API_ERROR_CODE.conflict, message: "El temario cambió o se está generando. Recarga antes de editar.", requestId, status: 409 });
      }
      const receipt = documentary
        ? await attestEditedDocumentarySyllabus(authorization.admin, artifactId, authorization.tenant.organizationId, origin, modules)
        : null;
      let update = authorization.admin
        .from("syllabus")
        .update({
          modules,
          ...(receipt ? {
            source_evidence_id: receipt,
            source_summary: { ...origin.source_summary, course_source_evidence_id: receipt },
          } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("artifact_id", artifactId)
        .eq("state", origin.state);
      if (origin.content_version !== undefined) update = update.eq("content_version", origin.content_version);
      if (origin.updated_at) update = update.eq("updated_at", origin.updated_at);
      const { data, error } = await update
        .select(origin.content_version !== undefined ? "id,content_version" : "id")
        .returns<{ id: string; content_version?: number }[]>()
        .maybeSingle();
      if (error && documentary) sourcePersistenceError(error);
      if (error) throw error;
      if (!data) {
        return apiErrorResponse({
          code: API_ERROR_CODE.conflict,
          message: "El temario cambió durante el guardado. Recarga antes de editar.",
          requestId,
          status: 409,
        });
      }
      return apiSuccessResponse({ updated: true, contentVersion: data.content_version }, { requestId });
    } else {
      let approvalVersion: number | undefined;
      let validatedApproval:
        | {
            automatic_pass: boolean;
            checks: ReturnType<typeof runAllValidations>["checks"];
          }
        | undefined;
      if (parsedRequest.data.state === "STEP_APPROVED" || parsedRequest.data.state === "STEP_REJECTED") {
        if (
          !(await canReviewContent(
            authorization.tenant.userId,
            authorization.tenant,
          ))
        )
          return apiErrorResponse({
            requestId,
            status: 403,
            code: API_ERROR_CODE.roleForbidden,
            message: "Tu rol no permite revisar temarios.",
          });
      }
      if (parsedRequest.data.state === "STEP_APPROVED") {
        const [syllabusResult, artifactResult] = await Promise.all([
          readSyllabusWithOrigin(
            authorization.admin,
            parsedRequest.data.artifactId,
            "modules,state,source_summary",
          ),
          authorization.admin
            .from("artifacts")
            .select("objetivos")
            .eq("id", parsedRequest.data.artifactId)
            .single(),
        ]);
        if (syllabusResult.error) throw syllabusResult.error;
        if (artifactResult.error) throw artifactResult.error;
        approvalVersion = syllabusResult.data?.content_version;
        const imported =
          syllabusResult.data?.input_mode === "PROVIDED_SYLLABUS" &&
          syllabusResult.data.active_import_id
            ? await new SyllabusImportRepository(
                authorization.admin,
                parsedRequest.data.artifactId,
              ).get(syllabusResult.data.active_import_id)
            : null;
        const savedRevision =
          syllabusResult.data?.source_summary?.import_revision;
        // The exact confirmed snapshot used by enrichment is immutable in history.
        let baseline = undefined;
        if (imported && typeof savedRevision === "number") {
          const { data: snapshot, error: snapshotError } =
            await authorization.admin
              .from("syllabus_import_revisions")
              .select("outline")
              .eq("import_id", imported.id)
              .eq("revision", savedRevision)
              .maybeSingle();
          if (snapshotError) throw snapshotError;
          baseline = snapshot?.outline;
        }
        const validation = validateSyllabusForMode(
          Array.isArray(syllabusResult.data?.modules)
            ? syllabusResult.data.modules
            : [],
          Array.isArray(artifactResult.data?.objetivos)
            ? artifactResult.data.objetivos
            : [],
          syllabusResult.data?.input_mode,
          baseline,
        );
        if (!validation.passed) {
          return apiErrorResponse({
            code: API_ERROR_CODE.conflict,
            message:
              "No se puede aprobar el temario porque aún tiene validaciones estructurales pendientes.",
            requestId,
            status: 409,
          });
        }
        validatedApproval = {
          automatic_pass: true,
          checks: validation.checks,
        };
      }
      const qa =
        parsedRequest.data.notes === undefined
          ? undefined
          : {
              status:
                parsedRequest.data.state === "STEP_APPROVED"
                  ? "APPROVED"
                  : parsedRequest.data.state === "STEP_REJECTED"
                    ? "REJECTED"
                    : "PENDING",
              notes: parsedRequest.data.notes,
              reviewed_at: new Date().toISOString(),
            };
      const payload = {
        state: parsedRequest.data.state,
        updated_at: new Date().toISOString(),
        ...(validatedApproval ? { validation: validatedApproval } : {}),
        ...(qa ? { qa } : {}),
      };
      if (parsedRequest.data.state === "STEP_REJECTED") {
        const { data, error } = await authorization.admin.from("syllabus")
          .update(payload)
          .eq("artifact_id", parsedRequest.data.artifactId)
          .in("state", ["STEP_READY_FOR_QA", "STEP_REVIEW", "STEP_ESCALATED"])
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) return apiErrorResponse({
          requestId, status: 409, code: API_ERROR_CODE.conflict,
          message: "El temario ya no está disponible para revisión. Actualiza la página.",
        });
      } else if (approvalVersion !== undefined) {
        const { data, error } = await authorization.admin
          .from("syllabus")
          .update(payload)
          .eq("artifact_id", parsedRequest.data.artifactId)
          .eq("content_version", approvalVersion)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data)
          return apiErrorResponse({
            requestId,
            status: 409,
            code: API_ERROR_CODE.conflict,
            message:
              "El temario cambió durante la revisión. Recarga y revisa la versión actual antes de aprobar.",
          });
      } else {
        const { error } = await authorization.admin.from("syllabus").upsert(
          {
            artifact_id: parsedRequest.data.artifactId,
            ...payload,
          },
          { onConflict: "artifact_id" },
        );
        if (error) throw error;
      }
    }

    return apiSuccessResponse({ updated: true }, { requestId });
  } catch (error) {
    const unavailable = authorizationUnavailableResponse(error, requestId);
    if (unavailable) return unavailable;
    if (error instanceof CourseSourceError) return apiErrorResponse({
      code: error.status >= 500 ? API_ERROR_CODE.dependencyUnavailable : API_ERROR_CODE.conflict,
      message: error.message, requestId, retryable: error.status >= 500, status: error.status,
    });
    createOperationalLogger("syllabus.update", {
      correlationId: requestId,
    }).error("syllabus.update_failed", error);
    return apiErrorResponse({
      code: API_ERROR_CODE.dependencyUnavailable,
      message:
        "No se pudo actualizar temporalmente el temario. Intenta de nuevo.",
      requestId,
      retryable: true,
      status: 503,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  const artifactId = new URL(request.url).searchParams.get("artifactId") || "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      artifactId,
    )
  ) {
    return apiErrorResponse({
      code: API_ERROR_CODE.invalidRequest,
      message: "Identificador de artefacto inválido.",
      requestId,
      status: 400,
    });
  }

  try {
    const authorization = await authorizeSyllabusArtifact(artifactId);
    if (!authorization.success) {
      return authorizationErrorResponse(authorization, requestId);
    }
    const syllabus = await readSyllabusWithOrigin(
      authorization.admin,
      artifactId,
      "state",
    );
    if (syllabus.error) throw syllabus.error;
    if (syllabus.data?.input_mode === "PROVIDED_SYLLABUS")
      return apiErrorResponse({
        requestId,
        status: 409,
        code: API_ERROR_CODE.conflict,
        message:
          "Corrige el temario importado mediante una revisión confirmada antes de continuar.",
      });
    const { error } = await authorization.admin
      .from("syllabus")
      .update({
        modules: [],
        validation: { checks: [], automatic_pass: false },
        state: "STEP_DRAFT",
        qa: { status: "PENDING" },
        source_summary: null,
        iteration_count: 0,
        updated_at: new Date().toISOString(),
      })
      .eq("artifact_id", artifactId);
    if (error) throw error;
    return apiSuccessResponse({ reset: true }, { requestId });
  } catch (error) {
    const unavailable = authorizationUnavailableResponse(error, requestId);
    if (unavailable) return unavailable;
    createOperationalLogger("syllabus.reset", {
      correlationId: requestId,
    }).error("syllabus.reset_failed", error);
    return apiErrorResponse({
      code: API_ERROR_CODE.dependencyUnavailable,
      message:
        "No se pudo reiniciar temporalmente el temario. Intenta de nuevo.",
      requestId,
      retryable: true,
      status: 503,
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  const logger = createOperationalLogger("syllabus.api", {
    correlationId: requestId,
  });
  let reservationAdmin: SupabaseClient | null = null;
  let reservationCreated = false;
  let reservationArtifactId = "";
  let previousIteration = 0;
  let previousState = "STEP_DRAFT";
  let reservedIteration: number | undefined;
  try {
    const parsedRequest = await parseJsonRequest(
      request,
      syllabusGenerationRequestSchema,
      MAX_SYLLABUS_REQUEST_BYTES,
    );
    if (!parsedRequest.success) {
      return apiErrorResponse({
        code:
          parsedRequest.reason === "too_large"
            ? API_ERROR_CODE.payloadTooLarge
            : API_ERROR_CODE.invalidRequest,
        message:
          parsedRequest.reason === "too_large"
            ? "La solicitud de temario excede el tamaño permitido."
            : "Solicitud de generación de temario inválida.",
        requestId,
        status: parsedRequest.reason === "too_large" ? 413 : 400,
      });
    }

    const {
      objetivos,
      ideaCentral,
      route,
      artifactId,
      iterationInstructions,
      promptOverride,
      sourceDocuments = [],
    } = parsedRequest.data;
    reservationArtifactId = artifactId;
    const authorization = await authorizeSyllabusArtifact(artifactId);
    if (!authorization.success) {
      return authorizationErrorResponse(authorization, requestId);
    }
    const { admin, tenant } = authorization;
    reservationAdmin = admin;

    const { data: currentSyllabus, error: syllabusLookupError } =
      await readSyllabusWithOrigin(admin, artifactId, "iteration_count,state,modules");

    if (syllabusLookupError) {
      throw syllabusLookupError;
    }

    if (currentSyllabus?.input_mode === "PROVIDED_SYLLABUS")
      return apiErrorResponse({
        requestId,
        status: 409,
        code: API_ERROR_CODE.conflict,
        message:
          "Este curso usa un temario explícito. Completa o revisa su importación en lugar de regenerarlo desde cero.",
      });

    if (currentSyllabus?.state === "STEP_GENERATING") {
      return apiErrorResponse({
        code: API_ERROR_CODE.conflict,
        message: "La generación del temario ya está en curso.",
        requestId,
        status: 409,
      });
    }

    if (!canIterateSyllabus(currentSyllabus?.iteration_count)) {
      return apiErrorResponse({
        code: API_ERROR_CODE.conflict,
        message: `El temario alcanzó el límite de ${SYLLABUS_MAX_ITERATIONS} iteraciones.`,
        requestId,
        status: 409,
      });
    }

    // Un rechazo determinista de fuentes no debe consumir una iteración.
    await assertSyllabusSourcesReady(admin, artifactId);

    reservedIteration = getNextSyllabusIteration(
      currentSyllabus?.iteration_count,
    );
    previousIteration = currentSyllabus?.iteration_count || 0;
    previousState = currentSyllabus?.state || "STEP_DRAFT";
    const creatingReservation = !currentSyllabus;
    const reservation = currentSyllabus
      ? await admin
          .from("syllabus")
          .update({
            iteration_count: reservedIteration,
            state: "STEP_GENERATING",
            updated_at: new Date().toISOString(),
          })
          .eq("artifact_id", artifactId)
          .eq("iteration_count", currentSyllabus.iteration_count)
          .select("id")
          .maybeSingle()
      : await admin
          .from("syllabus")
          .insert({
            artifact_id: artifactId,
            route,
            iteration_count: reservedIteration,
            state: "STEP_GENERATING",
          })
          .select("id")
          .maybeSingle();
    const { data: reservedSyllabus, error: reservationError } = reservation;

    if (reservationError) {
      if (reservationError.code === "23505") {
        return apiErrorResponse({
          code: API_ERROR_CODE.conflict,
          message:
            "Otra iteración del temario fue iniciada al mismo tiempo. Actualiza la página antes de reintentar.",
          requestId,
          status: 409,
        });
      }
      throw reservationError;
    }

    if (!reservedSyllabus) {
      return apiErrorResponse({
        code: API_ERROR_CODE.conflict,
        message:
          "Otra iteración del temario fue iniciada al mismo tiempo. Actualiza la página antes de reintentar.",
        requestId,
        status: 409,
      });
    }
    reservationCreated = creatingReservation;

    const { data: artifactDurationSource } = await admin
      .from("artifacts")
      .select("generation_metadata")
      .eq("id", artifactId)
      .maybeSingle();
    const artifactGenerationMetadata =
      artifactDurationSource?.generation_metadata;

    if (isNetlifyDeployment()) {
      await dispatchBackgroundFunctionJson(
        "syllabus-generation-background",
        {
          artifactId,
          objetivos,
          ideaCentral,
          route,
          iterationInstructions,
          promptOverride,
          iterationNumber: reservedIteration,
          sourceDocuments,
        },
        {
          fallbackError: "No se pudo iniciar la generación del temario.",
        },
      );

      logger.info("syllabus.background_dispatched", {
        artifactId,
        iterationNumber: reservedIteration,
      });
      return apiSuccessResponse(
        {
          status: "processing",
          message: "Generación de temario iniciada en background",
          iterationNumber: reservedIteration,
          artifactId,
        },
        { requestId },
      );
    }

    const sourceContext = await prepareCourseGeneration(admin, artifactId, "SYLLABUS", null, undefined, `syllabus:${reservedIteration}`, { objectives: objetivos });
    const syllabusSettings = await getPipelineModelSettings(
      "SYLLABUS",
      tenant.organizationId,
    );
    const searchModelName =
      syllabusSettings.fallback_model || syllabusSettings.model_name;
    const researchPrompt = buildSyllabusResearchPrompt(ideaCentral, objetivos);
    const clients: SyllabusModelClients = { openai: new OpenAI({ apiKey: getOpenAIApiKey() }) };

    let researchContext = "";
    let researchMetadata: Awaited<ReturnType<typeof generateSyllabusResearch>> | null = null;

    try {
      if (!sourceContext) {
        researchMetadata = await generateSyllabusResearch({
          clients,
          model: searchModelName,
          prompt: researchPrompt,
          temperature: 0.7,
        });
        researchContext = researchMetadata.text;
        logger.info("syllabus.research_completed", {
          artifactId,
          resultCharacters: researchContext.length,
        });
      }
    } catch (researchError) {
      logger.warn("syllabus.research_failed", {
        artifactId,
        error: researchError,
      });
      researchContext = "No se pudo realizar investigación previa.";
    }

    const mainModelName = syllabusSettings.model_name;
    const resolvedPrompt = await resolvePromptWithMetadata(
      admin,
      SYLLABUS_PROMPT_CODE,
      SYLLABUS_PROMPT,
      tenant.organizationId,
    );
    const promptTemplate = promptOverride?.trim() || resolvedPrompt.content;
    const iterationContext = buildSyllabusIterationContext(currentSyllabus?.modules, iterationInstructions);
    const finalPrompt =
      buildSyllabusGenerationPrompt({
        promptTemplate,
        ideaCentral,
        objetivos,
        route,
        researchContext,
        sourceDocuments,
        courseContext: sourceContext,
        additionalContext: iterationContext,
      });

    const generationText = await generateSyllabusJson({
      clients,
      model: mainModelName,
      prompt: finalPrompt,
      temperature: syllabusSettings.temperature,
    });

    const content = parseSyllabusResponseText(generationText);
    const videoDurationPolicy = resolveArtifactVideoDurationPolicy(
      artifactGenerationMetadata,
    );
    content.modules = applyGeneratedLessonDurationEstimates(
      content.modules,
      videoDurationPolicy,
    );
    const initialValidation = runAllValidations(content.modules, objetivos);
    if (!initialValidation.passed) throw new SyllabusOutputValidationError(initialValidation.checks.filter(check => !check.pass).map(check => check.message));
    const grounded = await attestGeneratedSyllabus({
      admin, context: sourceContext, modules: content.modules, model: mainModelName,
      models: [mainModelName, searchModelName], ideaCentral, objetivos, videoDurationPolicy, iterationContext,
      regenerate: (prompt, model, timeoutMs) => generateSyllabusJson({
        clients, model, prompt, timeoutMs, temperature: syllabusSettings.temperature,
      }),
    });
    content.modules = grounded.modules;
    content.total_estimated_hours = calculateSyllabusEstimatedHours(
      content.modules,
      videoDurationPolicy,
    );

    const metadata: SyllabusGenerationMetadata = {
      ...content.generation_metadata,
      research_summary: researchContext,
      search_queries: researchMetadata?.searchQueries || [],
      search_sources: researchMetadata?.groundingMetadata || null,
      models_used: {
        search: searchModelName,
        architect: grounded.model,
      },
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
        : resolvedPrompt.source,
      prompt_version: promptOverride?.trim()
        ? "ad-hoc"
        : resolvedPrompt.version,
    };

    content.generation_metadata = metadata;
    const validation = runAllValidations(content.modules, objetivos);
    if (!validation.passed) {
      throw new SyllabusOutputValidationError(
        validation.checks
          .filter((check) => !check.pass)
          .map((check) => check.message),
      );
    }
    const completedSyllabus = {
      ...content,
      iteration_count: reservedIteration,
      qa: { status: "PENDING" as const },
      route,
      source_summary: metadata,
      state: "STEP_READY_FOR_QA" as const,
      validation: {
        automatic_pass: validation.passed,
        checks: validation.checks,
      },
    };

    const sourceEvidenceId = grounded.sourceEvidenceId;
    const { data: savedSyllabus, error: saveError } = await admin
      .from("syllabus")
      .update({
        ...(sourceEvidenceId ? { source_evidence_id: sourceEvidenceId, upstream_dirty: false, upstream_dirty_source: null } : {}),
        route,
        modules: content.modules,
        source_summary: metadata,
        validation: completedSyllabus.validation,
        qa: completedSyllabus.qa,
        state: completedSyllabus.state,
        iteration_count: reservedIteration,
        updated_at: new Date().toISOString(),
      })
      .eq("artifact_id", artifactId)
      .eq("state", "STEP_GENERATING")
      .eq("iteration_count", reservedIteration)
      .select("id")
      .maybeSingle();
    if (saveError) throw saveError;
    if (!savedSyllabus) {
      throw new Error(
        "La generación del temario fue cancelada o reemplazada por otra ejecución.",
      );
    }

    logger.info("syllabus.generation_completed", {
      artifactId,
      modulesCount: content.modules.length,
    });

    return apiSuccessResponse(completedSyllabus, { requestId });
  } catch (error) {
    if (reservationAdmin && reservedIteration !== undefined) {
      try {
        if (reservationCreated) {
          await reservationAdmin
            .from("syllabus")
            .delete()
            .eq("artifact_id", reservationArtifactId)
            .eq("iteration_count", reservedIteration);
        } else {
          await reservationAdmin
            .from("syllabus")
            .update({
              iteration_count: previousIteration,
              state: previousState,
              updated_at: new Date().toISOString(),
            })
            .eq("artifact_id", reservationArtifactId)
            .eq("iteration_count", reservedIteration);
        }
      } catch (rollbackError) {
        logger.warn("syllabus.reservation_rollback_failed", {
          artifactId: reservationArtifactId,
          error: rollbackError,
        });
      }
    }
    const unavailable = authorizationUnavailableResponse(error, requestId);
    if (unavailable) return unavailable;
    if (error instanceof CourseSourceError) {
      logger.warn("syllabus.sources_rejected", { artifactId: reservationArtifactId, status: error.status });
      return apiErrorResponse({
        code: error.status >= 500 ? API_ERROR_CODE.dependencyUnavailable : API_ERROR_CODE.conflict,
        message: error.message, requestId, retryable: error.status >= 500, status: error.status,
      });
    }
    logger.error("syllabus.generation_failed", error);
    if (error instanceof SyllabusOutputValidationError) {
      return apiErrorResponse({
        code: API_ERROR_CODE.providerError,
        message: `${error.message}. Ajusta las indicaciones y vuelve a generar.`,
        requestId,
        retryable: true,
        status: 502,
        details: { checks: error.issues },
      });
    }
    return apiErrorResponse({
      code: API_ERROR_CODE.internalError,
      message: "No se pudo generar el temario.",
      requestId,
      retryable: true,
      status: 500,
    });
  }
}
