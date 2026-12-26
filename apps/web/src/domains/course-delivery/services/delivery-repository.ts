import type { SupabaseClient } from "@supabase/supabase-js";
import { deliveryDocumentSchema, emptyDeliveryDocument, type DeliveryWorkspace, type DeliveryDocument, type DeliveryOperation } from "../types/delivery.schemas";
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
async function assertDeliveryArtifact(admin: SupabaseClient, artifactId: string, organizationId: string) {
  const artifact = await admin.from("artifacts").select("id,organization_id,idea_central").eq("id", artifactId).eq("organization_id", organizationId).single();
  if (artifact.error || !artifact.data) throw new Error("No se pudo verificar el contexto del curso.");
  return { idea_central: artifact.data.idea_central };
}
async function readDeliveryCurriculum(admin: SupabaseClient, artifactId: string) {
  const syllabus = await admin.from("syllabus").select("modules,state").eq("artifact_id", artifactId).maybeSingle();
  if (syllabus.error) throw new Error("No se pudo verificar el contexto del curso.");
  const modules = syllabus.data?.modules || [];
  // El contexto completo comprueba primero las demás lecturas, como antes de la extracción.
  return { modules, get lessons() { return curriculumLessons(modules); }, syllabusApproved: syllabus.data?.state === "STEP_APPROVED", syllabusHash: deliveryHash(modules) };
}
async function readDeliveryNexus(admin: SupabaseClient, artifactId: string) {
  const nexus = await admin.from("instructional_plans").select("lesson_plans,state").eq("artifact_id", artifactId).maybeSingle();
  if (nexus.error) throw new Error("No se pudo verificar el contexto del curso.");
  return { nexus: nexus.data?.lesson_plans || null, nexusHash: deliveryHash(nexus.data?.lesson_plans || null), nexusState: nexus.data?.state };
}
async function readDeliverySources(admin: SupabaseClient, artifactId: string, curation?: { id: string } | null) {
  // El contexto completo aporta la curación ya leída; el job necesita únicamente su id.
  if (curation === undefined) {
    const result = await admin.from("curation").select("id").eq("artifact_id", artifactId).maybeSingle();
    if (result.error) throw new Error("No se pudo verificar el contexto del curso.");
    curation = result.data;
  }
  const rows = curation ? await admin.from("curation_rows").select("*").eq("curation_id", curation.id).order("id") : { data: [], error: null };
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
  return { allSources, sources, sourcesHash: deliveryHash(documentarySourceHash || allSources) };
}
export async function readDeliveryContext(admin: SupabaseClient, artifactId: string, organizationId: string) {
  const artifact = await assertDeliveryArtifact(admin, artifactId, organizationId);
  // Estas tablas no tienen organization_id: solo se leen después de comprobar que el
  // artefacto pertenece a la organización. materials y curation_rows se leen completos
  // porque approve_course_delivery compara esas filas tal cual.
  const [curriculum, nexus, materials, curation] = await Promise.all([
    readDeliveryCurriculum(admin, artifactId),
    readDeliveryNexus(admin, artifactId),
    admin.from("materials").select("*").eq("artifact_id", artifactId).maybeSingle(),
    admin.from("curation").select("id,state,qa_decision").eq("artifact_id", artifactId).maybeSingle(),
  ]);
  if ([materials, curation].some(result => result.error)) throw new Error("No se pudo verificar el contexto del curso.");
  const { allSources, sources, sourcesHash } = await readDeliverySources(admin, artifactId, curation.data ?? null);
  return {
    title: artifact.idea_central || "Curso", modules: curriculum.modules, lessons: curriculum.lessons, syllabusApproved: curriculum.syllabusApproved,
    syllabusHash: curriculum.syllabusHash, nexus: nexus.nexus, nexusHash: nexus.nexusHash,
    nexusState: nexus.nexusState, materials: materials.data, curation: curation.data, allSources, sources, sourcesHash,
  };
}
export type DeliveryContext = Awaited<ReturnType<typeof readDeliveryContext>>;
export type DeliveryRunInputs = Pick<DeliveryContext, "modules" | "lessons" | "syllabusHash" | "sources"> & {
  nexusHash: string | null;
  sourcesHash: string | null;
};
export async function readDeliveryRunInputs(admin: SupabaseClient, artifactId: string, organizationId: string, operation: DeliveryOperation): Promise<DeliveryRunInputs> {
  // La comprobación de pertenencia precede también a todas las lecturas ligeras.
  await assertDeliveryArtifact(admin, artifactId, organizationId);
  const [curriculum, nexus, sources] = await Promise.all([
    readDeliveryCurriculum(admin, artifactId),
    operation === "MATERIALS" ? readDeliveryNexus(admin, artifactId) : null,
    operation === "MATERIALS" ? readDeliverySources(admin, artifactId) : null,
  ]);
  return { modules: curriculum.modules, lessons: curriculum.lessons, syllabusHash: curriculum.syllabusHash,
    nexusHash: nexus?.nexusHash ?? null, sourcesHash: sources?.sourcesHash ?? null, sources: sources?.sources ?? [] };
}
