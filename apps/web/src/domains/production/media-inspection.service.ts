import { readFile } from "node:fs/promises";
import { ALL_FORMATS, BlobSource, BufferSource, FilePathSource, Input } from "mediabunny";
import sharp from "sharp";

export class StandaloneMediaValidationError extends Error {}

/** Un Blob o un archivo en disco se leen por fragmentos: el video no se copia completo en memoria. */
export type StandaloneMediaInput = Uint8Array | Blob | { filePath: string };
const inputBytes = async (input: StandaloneMediaInput) => input instanceof Uint8Array ? input
  : input instanceof Blob ? new Uint8Array(await input.arrayBuffer()) : new Uint8Array(await readFile(input.filePath));
export async function inspectStandaloneMedia(bytes: StandaloneMediaInput, mimeType: string) {
  if (mimeType.startsWith("image/")) {
    const image = await sharp(await inputBytes(bytes), { limitInputPixels: 1920 * 1920 }).metadata();
    if (`image/${image.format}` !== mimeType || !image.width || !image.height) {
      throw new StandaloneMediaValidationError("El contenido no corresponde al formato de imagen.");
    }
    return { width: image.width, height: image.height, duration: null, hasAudio: false };
  }
  const media = new Input({ formats: ALL_FORMATS, source: bytes instanceof Uint8Array ? new BufferSource(bytes) : bytes instanceof Blob ? new BlobSource(bytes) : new FilePathSource(bytes.filePath) });
  try {
    const detectedMime = (await media.getFormat())?.mimeType;
    if (detectedMime !== mimeType && !(mimeType === "audio/wav" && detectedMime === "audio/x-wav")) {
      throw new StandaloneMediaValidationError("El contenido no corresponde al formato indicado.");
    }
    const video = await media.getPrimaryVideoTrack();
    const audio = await media.getPrimaryAudioTrack();
    if (mimeType.startsWith("video/") ? !video : !audio || Boolean(video)) {
      throw new StandaloneMediaValidationError("El archivo no contiene las pistas esperadas.");
    }
    const duration = await media.getDurationFromMetadata() ?? await media.computeDuration();
    if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) throw new StandaloneMediaValidationError("Duración inválida.");
    return { duration, hasAudio: Boolean(audio), width: video ? await video.getDisplayWidth() : undefined,
      height: video ? await video.getDisplayHeight() : undefined };
  } finally { media.dispose(); }
}
