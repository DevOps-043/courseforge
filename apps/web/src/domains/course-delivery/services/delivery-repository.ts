import type { SupabaseClient } from "@supabase/supabase-js";
import { deliveryDocumentSchema, emptyDeliveryDocument, type DeliveryWorkspace, type DeliveryDocument } from "../types/delivery.schemas";
import { deliveryHash } from "../lib/delivery-hash";
import { curriculumLessons } from "../lib/delivery-policy";
import { readCourseSourcePolicy } from "../../course-sources/course-source-settings";
import { deliverySqlError } from "../lib/delivery-sql-error";
import { deliveryEnabled } from "../config/delivery-enabled";

export async function readDeliveryWorkspace(admin: SupabaseClient, artifactId: string, organizationId: string): Promise<DeliveryWorkspace> {
  const { data, error } = await admin.from("course_delivery_workspaces").select("artifact_id,organization_id,revision,document")
    .eq("artifact_id", artifactId).eq("organization_id", organizationId).maybeSingle();
  if (error) {
    // Lectura compatible antes de aplicar la migración: jamás habilita generación.
    if (!deliveryEnabled() && (error.code === "42P01" || error.code === "PGRST205")) return { artifact_id: artifactId, organization_id: organizationId, revision: 0, document: emptyDeliveryDocument() };
    throw new Error("No se pudo leer la configuración de impartición.");
  }
  return data ? { ...data, document: deliveryDocumentSchema.parse(data.document) } : { artifact_id: artifactId, organization_id: organizationId, revision: 0, document: emptyDeliveryDocument() };
}
/** Revisión y modalidad del agregado sin transferir el documento; para el sondeo de progreso. */
export async function readDeliveryRevision(admin: SupabaseClient, artifactId: string, organizationId: string): Promise<{ revision: number; mode: string | null }> {
  const { data, error } = await admin.from("course_delivery_workspaces").select("revision,mode:document->config->>mode")
    .eq("artifact_id", artifactId).eq("organization_id", organizationId).maybeSingle();
  if (error) {
    // Misma compatibilidad que readDeliveryWorkspace antes de aplicar la migración.
    if (!deliveryEnabled() && (error.code === "42P01" || error.code === "PGRST205")) return { revision: 0, mode: null };
    throw new Error("No se pudo leer la configuración de impartición.");
  }
  return data ? { revision: Number(data.revision) || 0, mode: typeof data.mode === "string" ? data.mode : null } : { revision: 0, mode: null };
}
export async function saveDeliveryWorkspace(admin: SupabaseClient, workspace: DeliveryWorkspace, document: DeliveryDocument) {
  const { data, error } = await admin.rpc("save_course_delivery", {
    p_artifact_id: workspace.artifact_id, p_organization_id: workspace.organization_id, p_revision: workspace.revision,
    p_document: deliveryDocumentSchema.parse(document),
  });
  if (error) throw deliverySqlError("SAVE", error);
  return data as number;
}
export async function readDeliveryContext(admin: SupabaseClient, artifactId: string, organizationId: string) {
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
export type DeliveryContext = Awaited<ReturnType<typeof readDeliveryContext>>;
