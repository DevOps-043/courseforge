import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComponentType, MaterialsGenerationOutput } from "../../../src/domains/materials/types/materials.types";
import type { VideoDurationContract } from "../../../src/domains/video-duration/video-duration-policy";
import { buildMaterialComponentWrites } from "../../../src/domains/materials/generation/material-component-write";

export async function commitGeneratedLesson(
  supabase: SupabaseClient,
  lessonId: string,
  content: MaterialsGenerationOutput,
  iteration: number,
  logPrefix: string,
  onlyTypes: string[] | undefined,
  durationContractsByType: Partial<Record<ComponentType, VideoDurationContract>> = {},
  execution: { materialsId: string; version: number; success: boolean; error?: string; sourceEvidenceByType?: Record<string, string>; academyRouteHash?: string | null; plan?: unknown },
) {
  const rows = buildMaterialComponentWrites({
    lessonId, content, iteration, onlyTypes, durationContractsByType,
    generatedAt: new Date().toISOString(),
  });
  for (const row of rows) {
    if (execution.academyRouteHash) row.assets = { ...row.assets, ...{ delivery_route_hash: execution.academyRouteHash } };
    const evidenceId = execution.sourceEvidenceByType?.[row.type];
    if (evidenceId) row.assets = { ...row.assets, ...{ course_source_evidence_id: evidenceId } };
  }
  const { data, error } = await supabase.rpc(execution.plan ? "commit_material_generation_for_plan" : "commit_material_generation", {
    p_materials_id: execution.materialsId,
    p_version: execution.version,
    p_lesson_id: lessonId,
    p_iteration: iteration,
    p_rows: rows,
    p_success: execution.success,
    p_error: execution.error || null,
    ...(execution.plan ? { p_plan: execution.plan } : {}),
  });
  if (error) throw error;
  if (data === true) console.log(`${logPrefix} Saved ${rows.length} validated component(s)`);
  return data === true;
}
