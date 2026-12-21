import sharp from "sharp";
import { requireDeliveryAccess } from "../course-delivery/services/delivery-access";
import { assertAcademyMaterialsCurrent } from "../course-delivery/services/academy-scope.server";
import { readDeliveryContext, readDeliveryWorkspace } from "../course-delivery/services/delivery-repository";
import { deliveryReadiness } from "../course-delivery/services/delivery-readiness";
import { deliveryEnabled } from "../course-delivery/config/delivery-enabled";
import { assertCourseSourcePublication, assertNoPrivateSourceReferences } from "../course-sources/course-source-publication";
import { buildHybridPublicationPackage } from "./lib/hybrid-publication-payload";
import { createHybridPublicationFileResolver } from "./lib/hybrid-publication-asset.server";
import { hybridCapabilityInput, negotiateHybridPublication } from "./lib/hybrid-publication-transport.server";
import { HYBRID_ASSET_MAX_BYTES, HYBRID_LEGACY_PACKAGE_MAX_BYTES } from "./contracts/hybrid-publication-preparation";
import { hybridThumbnailPath } from "./contracts/hybrid-publication-package";
import { getThumbnailUploadExtension, THUMBNAIL_UPLOAD_MAX_BYTES } from "./thumbnail-upload-policy";
import { readPublicationData } from "./publication-data.server";

/** Prepara el snapshot del outbox desde lectores de servidor. La intención se asigna antes de encolar. */
export async function prepareHybridPublication(input: {
  artifactId: string;
  publicationId: string;
  publicationRevision: number;
  expectedDraft: { id: string; revision: number };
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
  const publication = await readPublicationData(admin, artifactId, tenant.organizationId);
  if (!publication.request || publication.request.status !== "READY" || publication.request.upstream_dirty) {
    throw new Error("Revisa el formulario de publicación para el contenido vigente.");
  }
  if (publication.request.id !== input.expectedDraft.id || publication.request.draft_revision !== input.expectedDraft.revision) {
    throw new Error("El borrador cambió mientras se preparaba el paquete híbrido. Actualiza y vuelve a intentarlo.");
  }
  const documentary = await assertCourseSourcePublication(admin, artifactId);
  const capabilityInput = hybridCapabilityInput(tenant, publication.request.instructor_email);
  const thumbnailUrl = publication.request.thumbnail_url;
  const capabilities = await negotiateHybridPublication({
    ...capabilityInput, ...(thumbnailUrl ? { course_thumbnail: true as const } : {}),
  });
  if (thumbnailUrl) {
    const path = hybridThumbnailPath(thumbnailUrl, tenant.organizationId, artifactId);
    const storage = admin.storage.from("thumbnails");
    if (!path || storage.getPublicUrl(path).data.publicUrl !== thumbnailUrl) {
      throw new Error("Sube la portada desde Publicar para este taller.");
    }
    const { data: info, error: infoError } = await storage.info(path);
    if (infoError || !info?.size || info.size > THUMBNAIL_UPLOAD_MAX_BYTES) {
      throw new Error("La portada no está disponible o supera los 5 MiB. Vuelve a subirla.");
    }
    const { data: file, error } = await storage.download(path);
    if (error || !file || file.size <= 0 || file.size > THUMBNAIL_UPLOAD_MAX_BYTES) {
      throw new Error("No se pudo comprobar la portada. Vuelve a subirla.");
    }
    const metadata = await sharp(Buffer.from(await file.arrayBuffer())).metadata().catch(() => null);
    if (!metadata || getThumbnailUploadExtension("image/" + metadata.format) !== path.split(".").at(-1)) {
      throw new Error("El archivo de portada no es una imagen válida del formato indicado.");
    }
  }
  const componentIdsByLesson = new Map(publication.lessons.map(lesson => [
    lesson.id, lesson.components.flatMap(component => component.id ? [component.id] : []),
  ]));
  const resolveFile = createHybridPublicationFileResolver(admin,
    { artifact_id: artifactId, organization_id: tenant.organizationId }, componentIdsByLesson);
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
