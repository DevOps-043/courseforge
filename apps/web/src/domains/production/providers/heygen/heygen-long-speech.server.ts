import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { HEYGEN_MAX_TEXT_INPUT_CHARACTERS } from "./heygen-request-constraints";
import { HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES } from "./heygen.types";

// El límite de texto del proveedor supera lo que Starfish sintetiza en una petición de 120 s.
const SPEECH_PART_LIMIT = 750;

export function splitHeygenNarration(text: string, checkpoint?: unknown) {
  if (checkpoint && typeof checkpoint === "object") {
    if ("audio_url" in checkpoint) return [text];
    if ("parts" in checkpoint && Array.isArray(checkpoint.parts)) {
      // Los trabajos previos usaban cortes de 5000. Conservar solo el prefijo ya sintetizado.
      const legacyCount = "legacy_count" in checkpoint ? Number(checkpoint.legacy_count) : checkpoint.parts.length;
      if (legacyCount > 0) {
        const original = splitText(text, HEYGEN_MAX_TEXT_INPUT_CHARACTERS);
        return [
          ...original.slice(0, legacyCount),
          ...original.slice(legacyCount).flatMap((part) => splitText(part, SPEECH_PART_LIMIT)),
        ];
      }
    }
  }
  return splitText(text, SPEECH_PART_LIMIT);
}

function splitText(text: string, limit: number) {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const prefix = rest.slice(0, limit);
    const sentence = Math.max(prefix.lastIndexOf("\n"), prefix.lastIndexOf(". "));
    let end = sentence >= limit / 2 ? sentence + 1 : prefix.lastIndexOf(" ");
    if (end < 1) end = /[\uD800-\uDBFF]$/.test(prefix) ? limit - 1 : limit;
    parts.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

export async function joinHeygenSpeech(
  count: number,
  download: (index: number) => Promise<{ buffer: Buffer; extension: string }>,
) {
  const executable = (await import("@remotion/renderer")).RenderInternals.getExecutablePath({
    binariesDirectory: null, indent: false, logLevel: "error", type: "ffmpeg",
  });
  const directory = await mkdtemp(join(tmpdir(), "courseforge-voice-"));
  try {
    const inputs: string[] = [];
    let bytes = 0;
    for (let index = 0; index < count; index++) {
      const part = await download(index);
      bytes += part.buffer.length;
      if (bytes > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) throw new Error("La locución supera el tamaño permitido.");
      const path = join(directory, String(index));
      await writeFile(path, part.buffer);
      const format = part.extension === "m4a" ? "mov" : part.extension;
      inputs.push("-protocol_whitelist", "file", "-f", format, "-i", path);
    }
    const output = join(directory, "voz.wav");
    await promisify(execFile)(executable, [
      "-nostdin", "-v", "error", ...inputs,
      "-filter_complex", "concat=n=" + count + ":v=0:a=1",
      "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", "-t", "601", output,
    ], { timeout: 60000, windowsHide: true }).catch(() => {
      throw new Error("No se pudieron unir las partes de la locución. Reintenta el procesamiento del audio.");
    });
    const buffer = await readFile(output);
    const data = buffer.indexOf("data", 12);
    if (data < 0 || buffer.readUInt32LE(data + 4) > 600 * 48000) {
      throw new Error("La locución supera los 10 minutos. Divide el video en escenas.");
    }
    return buffer;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
