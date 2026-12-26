// Referencia congelada antes de extraer lectores (aa05c5cd3c5b77863a49fb58eabf83a05fe99bcb).
// Solo para probar equivalencia del contrato completo; no comparte los lectores nuevos.
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliveryHash } from "../lib/delivery-hash";
import { curriculumLessons } from "../lib/delivery-policy";
import { readCourseSourcePolicy } from "../../course-sources/course-source-settings";

export async function readDeliveryContextReference(admin: SupabaseClient, artifactId: string, organizationId: string) {
  const artifact = await admin.from("artifacts").select("id,organization_id,idea_central").eq("id", artifactId).eq("organization_id", organizationId).single();
  if (artifact.error || !artifact.data) throw new Error("No se pudo verificar el contexto del curso.");
  // Estas tablas no tienen organization_id: solo se leen después de comprobar que el
  // artefacto pertenece a la organización. materials y curation_rows se leen completos
  // porque approve_course_delivery compara esas filas tal cual.
  const [syllabus, nexus, materials, curation] = await Promise.all([
    admin.from("syllabus").select("modules,state").eq("artifact_id", artifactId).maybeSingle(),
    admin.from("instructional_plans").select("lesson_plans,state").eq("artifact_id", artifactId).maybeSingle(),
    admin.from("materials").select("*").eq("artifact_id", artifactId).maybeSingle(),
    admin.from("curation").select("id,state,qa_decision").eq("artifact_id", artifactId).maybeSingle(),
  ]);
  if ([syllabus, nexus, materials, curation].some(result => result.error)) throw new Error("No se pudo verificar el contexto del curso.");
  const rows = curation.data ? await admin.from("curation_rows").select("*").eq("curation_id", curation.data.id).order("id") : { data: [], error: null };
  if (rows.error) throw new Error("No se pudieron verificar las fuentes del curso.");
  const allSources = rows.data || [];
  let sources = allSources.filter(row => row.apta === true && row.url_status === "OK" &&
    (!row.validation_report?.status || row.validation_report.status === "valid")).map(row => ({
    id: String(row.id), lessonId: String(row.lesson_id), reference: String(row.source_ref),
    title: String(row.source_title || ""), rationale: String(row.source_rationale || ""),
    evidence: row.validation_report, notes: row.notes,
  }));
  const sourceSettings = await readCourseSourcePolicy(admin, artifactId);
  let documentarySourceHash: unknown = null;
  if (sourceSettings && sourceSettings.policy !== "WEB_ONLY") {
    const { data: documentary, error: documentaryError } = await admin.rpc("read_course_source_delivery_evidence", { p_artifact: artifactId });
    if (documentaryError) throw new Error("No se pudo verificar la evidencia documental de las sesiones.");
    sources = documentary.sources;
    documentarySourceHash = documentary;
  }
  const modules = syllabus.data?.modules || [];
  return {
    title: artifact.data.idea_central || "Curso", modules, lessons: curriculumLessons(modules), syllabusApproved: syllabus.data?.state === "STEP_APPROVED",
    syllabusHash: deliveryHash(modules), nexus: nexus.data?.lesson_plans || null, nexusHash: deliveryHash(nexus.data?.lesson_plans || null),
    nexusState: nexus.data?.state, materials: materials.data, curation: curation.data, allSources, sources, sourcesHash: deliveryHash(documentarySourceHash || allSources),
  };
}

