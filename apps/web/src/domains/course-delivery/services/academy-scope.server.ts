import type { SupabaseClient } from "@supabase/supabase-js";
import { academyScope, assertAcademyPlans, assertAcademyLesson, academyLessonId } from "../lib/academy-scope";
import { selectLatestComponentsByType } from "../../materials/lib/material-component-versions";
import { materialComponentDistributionIssue } from "../../materials/lib/material-component-distribution";
import { readDeliveryWorkspace } from "./delivery-repository";

/**
 * El consumidor debe autorizar el artefacto antes de llamar con cliente privilegiado.
 * Preparar Academy exige el temario aprobado; consultar lo ya generado no, para que
 * reabrir el temario no impida ver los materiales existentes.
 */
export async function readAcademyScope(admin: SupabaseClient, artifactId: string, organizationId?: string, options: { requireApprovedSyllabus?: boolean } = {}) {
  const { data: artifact, error } = await admin.from("artifacts").select("organization_id").eq("id", artifactId).single();
  if (error || !artifact?.organization_id || (organizationId && organizationId !== artifact.organization_id)) throw new Error("No se pudo verificar el curso de Academy para esta organización.");
  const [workspace, syllabus] = await Promise.all([
    readDeliveryWorkspace(admin, artifactId, artifact.organization_id),
    admin.from("syllabus").select("modules,state").eq("artifact_id", artifactId).single(),
  ]);
  if (syllabus.error || !syllabus.data) throw new Error("No se pudo verificar el temario del curso.");
  if ((options.requireApprovedSyllabus ?? true) && workspace.document.config.mode !== "NEXUS" && syllabus.data.state !== "STEP_APPROVED") throw new Error("Aprueba el temario antes de preparar Academy.");
  return academyScope(workspace.document, syllabus.data.modules);
}

export async function assertAcademyMaterialsCurrent(admin: SupabaseClient, artifactId: string) {
  const scope = await readAcademyScope(admin, artifactId);
  if (!scope.routeHash) return;
  const [plan, materials] = await Promise.all([
    admin.from("instructional_plans").select("lesson_plans").eq("artifact_id", artifactId).single(),
    admin.from("materials").select("id").eq("artifact_id", artifactId).single(),
  ]);
  if (plan.error || materials.error) throw new Error("No se pudieron verificar los materiales de Academy.");
  assertAcademyPlans(scope, plan.data.lesson_plans);
  const { data: lessons, error } = await admin.from("material_lessons")
    .select("lesson_id,lesson_title,state,expected_components,material_components(type,iteration_number,assets)").eq("materials_id", materials.data.id);
  if (error || !lessons) throw new Error("No se pudo verificar la distribución de materiales.");
  if (lessons.length !== scope.lessonIds.length || new Set(lessons.map(lesson => academyLessonId(lesson.lesson_id))).size !== scope.lessonIds.length || lessons.some(lesson => !scope.lessonIds.includes(academyLessonId(lesson.lesson_id)))) {
    throw new Error("Los materiales conservan otra distribución. Revisa y reinicia su generación desde el plan vigente; el contenido anterior no se elimina automáticamente.");
  }
  const plannedComponents = new Map<string, string[]>(
    (plan.data.lesson_plans as Array<{ lesson_id: string; components?: Array<{ type: string }> }>)
      .map(lesson => [lesson.lesson_id.trim(), (lesson.components || []).map(component => component.type)]),
  );
  for (const lesson of lessons) {
    const lessonId = academyLessonId(lesson.lesson_id);
    const label = `Academy · ${lesson.lesson_title || lessonId}`;
    const required = new Set([...(lesson.expected_components || []), ...(plannedComponents.get(lessonId) || [])]);
    const components = selectLatestComponentsByType(lesson.material_components, [...required]);
    const missing = [...required].filter(type => !components.some(component => component.type === type));
    if (missing.length) throw new Error(`${label} — falta ${missing.join(", ")}.`);
    if (!components.length) throw new Error(`${label} — la lección no tiene componentes.`);
    for (const component of components) {
      const issue = materialComponentDistributionIssue(component, scope.routeHash);
      if (issue) throw new Error(`${label} — ${issue}.`);
    }
    if (lesson.state !== "APPROVABLE") {
      throw new Error(`${label} — la lección está pendiente de validación.`);
    }
  }
}

export async function assertAcademyComponentCurrent(admin: SupabaseClient, artifactId: string, lessonId: string, assets: unknown) {
  const scope = await readAcademyScope(admin, artifactId);
  assertAcademyLesson(scope, lessonId);
  if (scope.routeHash && (!assets || typeof assets !== "object" || !("delivery_route_hash" in assets) || assets.delivery_route_hash !== scope.routeHash)) {
    throw new Error("Regenera este recurso desde los materiales de Academy: la distribución híbrida cambió.");
  }
}
