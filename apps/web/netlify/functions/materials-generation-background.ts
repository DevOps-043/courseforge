import { Handler } from "@netlify/functions";
import { markMaterialsGenerationFailed } from "../../src/domains/materials/services/materials-generation-recovery";
import { materialFailureLogDetail, materialGenerationError } from "../../src/lib/material-generation-error";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";
import { signBackgroundPayload } from "../../src/lib/server/background-payload-signature";
import {
  createServiceRoleClient,
  resolveConfiguredModelSetting,
} from "./shared/bootstrap";
import { getErrorMessage } from "./shared/errors";
import { buildLocalBackgroundHandlerUrl } from "../../src/lib/server/background-request-environment";
import {
  methodNotAllowedResponse,
  parseVerifiedBackgroundBody,
  backgroundGuardFailureResponse,
} from "./shared/http";
import {
  findOrCreateMaterialLesson,
  type MaterialLessonRecord,
  type MaterialsModelRuntimeConfig,
} from "./shared/materials-generation-helpers";
import {
  generateLessonMaterials,
  loadLessonPlans,
  loadMaterialsGenerationContext,
  markMaterialsValidating,
  PROCESS_NEXT_DELAY_MS,
  START_JITTER_MS,
  touchMaterialsRecord,
  triggerNextLesson,
  wait,
} from "./shared/materials-generation-runtime";
import { isSupportedMaterialsModel } from "../../src/shared/ai/materials-model-provider";
import { getCloudStorageService } from "../../src/domains/production/cloud-storage/cloud-storage.service";
import {
  isCloudStorageProvider,
  type CloudStorageProvider,
} from "../../src/domains/production/cloud-storage/types";

interface RequestBody {
  version?: number;
  artifactId?: string;
  materialsId: string;
  lessonId?: string;
  fixInstructions?: string;
  iterationNumber?: number;
  mode?: "init" | "process-next" | "single-lesson" | "single-component";
  /** Component types to regenerate. Required when mode is "single-component". */
  componentTypes?: string[];
}

interface MaterialsLookupRecord {
  version: number;
  state: string;
  artifact_id: string;
  cloud_storage_provider?: CloudStorageProvider | null;
  created_by?: string | null;
  id: string;
  organization_id: string | null;
}

function buildExecutionId(materialsId: string) {
  return `${materialsId.substring(0, 8)}-${Date.now().toString(36)}`;
}

async function triggerNextLessonWithLocalFallback(
  materialsId: string,
  artifactId: string,
  logPrefix: string,
  version: number,
) {
  return triggerNextLesson(
    materialsId,
    artifactId,
    logPrefix,
    version,
    async (signedBody) => {
      const response = await Promise.resolve(handler(
        {
          body: signedBody,
          headers: { "Content-Type": "application/json" },
          httpMethod: "POST",
          rawUrl: buildLocalBackgroundHandlerUrl("materials-generation-background"),
        } as unknown as Parameters<Handler>[0],
        {} as Parameters<Handler>[1],
      ));

      if (response && "statusCode" in response && (response.statusCode || 200) >= 400) {
        let responseMessage = "La ejecucion local de materiales fallo.";
        try {
          const responseBody = JSON.parse(response.body || "{}") as { error?: string };
          responseMessage = responseBody.error || responseMessage;
        } catch {
          responseMessage = response.body || responseMessage;
        }
        throw new Error(responseMessage);
      }
    },
  );
}

function firstRelationRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    return (value[0] as Record<string, unknown> | undefined) || null;
  }

  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }

  return null;
}

async function loadMaterialsRecord(materialsId: string) {
  const supabase = createServiceRoleClient();
  const { data: materials, error } = await supabase
    .from("materials")
    .select("id, artifact_id, version, state, artifacts!inner(created_by, generation_metadata, organization_id)")
    .eq("id", materialsId)
    .single();

  if (error || !materials) {
    throw new Error(`Materials not found: ${error?.message}`);
  }

  const artifact = firstRelationRecord((materials as { artifacts?: unknown }).artifacts);
  const metadata = artifact?.generation_metadata as Record<string, unknown> | undefined;
  const cloudStorage = metadata?.cloud_storage as Record<string, unknown> | undefined;
  const materialsRecord = {
    id: materials.id,
    version: materials.version,
    state: materials.state,
    artifact_id: materials.artifact_id,
    cloud_storage_provider: isCloudStorageProvider(cloudStorage?.provider)
      ? cloudStorage.provider
      : null,
    created_by: typeof artifact?.created_by === "string" ? artifact.created_by : null,
    organization_id: typeof artifact?.organization_id === "string" ? artifact.organization_id : null,
  } satisfies MaterialsLookupRecord;

  return {
    supabase,
    materials: materialsRecord,
  };
}

async function loadSingleLesson(
  materialsId: string,
  lessonId: string,
) {
  const supabase = createServiceRoleClient();
  const { data: rawLesson } = await supabase
    .from("material_lessons")
    .select("*")
    .eq("materials_id", materialsId)
    .eq("id", lessonId)
    .single();

  if (!rawLesson) {
    throw new Error("Lesson not found");
  }

  return {
    supabase,
    lesson: rawLesson as MaterialLessonRecord,
  };
}

async function setupMaterialsLessons(params: {
  materialsId: string;
  artifactId: string;
  logPrefix: string;
  version: number;
}) {
  const { materialsId, artifactId, logPrefix, version } = params;
  const supabase = createServiceRoleClient();
  const lessonPlans = await loadLessonPlans(supabase, artifactId);

  if (lessonPlans.length === 0) {
    throw new Error("Instructional plan not found");
  }

  console.log(`${logPrefix} Creating ${lessonPlans.length} lesson records`);
  const materialLessons: MaterialLessonRecord[] = [];
  for (let index = 0; index < lessonPlans.length; index++) {
    const lesson = await findOrCreateMaterialLesson(
      supabase,
      materialsId,
      lessonPlans[index],
      index + 1,
      logPrefix,
      { materialsId, version },
    ) as MaterialLessonRecord;
    materialLessons.push(lesson);
  }

  // Una regeneración del Plan deja lecciones fuera del plan vigente que fallarían para
  // siempre y bloquearían QA. Se retiran solo si no tienen trabajo de Producción vinculado.
  const { data: removed, error: pruneError } = await supabase.rpc("prune_stale_material_lessons", {
    p_materials_id: materialsId,
    p_version: version,
    p_lesson_ids: materialLessons.map((lesson) => lesson.lesson_id),
  });
  if (pruneError) {
    if (pruneError.message?.includes("MATERIAL_PRUNE_REFERENCED")) {
      throw new Error("MATERIAL_PRUNE_REFERENCED: hay lecciones fuera del plan vigente con trabajo de Producción vinculado.");
    }
    if (pruneError.code !== "PGRST202") throw pruneError;
    // Sin la migración se conserva el comportamiento anterior en lugar de bloquear Materiales.
    console.warn(`${logPrefix} Falta aplicar 20261229120000_prune_stale_material_lessons.sql; no se retiraron lecciones fuera del plan.`);
  }
  if (removed) console.log(`${logPrefix} Removed ${removed} lessons outside the current plan`);

  return materialLessons;
}

async function syncCloudStorageMaterialFolders(params: {
  artifactId: string;
  lessons: MaterialLessonRecord[];
  logPrefix: string;
  organizationId?: string | null;
  provider?: CloudStorageProvider | null;
  userId?: string | null;
}) {
  const { artifactId, lessons, logPrefix, organizationId, provider, userId } = params;
  if (!provider || !userId || !organizationId || lessons.length === 0) {
    return;
  }

  try {
    const syncedLessons = await getCloudStorageService(provider).setupMaterialsFolderTree(
      artifactId,
      userId,
      organizationId,
      lessons.map((lesson, index) => ({
        expectedComponents: lesson.expected_components,
        lessonId: lesson.lesson_id,
        lessonOrder: index + 1,
        lessonTitle: lesson.lesson_title,
      })),
    );
    console.log(`${logPrefix} Synced ${syncedLessons.length} cloud material lesson folders`);
  } catch (error) {
    console.warn(`${logPrefix} Cloud material folders sync skipped:`, getErrorMessage(error));
  }
}

async function processSingleLesson(params: {
  version: number;
  materialsId: string;
  lessonId: string;
  artifactId: string;
  organizationId?: string | null;
  logPrefix: string;
  fixInstructions?: string;
  iterationNumber?: number;
  componentTypes?: string[];
  models: string[];
  modelRuntimeConfig: MaterialsModelRuntimeConfig;
}) {
  const {
    materialsId,
    lessonId,
    artifactId,
    organizationId,
    logPrefix,
    fixInstructions,
    iterationNumber,
    componentTypes,
    models,
    modelRuntimeConfig,
  } = params;
  const { supabase, lesson } = await loadSingleLesson(materialsId, lessonId);
  const generationContext = await loadMaterialsGenerationContext(
    supabase,
    artifactId,
  );

  if (lesson.state !== "GENERATING" || lesson.iteration_count !== iterationNumber) {
    return { statusCode: 200, body: JSON.stringify({ superseded: true }) };
  }

  if (componentTypes && componentTypes.length > 0) {
    console.log(`${logPrefix} Partial regen requested: ${componentTypes.join(", ")}`);
  }

  const output = await generateLessonMaterials({
    execution: { materialsId, version: params.version },
    supabase,
    lesson,
    generationContext,
    fixInstructions,
    iterationNumber,
    logPrefix,
    componentTypes,
    organizationId,
    models,
    modelRuntimeConfig,
    resumePendingOnly: !fixInstructions?.trim() && !componentTypes?.length,
  });

  await triggerNextLessonWithLocalFallback(materialsId, artifactId, logPrefix, params.version);
  return {
    statusCode: 200,
    body: JSON.stringify(output),
  };
}

async function processNextPendingLesson(params: {
  version: number;
  materialsId: string;
  artifactId: string;
  organizationId?: string | null;
  logPrefix: string;
  models: string[];
  modelRuntimeConfig: MaterialsModelRuntimeConfig;
}) {
  const {
    materialsId,
    artifactId,
    organizationId,
    logPrefix,
    models,
    modelRuntimeConfig,
  } = params;
  const supabase = createServiceRoleClient();

  await wait(Math.random() * START_JITTER_MS);

  const { data: claimedLesson, error: pendingError } = await supabase.rpc("claim_material_generation", {
    p_materials_id: materialsId, p_version: params.version,
  });
  if (pendingError) throw pendingError;

  if (!claimedLesson) {
    const { data: stuckLessons, error: activeError } = await supabase
      .from("material_lessons")
      .select("id")
      .eq("materials_id", materialsId)
      .eq("state", "GENERATING");
    if (activeError) throw activeError;

    if (stuckLessons && stuckLessons.length > 0) {
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, action: "already-running" }),
      };
    }

    console.log(`${logPrefix} All lessons done. Setting VALIDATING.`);
    const complete = await markMaterialsValidating(supabase, materialsId, params.version);
    if (complete) {
      const { handler: validate } = await import("./validate-materials-background");
      const response = await validate({
        httpMethod: "POST", body: JSON.stringify(signBackgroundPayload({ materialsId, artifactId, version: params.version })),
        headers: { "Content-Type": "application/json" },
        rawUrl: buildLocalBackgroundHandlerUrl("validate-materials-background"), rawQuery: "",
        path: "/.netlify/functions/validate-materials-background", multiValueHeaders: {},
        queryStringParameters: null, multiValueQueryStringParameters: null, isBase64Encoded: false,
      } as Parameters<Handler>[0], {} as Parameters<Handler>[1], () => {});
      if (response && response.statusCode >= 400) throw new Error("Falló la validación de materiales.");
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true, completed: true }),
    };
  }

  const lesson = claimedLesson as MaterialLessonRecord;
  console.log(`${logPrefix} Processing: ${lesson.lesson_title}`);

  const nextIteration = lesson.iteration_count!;
  await touchMaterialsRecord(supabase, materialsId);

  try {
    const generationContext = await loadMaterialsGenerationContext(
      supabase,
      artifactId,
    );
    await generateLessonMaterials({
      execution: { materialsId, version: params.version },
      supabase,
      lesson,
      generationContext,
      organizationId,
      logPrefix,
      models,
      modelRuntimeConfig,
      resumePendingOnly: true,
    });
  } catch (error) {
    const diagnostic = materialGenerationError(error, "GENERATION");
    const message = diagnostic.message;
    createOperationalLogger("materiales.generacion").error("leccion_fallida", materialFailureLogDetail(error), {
      materialsId, artifactId, lessonId: lesson.id, iteration: nextIteration, diagnostic,
    });
    const { error: saveError } = await supabase.rpc("commit_material_generation", {
      p_materials_id: materialsId, p_version: params.version, p_lesson_id: lesson.id,
      p_iteration: nextIteration, p_rows: [], p_success: false, p_error: message,
    });
    if (saveError) throw saveError;
  }

  console.log(`${logPrefix} Waiting ${PROCESS_NEXT_DELAY_MS}ms before next...`);
  await wait(PROCESS_NEXT_DELAY_MS);
  await triggerNextLessonWithLocalFallback(materialsId, artifactId, logPrefix, params.version);

  return {
    statusCode: 200,
    body: JSON.stringify({ success: true, lesson: lesson.lesson_title }),
  };
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return methodNotAllowedResponse();
  }

  let body: RequestBody;
  try {
    body = await parseVerifiedBackgroundBody<RequestBody>(event);
  } catch (error) {
    return backgroundGuardFailureResponse(error);
  }

  let logPrefix = "[Mat unknown]";

  try {
    const {
      artifactId,
      materialsId,
      lessonId,
      fixInstructions,
      iterationNumber,
      mode = "init",
      componentTypes,
    } = body;

    if (!materialsId) {
      return {
        statusCode: 400,
        body: "Missing required field: materialsId",
      };
    }

    logPrefix = `[Mat ${buildExecutionId(materialsId)}]`;
    console.log(`${logPrefix} Mode: ${mode}, materialsId: ${materialsId}`);

    const { materials } = await loadMaterialsRecord(materialsId);
    if (artifactId && artifactId !== materials.artifact_id) throw new Error("Materials/artifact mismatch");
    if (body.version !== materials.version ||
      ((mode === "init" || mode === "process-next") && materials.state !== "PHASE3_GENERATING")) {
      return { statusCode: 200, body: JSON.stringify({ superseded: true }) };
    }
    const targetArtifactId = artifactId || materials.artifact_id;
    const targetOrganizationId = materials.organization_id;

    // Resolver modelo desde DB una sola vez por invocación
    const supabaseForSettings = createServiceRoleClient();
    const modelConfig = await resolveConfiguredModelSetting(
      supabaseForSettings,
      "MATERIALS",
      targetOrganizationId,
    );
    const models = Array.from(
      new Set([modelConfig.model, modelConfig.fallbackModel].filter(Boolean)),
    );
    const unsupportedModel = models.find(
      (model) => !isSupportedMaterialsModel(model),
    );
    if (unsupportedModel) {
      throw new Error(
        `UNSUPPORTED_MATERIALS_MODEL: ${unsupportedModel} no pertenece a un proveedor implementado para Materiales.`,
      );
    }
    console.log(`${logPrefix} Models: ${models.join(", ")}`);
    const modelRuntimeConfig: MaterialsModelRuntimeConfig = {
      temperature: modelConfig.temperature,
      thinkingLevel: modelConfig.thinkingLevel,
    };
    console.log(
      `${logPrefix} Model runtime: temperature=${modelRuntimeConfig.temperature}, thinking=${modelRuntimeConfig.thinkingLevel}`,
    );

    if ((mode === "single-lesson" || mode === "single-component") && lessonId) {
      return await processSingleLesson({
        version: materials.version,
        materialsId,
        lessonId,
        fixInstructions,
        iterationNumber,
        artifactId: targetArtifactId,
        organizationId: targetOrganizationId,
        logPrefix,
        componentTypes: mode === "single-component" ? componentTypes : undefined,
        models,
        modelRuntimeConfig,
      });
    }

    if (mode === "init") {
      console.log(`${logPrefix} INIT: Setting up lessons`);
      const lessons = await setupMaterialsLessons({
        materialsId,
        artifactId: targetArtifactId,
        logPrefix,
        version: materials.version,
      });
      await syncCloudStorageMaterialFolders({
        artifactId: targetArtifactId,
        lessons,
        logPrefix,
        organizationId: targetOrganizationId,
        provider: materials.cloud_storage_provider,
        userId: materials.created_by,
      });

      await triggerNextLessonWithLocalFallback(materialsId, targetArtifactId, logPrefix, materials.version);
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: true,
          totalLessons: lessons.length,
        }),
      };
    }

    if (mode === "process-next") {
      return await processNextPendingLesson({
        version: materials.version,
        materialsId,
        artifactId: targetArtifactId,
        organizationId: targetOrganizationId,
        logPrefix,
        models,
        modelRuntimeConfig,
      });
    }

    throw new Error(`Unknown mode: ${mode}`);
  } catch (error) {
    const diagnostic = materialGenerationError(error, "GENERATION");
    createOperationalLogger("materiales.generacion").error("generacion_fallida", materialFailureLogDetail(error), {
      materialsId: body.materialsId, artifactId: body.artifactId, lessonId: body.lessonId, mode: body.mode, diagnostic,
    });
    if (body.materialsId && body.version !== undefined) {
      const supabase = createServiceRoleClient();
      if (body.lessonId) {
        await supabase.rpc("commit_material_generation", {
          p_materials_id: body.materialsId, p_version: body.version, p_lesson_id: body.lessonId,
          p_iteration: body.iterationNumber, p_rows: [], p_success: false, p_error: diagnostic.message,
        });
      }
      if (!body.lessonId) await markMaterialsGenerationFailed(supabase, body.materialsId, body.version, error);
      else await triggerNextLessonWithLocalFallback(body.materialsId, body.artifactId!, logPrefix, body.version);
    }
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: diagnostic.message,
        code: diagnostic.code,
        retryable: diagnostic.retryable,
      }),
    };
  }
};
