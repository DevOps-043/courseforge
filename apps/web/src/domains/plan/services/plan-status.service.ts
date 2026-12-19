import type { SupabaseClient } from "@supabase/supabase-js";
import { getErrorMessage } from "../../../lib/errors";
import { getInstructionalPlanCompletenessIssues } from "../lib/plan-completeness";
import { readAcademyScope } from "../../course-delivery/services/academy-scope.server";
import { assertAcademyPlans } from "../../course-delivery/lib/academy-scope";

// Caso de uso de revisión del plan instruccional. No resuelve sesión ni rol: el
// llamador ya verificó identidad, rol revisor y que el artefacto pertenece a la
// organización indicada.

export type PlanStatusResult = { success: true } | { success: false; error: string };

export async function setInstructionalPlanStatus(admin: SupabaseClient, input: {
  artifactId: string;
  organizationId?: string;
  status: string;
  feedback?: string;
  reviewerEmail?: string | null;
}): Promise<PlanStatusResult> {
  const { artifactId, organizationId, status, feedback, reviewerEmail } = input;
  if (status === "STEP_APPROVED") {
    const [planResult, syllabusResult] = await Promise.all([
      admin.from("instructional_plans").select("lesson_plans").eq("artifact_id", artifactId).single(),
      admin.from("syllabus").select("modules").eq("artifact_id", artifactId).single(),
    ]);
    if (planResult.error) return { success: false, error: planResult.error.message };
    if (syllabusResult.error) return { success: false, error: syllabusResult.error.message };
    const scope = await readAcademyScope(admin, artifactId, organizationId);
    try { assertAcademyPlans(scope, planResult.data.lesson_plans); }
    catch (error) { return { success: false, error: getErrorMessage(error) }; }
    const completenessIssues = getInstructionalPlanCompletenessIssues(scope.modules, planResult.data.lesson_plans);
    if (completenessIssues.length > 0) {
      return { success: false, error: `No se puede aprobar un plan incompleto. ${completenessIssues.join(" ")}` };
    }
  }
  const { error } = await admin
    .from("instructional_plans")
    .update({
      state: status,
      approvals: {
        notes: feedback || "",
        reviewed_at: new Date().toISOString(),
        reviewed_by: reviewerEmail || "user",
        architect_status: status === "STEP_APPROVED" ? "APPROVED" : "REJECTED",
      },
    })
    .eq("artifact_id", artifactId);

  if (error) {
    console.error("[PlanStatus] Error updating status:", error);
    return { success: false, error: error.message };
  }
  return { success: true };
}
