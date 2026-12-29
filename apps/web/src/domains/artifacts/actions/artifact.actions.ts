"use server";

import { artifactStatusErrorMessage } from "../lib/artifact-status-error";
import { dispatchBackgroundFunctionJson } from "@/lib/server/background-function-client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readCourseSourcePolicy } from "@/domains/course-sources/course-source-settings";
import { CourseSourceError } from "@/domains/course-sources/course-source-error";
import { canRetryUnclaimedDocumentaryBase } from "@/domains/course-sources/course-source-base-progress";
import { SOURCE_GENERATION_LIMITS } from "@/domains/course-sources/course-source-generation";
import { prepareCourseGeneration, attestCourseGeneration } from "@/domains/course-sources/course-source-generation.service";
import { getPipelineModelSettings } from "@/lib/server/model-settings";
import { BASE_OBJECTIVE_LIMITS, normalizeBaseObjectives, validateArtifactBase } from "../lib/artifact-base-validation";
import { markArtifactGenerationFailed } from "../lib/artifact-generation-failure";
import { configureCreatedArtifactDeliveryAction } from "../../course-delivery/actions/delivery-initialization.actions";
import { validateInitialDeliveryConfig } from "../../course-delivery/lib/delivery-initialization-policy";
import { deliveryEnabled } from "../../course-delivery/config/delivery-enabled";
import type { DeliveryConfig } from "../../course-delivery/types/delivery.schemas";
import { deliveryHash } from "../../course-delivery/lib/delivery-hash";
import { isGenerationStale } from "@/lib/pipeline-generation-policy";
import { getErrorMessage } from "@/lib/errors";
import { createClient } from "@/utils/supabase/server";
import { CANONICAL_PLATFORM_ROLES } from "@/utils/auth/platform-role";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import type { ArtifactContentUpdates } from "@/app/admin/artifacts/[id]/artifact-view.types";
import {
  canReviewContent,
  getAuthenticatedUser,
  getAuthorizedArtifactAdmin,
} from "@/lib/server/artifact-action-auth";
import { markDownstreamDirtyAction } from "@/lib/server/pipeline-dirty-actions";
import type { CloudStorageProvider } from "@/domains/production/cloud-storage/types";
import {
  resolveVideoDurationPolicy,
  videoDurationPolicySchema,
  type VideoDurationPolicy,
} from "@/domains/video-duration/video-duration-policy";

async function resolverOrganizacionDeEdicion(usuarioId: string) {
  const tenant = await resolveActiveTenantContext();
  if (!tenant || tenant.userId !== usuarioId ||
      !CANONICAL_PLATFORM_ROLES.some(rol => rol === tenant.platformRole)) {
    return null;
  }
  return tenant.organizationId;
}

/**
 * Narrow snapshot for phase-one progress. It deliberately avoids loading the
 * complete artifact workspace while a background job is updating the record.
 */
export async function getArtifactGenerationSnapshotAction(artifactId: string) {
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false as const, error: "Unauthorized" };

  const authorized = await getAuthorizedArtifactAdmin(artifactId);
  if (!authorized) {
    return { success: false as const, error: "Artifact not found or inaccessible" };
  }

  const { data: artifact, error } = await authorized.admin
    .from("artifacts")
    .select("descripcion, generation_metadata, nombres, objetivos, production_complete, state, validation_report, updated_at")
    .eq("id", artifactId)
    .eq("organization_id", authorized.artifact.organization_id)
    .single();

  if (error || !artifact) {
    return { success: false as const, error: error?.message || "Artifact snapshot unavailable" };
  }

  const generationStartedAt = artifact.generation_metadata?.base_progress?.started_at || artifact.updated_at;
  if (artifact.state === "GENERATING" && !artifact.generation_metadata?.base_queue && isGenerationStale(generationStartedAt)) {
    await markArtifactGenerationFailed(authorized.admin, artifactId, artifact.generation_metadata?.run_id, new Error("timeout"), artifact.updated_at);
    return getArtifactGenerationSnapshotAction(artifactId);
  }
  return { success: true as const, artifact: {
    ...artifact,
    can_retry_documentary_base: artifact.state === "GENERATING" && canRetryUnclaimedDocumentaryBase(artifact.generation_metadata),
  } };
}

export async function generateArtifactAction(formData: {
  title: string;
  description: string;
  targetAudience: string;
  expectedResults: string;
  courseId?: string;
  cloudStorageProvider?: CloudStorageProvider | null;
  useGoogleDrive?: boolean;
  videoDurationPolicy?: VideoDurationPolicy;
  requestId?: string;
  deliveryConfig?: DeliveryConfig;
}) {
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false, error: "Unauthorized (No User)" };

  const activeOrgId = await resolverOrganizacionDeEdicion(authUser.userId);
  if (!activeOrgId) return { success: false, error: "No tienes permiso para editar cursos en esta organización." };
  const artifactId = formData.requestId;
  const runId = randomUUID();
  let created = false;

  try {
    if (!artifactId || !z.uuid().safeParse(artifactId).success || !formData.description?.trim()) {
      return { success: false, error: "Solicitud inválida: se requiere una descripción y un identificador válido." };
    }
    const parsedVideoDurationPolicy = videoDurationPolicySchema.safeParse(formData.videoDurationPolicy);
    if (formData.videoDurationPolicy && !parsedVideoDurationPolicy.success) {
      return {
        success: false,
        error: parsedVideoDurationPolicy.error.issues[0]?.message || "Configuracion de duracion invalida",
      };
    }
    const videoDurationPolicy = resolveVideoDurationPolicy(parsedVideoDurationPolicy.data);
    const deliveryConfig = validateInitialDeliveryConfig(formData.deliveryConfig, deliveryEnabled());
    let finalCourseId = formData.courseId?.trim();
    if (!finalCourseId) {
      const prefix = formData.title
        .split(" ")[0]
        .toUpperCase()
        .substring(0, 10)
        .replace(/[^A-Z0-9]/g, "");
      const random = Math.floor(1000 + Math.random() * 9000);
      finalCourseId = `${prefix || "COURSE"}-${random}`;
    }

    const { data: artifact, error } = await supabase
      .from("artifacts")
      .insert({
        id: artifactId,
        course_id: finalCourseId,
        idea_central: formData.title,
        nombres: [],
        objetivos: [],
        descripcion: {},
        generation_metadata: {
          run_id: runId,
          original_input: { ...formData, videoDurationPolicy, deliveryConfig },
          started_at: new Date().toISOString(),
          video_duration_policy: videoDurationPolicy,
        },
        state: "GENERATING",
        created_by: authUser.userId,
        organization_id: activeOrgId,
      })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        const { data: existing } = await supabase.from("artifacts").select("id, state, generation_metadata")
          .eq("id", artifactId).eq("created_by", authUser.userId).eq("organization_id", activeOrgId).maybeSingle();
        if (existing) {
          const previousConfig = validateInitialDeliveryConfig(existing.generation_metadata?.original_input?.deliveryConfig, deliveryEnabled());
          if (deliveryHash(previousConfig) !== deliveryHash(deliveryConfig)) throw new Error("Esta solicitud ya creó un curso con otra modalidad. Abre el curso existente para editarla.");
          if (deliveryConfig.mode !== "NEXUS") await configureCreatedArtifactDeliveryAction(existing.id, deliveryConfig);
          return {
            success: true,
            artifactId: existing.id,
            artifactState: existing.state,
            status: "existing",
          };
        }
      }
      throw new Error(`Database Error: ${error.message}`);
    }
    created = true;

    if (deliveryConfig.mode !== "NEXUS") {
      await configureCreatedArtifactDeliveryAction(artifact.id, deliveryConfig);
    }

    await dispatchBackgroundFunctionJson(
      "generate-artifact-background",
      {
        artifactId: artifact.id,
        runId,
        formData: { ...formData, videoDurationPolicy, deliveryConfig },
        userId: authUser.userId,
          cloudStorageProvider:
            formData.cloudStorageProvider ||
            (formData.useGoogleDrive ? "google_drive" : null),
          organizationId: activeOrgId,
        },
      {
        fallbackError: "Error al iniciar la generacion del artefacto",
        localHandlerLoader: () =>
          import("../../../../netlify/functions/generate-artifact-background"),
        onFailure: (error) => markArtifactGenerationFailed(supabase, artifactId, runId, error, undefined, undefined, {
          execution: { organizationId: activeOrgId },
        }),
      },
    );

    return { success: true, artifactId: artifact.id, status: "queued" };
  } catch (error: unknown) {
    if (created && artifactId) {
      await markArtifactGenerationFailed(supabase, artifactId, runId, error, undefined, undefined, {
        execution: { organizationId: activeOrgId },
      });
    }
    console.error("[ArtifactActions] Generation error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Error initiating generation"),
    };
  }
}

export async function updateArtifactStatusAction(
  artifactId: string,
  status: string,
  expectedUpdatedAt?: string,
) {
  if (!["APPROVED", "REJECTED", "READY_FOR_QA"].includes(status)) {
    return { success: false, error: "Estado de revisión no permitido." };
  }
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false, error: "Unauthorized" };

  const hasPermission = await canReviewContent(authUser.userId);
  if (!hasPermission) {
    return {
      success: false,
      error: "Forbidden: Requiere rol de Arquitecto o Admin",
    };
  }

  const authorized = await getAuthorizedArtifactAdmin(artifactId);
  if (!authorized) {
    return { success: false, error: "Artifact not found or inaccessible" };
  }

  const { admin, artifact } = authorized;
  let query = admin.from("artifacts").update({ state: status }).eq("id", artifactId);
  query = artifact.organization_id ? query.eq("organization_id", artifact.organization_id) : query.is("organization_id", null);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select("id, updated_at").maybeSingle();
  if (error) {
    return { success: false, error: artifactStatusErrorMessage(error),
      requiresEvidence: status === "APPROVED" && error.message === "SOURCE_GENERATION_STALE" };
  }
  if (!data) return { success: false, error: "La Base cambió. Recarga y revisa la última versión antes de continuar." };
  return { success: true, updatedAt: data.updated_at };
}

export async function regenerateArtifactAction(
  artifactId: string,
  feedback?: string,
  expectedUpdatedAt?: string,
) {
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false, error: "Unauthorized" };

  const activeOrgId = await resolverOrganizacionDeEdicion(authUser.userId);
  if (!activeOrgId) return { success: false, error: "No tienes permiso para editar cursos en esta organización." };
  const { data: artifact } = await supabase
    .from("artifacts")
    .select("generation_metadata, state, updated_at")
    .eq("id", artifactId)
    .eq("organization_id", activeOrgId)
    .single();
  if (!artifact) return { success: false, error: "Artifact not found" };
  if (expectedUpdatedAt && expectedUpdatedAt !== artifact.updated_at) return { success: false, error: "La Base cambió. Recarga antes de regenerarla." };
  if (artifact.state === "GENERATING") return { success: false, error: "La generación ya está en curso." };
  const runId = randomUUID();

  const originalInput = artifact.generation_metadata?.original_input;
  if (!originalInput) return { success: false, error: "No se encontró la configuración original de la Base." };
  const originalMetadata = { ...artifact.generation_metadata };
  delete originalMetadata.base_queue;

  const { data: resetArtifact, error: resetError } = await supabase
    .from("artifacts")
    .update({
      nombres: [],
      objetivos: [],
      descripcion: {},
      state: "GENERATING",
      generation_metadata: {
        ...originalMetadata,
        run_id: runId,
        base_progress: null,
        started_at: new Date().toISOString(),
        feedback_history: [
          ...(artifact.generation_metadata.feedback_history || []),
          { date: new Date(), feedback },
        ],
        last_feedback: feedback,
      },
    })
    .eq("id", artifactId)
    .eq("state", artifact.state)
    .eq("updated_at", artifact.updated_at)
    .eq("organization_id", activeOrgId)
    .select("id")
    .maybeSingle();
  if (resetError) return { success: false, error: artifactStatusErrorMessage(resetError) };
  if (!resetArtifact) return { success: false, error: "Otra solicitud ya inició la generación." };
  // La Base ya se vació: Temario y siguientes dependen de sus objetivos (huella documental
  // de SYLLABUS) y deben revisarse igual que tras una edición manual.
  await markDownstreamDirtyAction(artifactId, 1, "Idea Central");

  try {
    await dispatchBackgroundFunctionJson(
      "generate-artifact-background",
      {
        artifactId,
        runId,
        userId: authUser.userId,
        organizationId: activeOrgId,
        formData: originalInput,
        feedback,
      },
      {
        fallbackError: "Error al relanzar la generacion del artefacto",
        localHandlerLoader: () =>
          import("../../../../netlify/functions/generate-artifact-background"),
        onFailure: (error) => markArtifactGenerationFailed(supabase, artifactId, runId, error, undefined, undefined, {
          execution: { organizationId: activeOrgId },
        }),
      },
    );

    return { success: true };
  } catch (error: unknown) {
    await markArtifactGenerationFailed(supabase, artifactId, runId, error, undefined, undefined, {
      execution: { organizationId: activeOrgId },
    });
    console.error("[ArtifactActions] Regeneration error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Error regenerating artifact"),
    };
  }
}

export async function updateArtifactContentAction(
  artifactId: string,
  updates: ArtifactContentUpdates,
  expectedUpdatedAt?: string,
) {
  return persistBase(artifactId, updates, expectedUpdatedAt, false);
}

export async function revalidateBaseEvidenceAction(artifactId: string, expectedUpdatedAt: string) {
  if (!expectedUpdatedAt || typeof expectedUpdatedAt !== "string") {
    return { success: false, error: "Recarga la Base antes de comprobarla." };
  }
  return persistBase(artifactId, {}, expectedUpdatedAt, true);
}

async function persistBase(artifactId: string, updates: ArtifactContentUpdates, expectedUpdatedAt: string | undefined, evidenceOnly: boolean) {
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false, error: "Unauthorized" };
  if (evidenceOnly && !await canReviewContent(authUser.userId)) {
    return { success: false, error: "No tienes permiso para revisar esta Base." };
  }
  const parsed = z.object({
    nombres: z.array(z.string().max(500)).max(20).optional(),
    objetivos: z.array(z.string().max(2000)).max(30).transform(normalizeBaseObjectives).optional(),
    descripcion: z.record(z.string(), z.unknown()).optional(),
  }).strict().safeParse(updates);
  if (!z.uuid().safeParse(artifactId).success || !parsed.success) return { success: false, error: "Los campos de edición no cumplen el contrato permitido." };
  try {
    const objectives = parsed.data.objetivos;
    if (objectives && (objectives.length < BASE_OBJECTIVE_LIMITS.min || objectives.length > BASE_OBJECTIVE_LIMITS.max)) {
      return { success: false, error: "Conserva entre 3 y 8 objetivos con texto antes de guardar la Base." };
    }
    if (objectives?.some(value => value.length > BASE_OBJECTIVE_LIMITS.characters)) {
      return { success: false, error: "Cada objetivo debe tener como máximo 1000 caracteres para generar el temario." };
    }
    if (JSON.stringify(parsed.data).length > SOURCE_GENERATION_LIMITS.outputCharacters) return { success: false, error: "El contenido editado supera el límite permitido." };
    const authorized = await getAuthorizedArtifactAdmin(artifactId);
    if (!authorized) return { success: false, error: "Curso no encontrado o sin permiso de edición." };
    const policy = await readCourseSourcePolicy(authorized.admin, artifactId);
    if (policy && policy.policy !== "WEB_ONLY") {
      const { admin, artifact } = authorized;
      const { data: current, error } = await admin.from("artifacts")
        .select("nombres, objetivos, descripcion, state, updated_at, generation_metadata, source_evidence_id")
        .eq("id", artifactId).eq("organization_id", artifact.organization_id).maybeSingle();
      if (error || !current || (!evidenceOnly && !current.source_evidence_id) || current.state === "GENERATING") return { success: false, error: "Genera una Base documental antes de editarla." };
      if (expectedUpdatedAt && expectedUpdatedAt !== current.updated_at) return { success: false, error: "La Base cambió. Recarga antes de editarla." };
      const candidate = { nombres: parsed.data.nombres ?? current.nombres, objetivos: evidenceOnly ? current.objetivos : parsed.data.objetivos ?? normalizeBaseObjectives(current.objetivos ?? []),
        descripcion: parsed.data.descripcion ? { ...current.descripcion, ...parsed.data.descripcion } : current.descripcion };
      if (JSON.stringify(candidate).length > SOURCE_GENERATION_LIMITS.outputCharacters) return { success: false, error: "El contenido editado supera el límite permitido." };
      const validation = validateArtifactBase(candidate);
      if (!validation.all_passed) return { success: false, error: validation.results.filter(item => !item.passed).map(item => item.message).join(". ") };
      const model = await getPipelineModelSettings("ARTIFACT_BASE", artifact.organization_id);
      const context = await prepareCourseGeneration(admin, artifactId, "BASE");
      if (!context) return { success: false, error: "La política documental cambió. Recarga antes de guardar." };
      const receipt = await attestCourseGeneration(admin, context, candidate, [model.model_name, model.fallback_model].filter((name): name is string => Boolean(name)), Date.now() + 25_000);
      if (!receipt) return { success: false, error: "No se confirmó el respaldo de la Base editada." };
      const updatedAt = new Date().toISOString();
      const result = await admin.from("artifacts").update({ ...(evidenceOnly ? {} : candidate), source_evidence_id: receipt,
        validation_report: validation, generation_metadata: { ...current.generation_metadata, source_configuration_dirty: false, course_source_snapshot_id: context.snapshotId }, updated_at: updatedAt })
        .eq("id", artifactId).eq("organization_id", artifact.organization_id).eq("updated_at", current.updated_at).eq("state", current.state)
        .select("id, updated_at").maybeSingle();
      if (result.error || !result.data) return { success: false, error: "La Base o sus fuentes cambiaron durante la revisión. Recarga antes de guardar." };
      // Solo comprobar respaldo conserva texto y estado (también una Base aprobada):
      // las etapas siguientes no cambian de vigencia.
      if (!evidenceOnly) await markDownstreamDirtyAction(artifactId, 1, "Idea Central");
      return { success: true, updatedAt: result.data.updated_at, validation };
    }
    if (evidenceOnly) return { success: false, error: "La configuración de fuentes cambió. Recarga la Base." };
    let query = authorized.admin.from("artifacts").update(parsed.data).eq("id", artifactId);
    query = authorized.artifact.organization_id ? query.eq("organization_id", authorized.artifact.organization_id) : query.is("organization_id", null);
    const result = await query.select("id, updated_at").maybeSingle();
    if (result.error || !result.data) return { success: false, error: "No se pudo guardar el contenido. Actualiza antes de reintentar." };
    await markDownstreamDirtyAction(artifactId, 1, "Idea Central");
    return { success: true, updatedAt: result.data.updated_at };
  } catch (error) {
    return { success: false, error: error instanceof CourseSourceError ? error.baseMessage : "No se pudo guardar el contenido de forma segura. Actualiza antes de reintentar." };
  }
}

export async function updateArtifactAssetsCompleteAction(
  artifactId: string,
  isComplete: boolean,
) {
  const supabase = await createClient();
  const authUser = await getAuthenticatedUser(supabase);
  if (!authUser) return { success: false, error: "Unauthorized" };

  try {
    const activeOrgId = await resolverOrganizacionDeEdicion(authUser.userId);
    if (!activeOrgId) return { success: false, error: "No tienes permiso para editar cursos en esta organización." };

    const { data: artifact, error: fetchError } = await supabase.from("artifacts")
      .select("generation_metadata")
      .eq("id", artifactId)
      .eq("organization_id", activeOrgId)
      .single();
    if (fetchError || !artifact) {
      return { success: false, error: "Artifact not found" };
    }

    const currentMetadata = artifact.generation_metadata || {};
    const updatedMetadata = {
      ...currentMetadata,
      assets_complete: isComplete,
    };

    const { error: updateError } = await supabase
      .from("artifacts")
      .update({ generation_metadata: updatedMetadata })
      .eq("id", artifactId)
      .eq("organization_id", activeOrgId);
    if (updateError) {
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (error: unknown) {
    console.error("[ArtifactActions] Error updating assets complete status:", error);
    return { success: false, error: getErrorMessage(error) };
  }
}
