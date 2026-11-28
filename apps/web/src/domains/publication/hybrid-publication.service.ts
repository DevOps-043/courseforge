import { requireDeliveryAccess } from "../course-delivery/services/delivery-access";
import { assertAcademyMaterialsCurrent } from "../course-delivery/services/academy-scope.server";
import { readDeliveryContext, readDeliveryWorkspace } from "../course-delivery/services/delivery-repository";
import { deliveryReadiness } from "../course-delivery/services/delivery-readiness";
import { deliveryEnabled } from "../course-delivery/config/delivery-enabled";
import { assertCourseSourcePublication, assertNoPrivateSourceReferences } from "../course-sources/course-source-publication";
import { buildHybridPublicationPackage } from "./lib/hybrid-publication-payload";
import { negotiateHybridPublication } from "./lib/hybrid-publication-transport.server";
import { HYBRID_ASSET_MAX_BYTES, HYBRID_LEGACY_PACKAGE_MAX_BYTES, hybridPublicationAssetSchema } from "./contracts/hybrid-publication-preparation";
import type { PublicationDataResult } from "./types/publication.types";

type FileResolver = Parameters<typeof buildHybridPublicationPackage>[0]["resolveFile"];

/** Prepara el snapshot del outbox desde lectores de servidor. La intención se asigna antes de encolar. */
export async function prepareHybridPublication(input: {
  artifactId: string;
  publicationId: string;
  publicationRevision: number;
  readPublication: (artifactId: string, organizationId: string) => Promise<PublicationDataResult>;
}) {
  const { artifactId, publicationId, publicationRevision } = input;
  const { admin, tenant } = await requireDeliveryAccess(artifactId, true);
  if (!deliveryEnabled()) throw new Error("La autoría híbrida está temporalmente deshabilitada.");
  const workspace = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
  if (workspace.document.config.mode !== "HYBRID") throw new Error("El curso no usa publicación híbrida.");
  const context = await readDeliveryContext(admin, artifactId, tenant.organizationId);
  if (!deliveryReadiness(workspace.document, context).documentsReady) {
    throw new Error("Aprueba el recorrido, los materiales y los documentos vigentes antes de preparar la publicación.");
  }
  await assertAcademyMaterialsCurrent(admin, artifactId);
  const publication = await input.readPublication(artifactId, tenant.organizationId);
  if (!publication.request || publication.request.status !== "READY" || publication.request.upstream_dirty) {
    throw new Error("Revisa el formulario de publicación para el contenido vigente.");
  }
  const documentary = await assertCourseSourcePublication(admin, artifactId);
  const capabilityInput = {
    actor_id: tenant.userId, organization_id: tenant.organizationId, organization_slug: tenant.organizationSlug,
    instructor_email: publication.request.instructor_email,
  };
  const capabilities = await negotiateHybridPublication(capabilityInput);
  const componentIdsByLesson = new Map(publication.lessons.map(lesson => [
    lesson.id, lesson.components.flatMap(component => component.id ? [component.id] : []),
  ]));
  const resolveFile: FileResolver = async ({ path, lessonId, purpose }) => {
    const componentIds = componentIdsByLesson.get(lessonId);
    if (!componentIds?.length) throw new Error("El archivo no pertenece a un componente vigente de Academy.");
    const { data, error } = await admin.from("production_assets")
      .select("id,mime_type,file_size_bytes,checksum")
      .eq("artifact_id", artifactId)
      .eq("organization_id", tenant.organizationId)
      .in("material_component_id", componentIds)
      .in("qa_status", ["APPROVED", "EXPORTED", "PUBLISHED"])
      .eq(/^https:\/\//i.test(path) ? "public_url" : "storage_path", path)
      .not("storage_bucket", "is", null)
      .not("storage_path", "is", null)
      .limit(2);
    if (error || data?.length !== 1) throw new Error("El archivo requiere una referencia de Storage aprobada y única.");
    const row = data[0];
    const asset = hybridPublicationAssetSchema.parse({
      id: row.id, mime: row.mime_type, bytes: row.file_size_bytes, sha256: row.checksum,
    });
    if (purpose === "video" && !asset.mime.startsWith("video/")) {
      throw new Error("La referencia aprobada no corresponde a un archivo de video.");
    }
    return asset;
  };
  const payload = await buildHybridPublicationPackage({
    workspace, context, publication: { ...publication, request: publication.request },
    organizationSlug: tenant.organizationSlug, instructorId: capabilities.instructor_id,
    publicationId, publicationRevision, resolveFile,
  });
  const largest = Math.max(0, ...payload.assets.map(asset => asset.bytes));
  if (largest > HYBRID_ASSET_MAX_BYTES ||
      payload.assets.reduce((sum, asset) => sum + asset.bytes, 0) > HYBRID_LEGACY_PACKAGE_MAX_BYTES) {
    const receiver = await negotiateHybridPublication({ ...capabilityInput, large_video: true });
    if (receiver.instructor_id !== capabilities.instructor_id ||
        !receiver.max_video_bytes || receiver.max_video_bytes < largest) {
      throw new Error("Academy aún no admite el tamaño de los videos de esta publicación.");
    }
  }
  if (documentary) assertNoPrivateSourceReferences(payload);
  const current = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
  if (current.revision !== workspace.revision) throw new Error("La revisión cambió mientras se preparaba el paquete híbrido.");
  return {
    kind: "HYBRID_V2" as const, actor_id: tenant.userId, workspace_revision: workspace.revision,
    documentary: documentary ? { revision: documentary.revision, fingerprint: documentary.fingerprint } : null,
    publication: payload,
  };
}
