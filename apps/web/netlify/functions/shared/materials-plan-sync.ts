import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonPlanRecord, MaterialLessonRecord } from "./materials-plan-types";

/** Solo una ejecución autorizada puede reconciliar la lección; el RPC verifica el plan bajo lock. */
export async function synchronizeMaterialLesson(
  supabase: SupabaseClient,
  execution: { materialsId: string; version: number },
  lessonId: string,
  plan: LessonPlanRecord,
  iteration: number | null,
): Promise<MaterialLessonRecord> {
  const { data, error } = await supabase.rpc("synchronize_material_lesson_plan", {
    p_materials_id: execution.materialsId, p_version: execution.version,
    p_lesson: lessonId, p_iteration: iteration, p_plan: plan,
  });
  if (error) {
    if (error.code === "PGRST202") throw Object.assign(new Error("MATERIAL_PLAN_SYNC_SCHEMA"), { code: "MATERIAL_PLAN_SYNC_SCHEMA" });
    throw error;
  }
  if (!data) throw Object.assign(new Error("MATERIAL_PLAN_CHANGED"), { code: "MATERIAL_PLAN_CHANGED" });
  return data as MaterialLessonRecord;
}
