"use server";

import { callBackgroundFunctionJson, dispatchBackgroundFunctionJson } from "@/lib/server/background-function-client";
import { generationFailureMessage } from "@/lib/pipeline-generation-policy";
import {
  getAuthorizedArtifactAdminForTenant,
  getServiceRoleClient,
} from "@/lib/server/artifact-action-auth";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import type { Esp05StepState } from "../types/materials.types";
import { markMaterialsGenerationFailed } from "../services/materials-generation-recovery";

interface MaterialsAdminRow {
  artifact_id: string;
  id: string;
  state: Esp05StepState;
  version: number;
  updated_at: string;
}

interface LessonMaterialsRelation {
  artifact_id: string;
  version: number;
}

interface MaterialLessonAdminRow {
  state: string;
  id: string;
  iteration_count: number;
  lesson_title: string;
  materials:
    | LessonMaterialsRelation
    | LessonMaterialsRelation[]
    | null;
  materials_id: string;
  max_iterations: number;
}

export async function getAuthorizedMaterialsAdmin(materialsId: string) {
  const tenant = await resolveActiveTenantContext();
  if (!tenant) return null;
  const admin = getServiceRoleClient();
  const { data: materials, error } = await admin
    .from("materials")
    .select("id, artifact_id, state, version, updated_at, artifacts!inner(organization_id)")
    .eq("id", materialsId)
    .eq("artifacts.organization_id", tenant.organizationId)
    .maybeSingle();

  if (error) {
    console.error("[MaterialsActions] No se pudieron consultar los materiales autorizados.");
    return null;
  }

  const normalizedMaterials = materials as MaterialsAdminRow | null;

  if (!normalizedMaterials?.artifact_id) {
    return null;
  }

  const authorized = await getAuthorizedArtifactAdminForTenant(
    normalizedMaterials.artifact_id,
    tenant,
  );
  if (!authorized) {
    return null;
  }

  return {
    admin,
    artifactId: normalizedMaterials.artifact_id,
    materials: normalizedMaterials,
  };
}

export async function getAuthorizedMaterialLessonAdmin(lessonId: string) {
  const tenant = await resolveActiveTenantContext();
  if (!tenant) return null;
  const admin = getServiceRoleClient();
  const { data: lesson, error } = await admin
    .from("material_lessons")
    .select(
      `
        id,
        materials_id,
        lesson_title,
        iteration_count,
        max_iterations,
        state,
        materials!inner (
          artifact_id,
          version,
          artifacts!inner(organization_id)
        )
      `,
    )
    .eq("id", lessonId)
    .eq("materials.artifacts.organization_id", tenant.organizationId)
    .maybeSingle();

  if (error) {
    console.error("[MaterialsActions] No se pudo consultar la lección autorizada.");
    return null;
  }

  const normalizedLesson = lesson as MaterialLessonAdminRow | null;
  const materialsRelation = Array.isArray(normalizedLesson?.materials)
    ? normalizedLesson.materials[0]
    : normalizedLesson?.materials;
  const artifactId = materialsRelation?.artifact_id;

  if (!artifactId || !normalizedLesson || !materialsRelation || !Number.isInteger(materialsRelation.version)) {
    return null;
  }

  const authorized = await getAuthorizedArtifactAdminForTenant(artifactId, tenant);
  if (!authorized) {
    return null;
  }

  return {
    admin,
    artifactId,
    lesson: { ...normalizedLesson, materials_version: materialsRelation.version },
  };
}

export async function callMaterialsNetlifyFunction<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  functionName: string,
  payload: Record<string, unknown>,
  fallbackError: string,
  localHandlerLoader?: () => Promise<Record<string, unknown>>,
) {
  if (functionName === "materials-generation-background") {
    await dispatchBackgroundFunctionJson(functionName, payload, {
      fallbackError, localHandlerLoader,
      onFailure: async (error) => {
        const admin = getServiceRoleClient();
        if (payload.lessonId) {
          await admin.rpc("commit_material_generation", {
            p_materials_id: payload.materialsId, p_version: payload.version, p_lesson_id: payload.lessonId,
            p_iteration: payload.iterationNumber, p_rows: [], p_success: false, p_error: generationFailureMessage(error),
          });
          await dispatchBackgroundFunctionJson(functionName, {
            artifactId: payload.artifactId, materialsId: payload.materialsId, version: payload.version, mode: "process-next",
          }, { fallbackError: "No se pudo despertar la cola de Academy; consulta el estado.", localHandlerLoader });
        }
        if (!payload.lessonId && typeof payload.materialsId === "string" && typeof payload.version === "number") {
          await markMaterialsGenerationFailed(admin, payload.materialsId, payload.version, error);
        }
      },
    });
    return {} as TData;
  }
  return callBackgroundFunctionJson<TData>(functionName, payload, {
    fallbackError,
    localHandlerLoader,
  });
}
