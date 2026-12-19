import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CourseSourceError, sourcePersistenceError } from "../../course-sources/course-source-error";
import { attestCourseGeneration, prepareCourseGeneration } from "../../course-sources/course-source-generation.service";
import { getPipelineModelSettings } from "../../../lib/server/model-settings";
import { getModuleTitle } from "../lib/module-title";
import { withSyllabusIdentities } from "../lib/reorder-syllabus";
import type { SyllabusModule, SyllabusRow } from "../types/syllabus.types";

function sameItems<T extends { id?: string }>(previous: T[], next: T[]): boolean {
  if (previous.length !== next.length || next.some(item => !item.id)) return false;
  const byId = new Map(previous.map(item => [item.id, item]));
  if (byId.size !== previous.length || new Set(next.map(item => item.id)).size !== next.length) return false;
  return next.every(item => isDeepStrictEqual(byId.get(item.id), item));
}

/** Verifica una permutación real incluso al mover lecciones entre módulos históricos. */
export function isSyllabusReorder(previous: SyllabusModule[], next: SyllabusModule[]): boolean {
  const identified = withSyllabusIdentities(previous);
  const moduleFields = (module: SyllabusModule): Omit<SyllabusModule, "lessons"> => {
    const fields: Partial<SyllabusModule> = { ...module };
    delete fields.lessons;
    return fields as Omit<SyllabusModule, "lessons">;
  };
  return sameItems(identified.map(module => ({ ...moduleFields(module), title: getModuleTitle(module.title) })), next.map(moduleFields)) &&
    sameItems(identified.flatMap(module => module.lessons), next.flatMap(module => module.lessons));
}

/** El recibo identifica el JSON exacto, por lo que una permutación requiere uno nuevo. */
export async function attestEditedDocumentarySyllabus(
  admin: SupabaseClient,
  artifactId: string,
  organizationId: string,
  current: SyllabusRow,
  modules: SyllabusModule[],
) {
  if (current.source_evidence_id && isSyllabusReorder(current.modules, modules)) {
    const previous = await admin.rpc("course_source_receipt_valid", {
      p_receipt: current.source_evidence_id, p_artifact: artifactId, p_stage: "SYLLABUS", p_output: current.modules,
    });
    if (previous.error) sourcePersistenceError(previous.error);
    if (previous.data === true) {
      const { data: receipt, error } = await admin.from("course_source_generation_receipts")
        .select("snapshot_id,citations").eq("id", current.source_evidence_id).eq("artifact_id", artifactId).single();
      if (error) sourcePersistenceError(error);
      if (!receipt) throw new CourseSourceError(409, "No se encontró el respaldo vigente del temario. Recarga antes de editar.");
      const refreshed = await admin.rpc("attest_course_source_generation", {
        p_snapshot: receipt.snapshot_id, p_output: modules, p_citations: receipt.citations,
      });
      if (!refreshed.error && typeof refreshed.data === "string") return refreshed.data;
      if (refreshed.error && !refreshed.error.message.includes("SOURCE_CITATION_INVALID")) sourcePersistenceError(refreshed.error);
    }
  }

  // Si cambió contenido, fuentes o una cita anterior, vuelve a revisar con las fuentes vigentes.
  const context = await prepareCourseGeneration(admin, artifactId, "SYLLABUS");
  if (!context) throw new CourseSourceError(409, "La política documental cambió. Recarga antes de guardar.");
  const model = await getPipelineModelSettings("SYLLABUS", organizationId);
  const receiptId = await attestCourseGeneration(admin, context, modules,
    [model.model_name, model.fallback_model].filter((name): name is string => Boolean(name)), Date.now() + 25_000);
  if (!receiptId) throw new CourseSourceError(409, "No se confirmó el respaldo del temario editado.");
  return receiptId;
}
