import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { HybridPublicationPackage } from "../contracts/hybrid-publication-package";
import { hybridPublicationAssetSchema, type HybridPublicationAsset } from "../contracts/hybrid-publication-preparation";
import type { buildHybridPublicationPackage } from "./hybrid-publication-payload";

const approvedStatuses = ["APPROVED", "EXPORTED", "PUBLISHED"];
const productionBuckets = ["production-assets", "production-videos"];
const renderReviewStatus = "READY_FOR_QA";
const sharedVideoGrantSchema = z.strictObject({
  organization_id: z.uuid(),
  target_artifact_id: z.uuid(),
  source_artifact_id: z.uuid(),
  asset_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
type PublicationScope = Pick<HybridPublicationPackage["source"], "organization_id" | "artifact_id">;
type RenderEvidence = {
  material_component_id: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  metadata: Record<string, unknown> | null;
};

function normalizedStoragePath(bucket: string, path: string) {
  return path.startsWith(`${bucket}/`) ? path.slice(bucket.length + 1) : path;
}

function isSharedSourcePath(path: string, organizationId: string, artifactId: string) {
  return path.startsWith(`organizations/${organizationId}/artifacts/${artifactId}/`);
}

function isStoragePath(path: string) {
  return /^[\w./-]+$/.test(path) && path.split("/").every(part => part && part !== "." && part !== "..");
}

function hasVerifiedRenderPath(row: RenderEvidence, source: PublicationScope) {
  const renderId = z.uuid().safeParse(row.metadata?.render_request_id);
  if (!renderId.success || !row.material_component_id ||
      row.storage_bucket !== "production-videos" || !row.storage_path ||
      row.metadata?.integrity_method !== "storage-stream-sha256-v1") return false;

  // El worker de integridad registra esta evidencia y el trigger de production_assets la protege.
  const path = normalizedStoragePath(row.storage_bucket, row.storage_path);
  return path === `organizations/${source.organization_id}/artifacts/${source.artifact_id}/components/${row.material_component_id}/renders/${renderId.data}/final.mp4`;
}

function verifiedRenderCandidates(db: SupabaseClient, source: PublicationScope) {
  return db.from("production_assets")
    .select("id,mime_type,file_size_bytes,checksum,material_component_id,storage_bucket,storage_path,metadata")
    .eq("organization_id", source.organization_id).eq("artifact_id", source.artifact_id)
    .eq("provider", "hyperframes").eq("asset_type", "FINAL_VIDEO").eq("qa_status", renderReviewStatus)
    .eq("mime_type", "video/mp4").not("checksum", "is", null);
}

function sharedVideoGrant(source: PublicationScope) {
  const raw = process.env.HYBRID_PUBLICATION_SHARED_VIDEO;
  if (!raw) return null;
  try {
    const grant = sharedVideoGrantSchema.safeParse(JSON.parse(raw));
    if (grant.success && grant.data.organization_id === source.organization_id &&
      grant.data.target_artifact_id === source.artifact_id && grant.data.source_artifact_id !== source.artifact_id) {
      return grant.data;
    }
  } catch {
    // Una configuración inválida no concede acceso a otro artefacto.
  }
  return null;
}

async function readSharedHybridPublicationVideo(db: SupabaseClient, source: PublicationScope) {
  const grant = sharedVideoGrant(source);
  if (!grant) return null;

  const { data, error } = await db.from("production_assets")
    .select("id,mime_type,file_size_bytes,checksum,public_url,storage_bucket,storage_path")
    .eq("id", grant.asset_id).eq("organization_id", source.organization_id).eq("artifact_id", grant.source_artifact_id)
    .eq("mime_type", "video/mp4").eq("checksum", grant.sha256)
    .in("qa_status", approvedStatuses).in("storage_bucket", productionBuckets)
    .not("storage_path", "is", null).maybeSingle();
  if (error) throw new Error("No se pudo comprobar el video compartido para este taller.");
  if (!data || typeof data.storage_path !== "string" || !productionBuckets.includes(data.storage_bucket)) return null;
  const path = normalizedStoragePath(data.storage_bucket, data.storage_path);
  if (!isStoragePath(path) || !isSharedSourcePath(path, source.organization_id, grant.source_artifact_id)) return null;
  const asset = hybridPublicationAssetSchema.parse({
    id: data.id, mime: data.mime_type, bytes: data.file_size_bytes, sha256: data.checksum,
  });
  return { asset, publicUrl: typeof data.public_url === "string" ? data.public_url : null, storagePath: data.storage_path };
}

export function createHybridPublicationFileResolver(
  db: SupabaseClient, source: PublicationScope, componentIdsByLesson: Map<string, string[]>,
): Parameters<typeof buildHybridPublicationPackage>[0]["resolveFile"] {
  let sharedVideo: ReturnType<typeof readSharedHybridPublicationVideo> | undefined;
  return async ({ path, lessonId, purpose }) => {
    if (purpose === "video") {
      sharedVideo ??= readSharedHybridPublicationVideo(db, source);
      const shared = await sharedVideo;
      if (shared && (path === shared.publicUrl || path === shared.storagePath)) return shared.asset;
    }

    const componentIds = componentIdsByLesson.get(lessonId);
    if (!componentIds?.length) throw new Error("El archivo no pertenece a un componente vigente de Academy.");
    const pathField = /^https:\/\//i.test(path) ? "public_url" : "storage_path";
    const { data, error } = await db.from("production_assets")
      .select("id,mime_type,file_size_bytes,checksum")
      .eq("artifact_id", source.artifact_id).eq("organization_id", source.organization_id)
      .in("material_component_id", componentIds).in("qa_status", approvedStatuses)
      .eq(pathField, path)
      .not("storage_bucket", "is", null).not("storage_path", "is", null).limit(2);
    if (error || !data || data.length > 1) throw new Error("El archivo requiere una referencia de Storage aprobada y única.");
    let [row] = data;
    if (!row && purpose === "video") {
      const renders = await verifiedRenderCandidates(db, source)
        .in("material_component_id", componentIds).eq(pathField, path).limit(2);
      if (!renders.error && renders.data?.length === 1 && hasVerifiedRenderPath(renders.data[0], source)) {
        [row] = renders.data;
      }
    }
    if (!row) throw new Error("El archivo requiere una referencia de Storage aprobada y única o un MP4 final interno con integridad verificada.");
    const asset = hybridPublicationAssetSchema.parse({ id: row.id, mime: row.mime_type, bytes: row.file_size_bytes, sha256: row.checksum });
    if (purpose === "video" && !asset.mime.startsWith("video/")) {
      throw new Error("La referencia aprobada no corresponde a un archivo de video.");
    }
    return asset;
  };
}

export async function readHybridPublicationAsset(
  db: SupabaseClient, source: HybridPublicationPackage["source"], asset: HybridPublicationAsset,
  lessonVideo = false,
) {
  const stream = await openHybridPublicationAsset(db, source, asset, AbortSignal.timeout(30_000), lessonVideo);
  const bytes = new Uint8Array(asset.bytes);
  let length = 0;
  for await (const part of stream) {
    bytes.set(part, length);
    length += part.byteLength;
  }
  return bytes;
}

export async function openHybridPublicationAsset(
  db: SupabaseClient, source: HybridPublicationPackage["source"], asset: HybridPublicationAsset, signal: AbortSignal,
  lessonVideo = false,
) {
  const grant = sharedVideoGrant(source);
  const sourceArtifactId = asset.mime === "video/mp4" && grant?.asset_id === asset.id && grant.sha256 === asset.sha256
    ? grant.source_artifact_id
    : source.artifact_id;
  const { data: approved, error } = await db.from("production_assets")
    .select("storage_bucket,storage_path")
    .eq("id", asset.id).eq("organization_id", source.organization_id).eq("artifact_id", sourceArtifactId)
    .eq("mime_type", asset.mime).eq("file_size_bytes", asset.bytes).eq("checksum", asset.sha256)
    .in("qa_status", approvedStatuses).maybeSingle();
  let data = approved;
  if (!error && !data && lessonVideo && asset.mime === "video/mp4" && sourceArtifactId === source.artifact_id) {
    const render = await verifiedRenderCandidates(db, source)
      .eq("id", asset.id).eq("file_size_bytes", asset.bytes).eq("checksum", asset.sha256).maybeSingle();
    if (!render.error && render.data && hasVerifiedRenderPath(render.data, source)) {
      data = render.data;
    }
  }
  if (error || !data || !productionBuckets.includes(data.storage_bucket)
    || typeof data.storage_path !== "string") throw new Error("El recurso aprobado ya no está disponible para el envío.");
  const bucket: string = data.storage_bucket;
  const path = normalizedStoragePath(bucket, data.storage_path);
  if (!isStoragePath(path) ||
    (sourceArtifactId !== source.artifact_id && !isSharedSourcePath(path, source.organization_id, sourceArtifactId))) {
    throw new Error("La ruta aprobada de Storage no es válida.");
  }
  const { data: stream, error: downloadError } = await db.storage.from(bucket)
    .download(path, {}, { signal }).asStream();
  if (downloadError || !stream) throw new Error("No se pudo recuperar el archivo de publicación.");
  return (async function* () {
    const reader = stream.getReader();
    const hash = createHash("sha256");
    let length = 0;
    try {
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        length += part.value.byteLength;
        if (length > asset.bytes) throw new Error("El archivo excedió el tamaño aprobado.");
        hash.update(part.value);
        if (length === asset.bytes) {
          if (!(await reader.read()).done || hash.digest("hex") !== asset.sha256) {
            throw new Error("El archivo cambió después de ser aprobado.");
          }
          yield part.value;
          return;
        }
        yield part.value;
      }
      throw new Error("El archivo está incompleto.");
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  })();
}
