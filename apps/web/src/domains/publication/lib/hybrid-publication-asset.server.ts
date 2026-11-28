import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HybridPublicationPackage } from "../contracts/hybrid-publication-package";
import type { HybridPublicationAsset } from "../contracts/hybrid-publication-preparation";

export async function readHybridPublicationAsset(
  db: SupabaseClient, source: HybridPublicationPackage["source"], asset: HybridPublicationAsset,
) {
  const { data, error } = await db.from("production_assets")
    .select("storage_bucket,storage_path")
    .eq("id", asset.id).eq("organization_id", source.organization_id).eq("artifact_id", source.artifact_id)
    .eq("mime_type", asset.mime).eq("file_size_bytes", asset.bytes).eq("checksum", asset.sha256)
    .in("qa_status", ["APPROVED", "EXPORTED", "PUBLISHED"]).maybeSingle();
  if (error || !data || !["production-assets", "production-videos"].includes(data.storage_bucket)
    || typeof data.storage_path !== "string") throw new Error("El recurso aprobado ya no está disponible para el envío.");
  const bucket: string = data.storage_bucket;
  const path = data.storage_path.startsWith(`${bucket}/`) ? data.storage_path.slice(bucket.length + 1) : data.storage_path;
  if (!/^[\w./-]+$/.test(path) || path.split("/").some((part: string) => !part || part === "." || part === "..")) {
    throw new Error("La ruta aprobada de Storage no es válida.");
  }
  const { data: stream, error: downloadError } = await db.storage.from(bucket)
    .download(path, {}, { signal: AbortSignal.timeout(30000) }).asStream();
  if (downloadError || !stream) throw new Error("No se pudo recuperar el archivo de publicación.");
  const bytes = new Uint8Array(asset.bytes);
  const reader = stream.getReader();
  let length = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      if (part.value.byteLength > bytes.length - length) throw new Error("El archivo excedió el tamaño aprobado.");
      bytes.set(part.value, length);
      length += part.value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (length !== bytes.length || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
    throw new Error("El archivo cambió después de ser aprobado.");
  }
  return bytes;
}
