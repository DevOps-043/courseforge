import type { SupabaseClient } from "@supabase/supabase-js";
import { getErrorMessage } from "../../../lib/errors";
import { assertAcademyMaterialsCurrent } from "../../course-delivery/services/academy-scope.server";
import type { Esp05StepState, QADecision } from "../types/materials.types";

// Casos de uso de QA de materiales. No resuelven sesión ni rol: el llamador (Server
// Action o comando de impartición) ya verificó identidad, rol revisor cuando aplica
// y que el paquete pertenece a su organización.

export interface MaterialsQaRecord {
  id: string;
  state: Esp05StepState;
  version: number;
  updated_at: string;
}
export type MaterialsQaResult = { success: true } | { success: false; error: string };

const failure = (error: string): MaterialsQaResult => ({ success: false, error });

// Excepciones de guard_course_source_material_generation al cambiar el estado del paquete.
const STATE_GUARD_MESSAGES: Record<string, string> = {
  SOURCE_GENERATION_STALE: "Algún componente de materiales no tiene respaldo documental vigente. Revalida o regenera los componentes afectados antes de aprobar.",
  SOURCE_UPSTREAM_REVIEW_REQUIRED: "Base, Temario o Plan no tienen respaldo documental vigente. Revísalos antes de aprobar Materiales.",
  SOURCE_SET_INCOMPLETE: "Faltan fuentes válidas con contenido para una o más lecciones.",
  SOURCE_REVIEW_REQUIRED: "Configura la política de fuentes y procesa al menos un documento antes de continuar.",
  SOURCE_CONFLICT: "La configuración de fuentes cambió. Actualiza el estado antes de continuar.",
  SOURCE_NOT_FOUND: "No se encontró la configuración de fuentes del curso.",
};

/** Traduce los códigos de los guards sin exponer otros mensajes libres de PostgREST. */
export function materialsStateErrorMessage(error: { message?: string | null }) {
  const reason = typeof error.message === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message) ? error.message : null;
  if (reason) return STATE_GUARD_MESSAGES[reason] ?? `No se pudo actualizar el estado de los materiales (${reason}).`;
  return error.message || "No se pudo actualizar el estado de los materiales.";
}

export async function updateMaterialsState(
  admin: SupabaseClient,
  materialsId: string,
  state: Esp05StepState,
  expected: { version: number; state: Esp05StepState; updated_at: string },
  qaDecision?: QADecision | null,
) {
  const payload: {
    state: Esp05StepState;
    updated_at: string;
    qa_decision?: QADecision | null;
  } = {
    state,
    updated_at: new Date().toISOString(),
  };

  if (qaDecision !== undefined) {
    payload.qa_decision = qaDecision;
  }

  // No restaurar una aprobación si una corrección cambió el paquete entre lectura y escritura.
  const { data, error } = await admin.from("materials").update(payload).eq("id", materialsId)
    .eq("version", expected.version).eq("state", expected.state).eq("updated_at", expected.updated_at)
    .select("id").maybeSingle();
  return { error: error || (!data ? { message: "El paquete cambió durante la revisión. Actualiza el estado antes de continuar." } : null) };
}

export async function countNonApprovableLessons(
  admin: SupabaseClient,
  materialsId: string,
) {
  const { count, error } = await admin
    .from("material_lessons")
    .select("id", { count: "exact", head: true })
    .eq("materials_id", materialsId)
    .neq("state", "APPROVABLE");

  return {
    count: count || 0,
    error,
  };
}

/** Lee el paquete solo si su artefacto pertenece a la organización ya verificada. */
export async function readOrganizationMaterials(admin: SupabaseClient, materialsId: string, organizationId: string): Promise<MaterialsQaRecord | null> {
  const { data, error } = await admin.from("materials")
    .select("id, state, version, updated_at, artifacts!inner(organization_id)")
    .eq("id", materialsId).eq("artifacts.organization_id", organizationId).maybeSingle();
  if (error) throw new Error("No se pudieron consultar los materiales.");
  if (!data) return null;
  const row = data as MaterialsQaRecord;
  return { id: row.id, state: row.state, version: row.version, updated_at: row.updated_at };
}

export async function submitMaterialsToQa(admin: SupabaseClient, input: { artifactId: string; materials: MaterialsQaRecord }): Promise<MaterialsQaResult> {
  const { artifactId, materials } = input;
  try { await assertAcademyMaterialsCurrent(admin, artifactId); }
  catch (error) { return failure(getErrorMessage(error)); }

  const { count, error } = await countNonApprovableLessons(admin, materials.id);
  if (error) {
    console.error("[MaterialsQa] Error loading lessons for QA:", error);
    return failure(error.message);
  }
  if (count > 0) return failure(`${count} lecciones no estan listas para QA`);

  const { error: updateError } = await updateMaterialsState(admin, materials.id, "PHASE3_READY_FOR_QA", materials);
  if (updateError) {
    console.error("[MaterialsQa] Error submitting materials to QA:", updateError);
    return failure(materialsStateErrorMessage(updateError));
  }
  return { success: true };
}

export async function applyMaterialsQaDecision(admin: SupabaseClient, input: {
  artifactId: string;
  materials: MaterialsQaRecord;
  decision: "APPROVED" | "REJECTED";
  notes?: string;
  reviewedBy: string;
}): Promise<MaterialsQaResult> {
  const { artifactId, materials, decision, notes, reviewedBy } = input;
  if (decision === "APPROVED") {
    try { await assertAcademyMaterialsCurrent(admin, artifactId); }
    catch (error) { return failure(getErrorMessage(error)); }
    if (materials.state !== "PHASE3_READY_FOR_QA") {
      return failure("No se pueden aprobar materiales que todavía no están listos para QA.");
    }
    const { count, error: countError } = await countNonApprovableLessons(admin, materials.id);
    if (countError) return failure(countError.message);
    if (count > 0) return failure(`${count} lecciones todavía no cumplen todos los controles de completitud.`);
  }

  const qaDecision: QADecision = {
    decision,
    notes,
    reviewed_by: reviewedBy,
    reviewed_at: new Date().toISOString(),
  };
  const { error } = await updateMaterialsState(
    admin,
    materials.id,
    decision === "APPROVED" ? "PHASE3_APPROVED" : "PHASE3_REJECTED",
    materials,
    qaDecision,
  );
  if (error) {
    console.error("[MaterialsQa] Error applying QA decision:", error);
    return failure(materialsStateErrorMessage(error));
  }
  return { success: true };
}
