import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { BufferSource, Input, WEBM } from "mediabunny";

const runFile = promisify(execFile);
const MAX_AVATAR_PIXELS = 4096 * 4096;
const DECODE_TIMEOUT_MS = 5000;

export class HeygenAlphaVerificationUnavailableError extends Error {
  constructor(cause: unknown) {
    super("El verificador de transparencia no pudo procesar el video. Reintenta la importación.", { cause });
  }
}

async function readWebmTrack(buffer: Uint8Array) {
  const input = new Input({ formats: [WEBM], source: new BufferSource(buffer) });
  try {
    const video = await input.getPrimaryVideoTrack();
    const codec = await video?.getCodec();
    if (!video || (codec !== "vp8" && codec !== "vp9")) return null;
    const duration = await video.getDurationFromMetadata();
    return {
      decoder: codec === "vp9" ? "libvpx-vp9" : "libvpx",
      duration: typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : 0,
    };
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

export async function hasVisibleWebmTransparency(buffer: Uint8Array): Promise<boolean> {
  const track = await readWebmTrack(buffer);
  if (!track) return false;

  const directory = await mkdtemp(join(tmpdir(), "courseforge-heygen-alpha-"));
  try {
    const path = join(directory, "avatar.webm");
    await writeFile(path, buffer);
    const executable = process.platform === "win32"
      ? "ffmpeg"
      : (await import("@remotion/renderer")).RenderInternals.getExecutablePath({
          binariesDirectory: null, indent: false, logLevel: "error", type: "ffmpeg",
        });
    const timestamps = track.duration > 0.1 ? [0, track.duration / 2, track.duration * 0.8] : [0];
    for (const timestamp of timestamps) {
      const { stdout } = await runFile(executable, [
        "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
        "-ss", timestamp.toFixed(6), "-f", "matroska", "-c:v", track.decoder,
        "-threads", "2", "-max_pixels", String(MAX_AVATAR_PIXELS), "-i", path,
        "-map", "0:V:0", "-frames:v", "1", "-filter_threads", "1",
        "-vf", "format=rgba,alphaextract", "-pix_fmt", "gray", "-threads", "1",
        "-f", "rawvideo", "pipe:1",
      ], { encoding: "buffer", maxBuffer: MAX_AVATAR_PIXELS, timeout: DECODE_TIMEOUT_MS, windowsHide: true });
      if (stdout.some((alpha) => alpha < 255)) return true;
    }
    return false;
  } catch (error) {
    // Un fallo de infraestructura no invalida el resultado del proveedor ni obliga a generarlo otra vez.
    throw new HeygenAlphaVerificationUnavailableError(error);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
