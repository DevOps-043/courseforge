import type { HeygenAvatarVideoOutputFormat } from "./heygen.types";
import type { AvatarClip } from "@/domains/materials/types/materials.types";

export function isWebmAvatarClip(clip: {
  file_name?: string;
  public_url?: string;
  storage_path?: string;
}) {
  const path = clip.storage_path || clip.file_name || clip.public_url || "";
  return /\.webm$/i.test(path.split(/[?#]/, 1)[0] ?? "");
}

export function needsTransparentAvatarReplacement(clip: AvatarClip) {
  return !clip.deleted && clip.status === "COMPLETED"
    && (clip.expected_media_mode ?? "avatar") === "avatar" && !isWebmAvatarClip(clip);
}

export function getHeygenTransparencyError(params: {
  outputFormat: HeygenAvatarVideoOutputFormat;
  background?: unknown;
  metadata?: Record<string, unknown> | null;
}) {
  if (params.outputFormat !== "webm") return null;
  if (params.background) return "Quita el fondo configurado para generar un WebM transparente.";

  const metadata = params.metadata;
  const syncedFields = metadata?.synced_fields;
  // Los registros históricos guardaban false también cuando HeyGen omitía el campo.
  const hasMattingEvidence = !Array.isArray(syncedFields)
    || syncedFields.includes("supports_matting") || syncedFields.includes("matting_enabled");
  return metadata?.supports_matting === false && hasMattingEvidence
    ? "El avatar seleccionado no admite separación de fondo. Elige otro avatar o desactiva el fondo transparente."
    : null;
}
