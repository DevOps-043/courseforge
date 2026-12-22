import { HeygenApiError } from "./heygen.client";
import { joinHeygenSpeech } from "./heygen-long-speech.server";
import { createHash } from "node:crypto";
import { resolveImportedAudioFormat } from "../../audio-processing/audio-source-format";
import { PRODUCTION_MEDIA_CACHE_CONTROL_SECONDS } from "../../media-storage.config";
import {
  PRODUCTION_ASSET_TYPES,
  PRODUCTION_QA_STATUSES,
} from "../../types/production.types";
import {
  HEYGEN_ALLOWED_AUDIO_HOSTS,
  HEYGEN_AUDIO_IMPORT_TIMEOUT_MS,
  HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES,
  HEYGEN_VIDEO_STORAGE_BUCKET,
  type HeygenGeneratedSpeech,
  type HeygenProductionJobRow,
  type HeygenSupabaseClient,
} from "./heygen.types";
import {
  HeygenRepository,
  resolveHeygenStorageObjectPath,
} from "./heygen.repository";
import { resolveHeygenJobFileStem } from "./heygen-asset-naming";

export interface HeygenImportedVoiceAsset {
  durationSeconds: number | null;
  id: string;
  publicUrl: string;
  providerRequestId: string | null;
  storagePath: string;
  wordTimestamps: HeygenGeneratedSpeech["wordTimestamps"];
}

export class HeygenAudioImportService {
  private readonly repository: HeygenRepository;

  constructor(
    private readonly supabase: HeygenSupabaseClient,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.repository = new HeygenRepository(supabase);
  }

  async findImportedVoice(jobId: string): Promise<HeygenImportedVoiceAsset | null> {
    const existing = await this.repository.findVoiceAudioAssetByJob(jobId);
    if (!existing?.public_url || !existing.storage_path) return null;

    const metadata = isRecord(existing.metadata) ? existing.metadata : {};
    return {
      durationSeconds: preciseDuration(existing),
      id: existing.id,
      publicUrl: existing.public_url,
      providerRequestId: typeof metadata.provider_request_id === "string"
        ? metadata.provider_request_id
        : null,
      storagePath: existing.storage_path,
      wordTimestamps: parseWordTimestamps(metadata.word_timestamps),
    };
  }

  async importGeneratedSpeech(params: {
    createdBy?: string | null;
    job: HeygenProductionJobRow;
    scriptHash: string;
    combinedAudio?: Buffer;
    speech: HeygenGeneratedSpeech;
    voiceProviderId: string;
  }): Promise<HeygenImportedVoiceAsset> {
    const existing = await this.findImportedVoice(params.job.id);
    if (existing) return existing;

    const downloaded = params.combinedAudio ? {
      buffer: params.combinedAudio,
      extension: "wav",
      contentType: "audio/wav",
      checksum: createHash("sha256").update(params.combinedAudio).digest("hex"),
    } : await downloadHeygenAudioWithLimits({
      fetchImpl: this.fetchImpl,
      url: params.speech.audioUrl,
    });
    const context = buildContextFromJob(params.job);
    const fileStem = resolveHeygenJobFileStem(params.job.input_snapshot, "audio");
    const objectPath = [
      "heygen",
      context.artifactId,
      context.componentId,
      `${fileStem}-${params.job.id.slice(0, 8)}.${downloaded.extension}`,
    ].join("/");

    const { error: uploadError } = await this.supabase.storage
      .from(HEYGEN_VIDEO_STORAGE_BUCKET)
      .upload(objectPath, downloaded.buffer, {
        cacheControl: String(PRODUCTION_MEDIA_CACHE_CONTROL_SECONDS),
        contentType: downloaded.contentType,
        upsert: true,
      });
    if (uploadError) throw uploadError;

    const { data: { publicUrl } } = this.supabase.storage
      .from(HEYGEN_VIDEO_STORAGE_BUCKET)
      .getPublicUrl(objectPath);
    const storagePath = `${HEYGEN_VIDEO_STORAGE_BUCKET}/${objectPath}`;
    const asset = await this.repository.insertGeneratedMediaAsset({
      assetType: PRODUCTION_ASSET_TYPES.VOICE_AUDIO,
      checksum: downloaded.checksum,
      context,
      createdBy: params.createdBy || null,
      durationSeconds: params.speech.durationSeconds,
      externalUrl: params.combinedAudio ? null : params.speech.audioUrl,
      fileSizeBytes: downloaded.buffer.byteLength,
      jobId: params.job.id,
      metadata: {
        asset_display_name: typeof params.job.input_snapshot?.asset_display_name === "string"
          ? params.job.input_snapshot.asset_display_name
          : null,
        file_name: objectPath.split("/").at(-1),
        imported_at: new Date().toISOString(),
        provider_request_id: params.speech.requestId || null,
        script_hash: params.scriptHash,
        voice_provider_id: params.voiceProviderId,
        word_timestamps: params.speech.wordTimestamps,
      },
      mimeType: downloaded.contentType,
      providerJobId: params.speech.requestId || params.job.id,
      publicUrl,
      storageBucket: HEYGEN_VIDEO_STORAGE_BUCKET,
      storagePath,
    });

    return {
      durationSeconds: params.speech.durationSeconds,
      id: asset.id,
      publicUrl,
      providerRequestId: params.speech.requestId || null,
      storagePath,
      wordTimestamps: params.speech.wordTimestamps,
    };
  }

  /**
   * Resolves one speech request without paying for it twice. Recovery order:
   * registry row, already uploaded Storage object, provider URL checkpoint,
   * and only then a new HeyGen request.
   */
  async resolveVoiceAsset(params: {
    createdBy?: string | null;
    generateSpeech: () => Promise<HeygenGeneratedSpeech>;
    job: HeygenProductionJobRow;
    scriptHash: string;
    voiceProviderId: string;
  }): Promise<HeygenImportedVoiceAsset> {
    const existing = await this.findImportedVoice(params.job.id);
    if (existing) return existing;

    const checkpoint = parseHeygenSpeechCheckpoint(params.job.output_snapshot);
    const uploaded = await this.recoverUploadedVoice({
      createdBy: params.createdBy,
      job: params.job,
      scriptHash: params.scriptHash,
      speech: checkpoint,
      voiceProviderId: params.voiceProviderId,
    });
    if (uploaded) return uploaded;

    if (checkpoint) {
      try {
        return await this.importGeneratedSpeech({
          createdBy: params.createdBy,
          job: params.job,
          scriptHash: params.scriptHash,
          speech: checkpoint,
          voiceProviderId: params.voiceProviderId,
        });
      } catch (error) {
        console.warn("[HeyGen voice] Stored provider URL could not be imported; generating a replacement", {
          jobId: params.job.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const speech = await params.generateSpeech();
    await this.repository.checkpointGeneratedSpeech({
      jobId: params.job.id,
      outputSnapshot: params.job.output_snapshot,
      speech,
    });
    return this.importGeneratedSpeech({
      createdBy: params.createdBy,
      job: params.job,
      scriptHash: params.scriptHash,
      speech,
      voiceProviderId: params.voiceProviderId,
    });
  }

  async resolveLongVoice(params: {
    createdBy?: string | null;
    generateSpeech: (text: string) => Promise<HeygenGeneratedSpeech>;
    job: HeygenProductionJobRow;
    texts: string[];
    scriptHash: string;
    voiceProviderId: string;
  }) {
    const checkpoint = params.job.output_snapshot?.speech_checkpoint;
    const saved = isRecord(checkpoint) && Array.isArray(checkpoint.parts) ? checkpoint.parts : [];
    const parts: HeygenGeneratedSpeech[] = [];
    const wordTimestamps: HeygenGeneratedSpeech["wordTimestamps"] = [];
    let durationSeconds = 0;
    for (const [index, text] of params.texts.entries()) {
      const previous = parseHeygenSpeechCheckpoint({ speech_checkpoint: saved[index] });
      const speech = previous ?? await params.generateSpeech(text).catch((error: unknown) => {
        if (error instanceof HeygenApiError && error.status === 408) {
          throw new HeygenApiError({
            status: 408,
            message: `HeyGen agotó el tiempo de espera en la parte ${index + 1} de ${params.texts.length} de la voz. El video aún no se ha enviado. Se conservaron ${index} partes para reanudar.`,
          });
        }
        throw error;
      });
      parts.push(speech);
      if (!previous) {
        await this.repository.checkpointGeneratedSpeech({
          jobId: params.job.id, outputSnapshot: params.job.output_snapshot, speech, parts,
        });
      }
      for (const stamp of speech.wordTimestamps) {
        wordTimestamps.push({ ...stamp, start: stamp.start + durationSeconds, end: stamp.end + durationSeconds });
      }
      durationSeconds += speech.durationSeconds;
      if (durationSeconds > 600) throw new Error("La locución supera los 10 minutos. Divide el video en escenas.");
    }
    const combinedAudio = await joinHeygenSpeech(parts.length, (index) =>
      downloadHeygenAudioWithLimits({ fetchImpl: this.fetchImpl, url: parts[index].audioUrl }),
    );
    return this.importGeneratedSpeech({
      ...params, combinedAudio,
      speech: { ...parts[0], durationSeconds, wordTimestamps },
    });
  }

  async recoverUploadedVoice(params: {
    createdBy?: string | null;
    job: HeygenProductionJobRow;
    scriptHash: string;
    speech?: HeygenGeneratedSpeech | null;
    voiceProviderId: string;
  }): Promise<HeygenImportedVoiceAsset | null> {
    const context = buildContextFromJob(params.job);
    const fileStem = resolveHeygenJobFileStem(params.job.input_snapshot, "audio");
    const directory = ["heygen", context.artifactId, context.componentId].join("/");
    const objectPrefix = `${fileStem}-${params.job.id.slice(0, 8)}.`;
    const { data, error } = await this.supabase.storage
      .from(HEYGEN_VIDEO_STORAGE_BUCKET)
      .list(directory, { limit: 100, search: objectPrefix });
    if (error) throw error;

    const matches = (data || [])
      .filter((entry) => ["mp3", "wav", "m4a", "aac"].some((extension) => entry.name === `${objectPrefix}${extension}`))
      .sort((left, right) => String(right.updated_at || right.created_at || "")
        .localeCompare(String(left.updated_at || left.created_at || "")));
    const stored = matches[0];
    if (!stored) return null;
    if (matches.length > 1) {
      console.warn("[HeyGen voice] Multiple stored audio candidates found", {
        jobId: params.job.id,
        selected: stored.name,
      });
    }

    const objectPath = `${directory}/${stored.name}`;
    const { data: blob, error: downloadError } = await this.supabase.storage
      .from(HEYGEN_VIDEO_STORAGE_BUCKET)
      .download(objectPath);
    if (downloadError) throw downloadError;
    if (!blob || blob.size > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) {
      throw new Error("La voz almacenada de HeyGen excede el limite de importacion.");
    }
    const buffer = Buffer.from(await blob.arrayBuffer());
    if (buffer.byteLength > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) {
      throw new Error("La voz almacenada de HeyGen excede el limite de importacion.");
    }
    const { contentType: mimeType } = resolveImportedAudioFormat("application/octet-stream", buffer);
    const { data: { publicUrl } } = this.supabase.storage
      .from(HEYGEN_VIDEO_STORAGE_BUCKET)
      .getPublicUrl(objectPath);
    const storagePath = `${HEYGEN_VIDEO_STORAGE_BUCKET}/${objectPath}`;
    const speech = params.speech || null;
    const asset = await this.repository.insertGeneratedMediaAsset({
      assetType: PRODUCTION_ASSET_TYPES.VOICE_AUDIO,
      checksum: createHash("sha256").update(buffer).digest("hex"),
      context,
      createdBy: params.createdBy || null,
      durationSeconds: speech?.durationSeconds || params.job.duration_seconds || null,
      externalUrl: speech?.audioUrl || null,
      fileSizeBytes: buffer.byteLength,
      jobId: params.job.id,
      metadata: {
        asset_display_name: typeof params.job.input_snapshot?.asset_display_name === "string"
          ? params.job.input_snapshot.asset_display_name
          : null,
        file_name: stored.name,
        recovered_from_storage_at: new Date().toISOString(),
        provider_request_id: speech?.requestId || null,
        script_hash: params.scriptHash,
        voice_provider_id: params.voiceProviderId,
        word_timestamps: speech?.wordTimestamps || [],
      },
      mimeType,
      providerJobId: speech?.requestId || params.job.id,
      publicUrl,
      storageBucket: HEYGEN_VIDEO_STORAGE_BUCKET,
      storagePath,
    });

    return {
      durationSeconds: speech?.durationSeconds || params.job.duration_seconds || null,
      id: asset.id,
      providerRequestId: speech?.requestId || null,
      publicUrl,
      storagePath,
      wordTimestamps: speech?.wordTimestamps || [],
    };
  }

  async discardImportedVoice(asset: HeygenImportedVoiceAsset) {
    const objectPath = resolveHeygenStorageObjectPath({
      storage_bucket: HEYGEN_VIDEO_STORAGE_BUCKET,
      storage_path: asset.storagePath,
    });
    let cleanupError: unknown = null;
    if (objectPath) {
      const { error } = await this.supabase.storage
        .from(HEYGEN_VIDEO_STORAGE_BUCKET)
        .remove([objectPath]);
      cleanupError = error;
    }

    const { error: archiveError } = await this.supabase
      .from("production_assets")
      .update({
        public_url: null,
        qa_status: PRODUCTION_QA_STATUSES.ARCHIVED,
        updated_at: new Date().toISOString(),
      })
      .eq("id", asset.id)
      .eq("asset_type", PRODUCTION_ASSET_TYPES.VOICE_AUDIO);
    if (archiveError) throw archiveError;
    if (cleanupError) throw cleanupError;
  }
}

export function assertSafeHeygenAudioUrl(rawUrl: string) {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error("HeyGen devolvio una URL de audio invalida.");
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("La URL de audio de HeyGen debe usar HTTPS.");
  }
  const hostname = parsedUrl.hostname.toLowerCase();
  if (!HEYGEN_ALLOWED_AUDIO_HOSTS.some(
    (allowedHost) => hostname === allowedHost || hostname.endsWith(`.${allowedHost}`),
  )) {
    throw new Error("La URL de audio de HeyGen no pertenece a un host permitido.");
  }
}

export async function downloadHeygenAudioWithLimits(params: { fetchImpl?: typeof fetch; url: string }) {
  assertSafeHeygenAudioUrl(params.url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEYGEN_AUDIO_IMPORT_TIMEOUT_MS);
  try {
    const response = await (params.fetchImpl || fetch)(params.url, {
      headers: { Accept: "audio/mpeg,audio/wav,audio/mp4,audio/aac,application/octet-stream" },
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("No se pudo descargar la voz generada por HeyGen.");
    const declaredLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) {
      throw new Error("La voz de HeyGen excede el limite de importacion.");
    }
    const buffer = await readBodyWithLimit(response);
    const format = resolveImportedAudioFormat(response.headers.get("content-type"), buffer);
    return {
      buffer,
      checksum: createHash("sha256").update(buffer).digest("hex"),
      ...format,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function readBodyWithLimit(response: Response) {
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) {
      throw new Error("La voz de HeyGen excede el limite de importacion.");
    }
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > HEYGEN_MAX_AUDIO_IMPORT_SIZE_BYTES) {
      await reader.cancel();
      throw new Error("La voz de HeyGen excede el limite de importacion.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), totalBytes);
}

function buildContextFromJob(job: HeygenProductionJobRow) {
  if (!job.material_component_id) throw new Error("El job de HeyGen no tiene componente asociado.");
  return {
    artifactId: job.artifact_id,
    componentId: job.material_component_id,
    componentType: typeof job.input_snapshot?.component_type === "string"
      ? job.input_snapshot.component_type
      : "UNKNOWN",
    lessonId: job.lesson_id || null,
    materialLessonId: job.material_lesson_id || null,
    moduleId: job.module_id || null,
    organizationId: job.organization_id || null,
  };
}

function preciseDuration(asset: { duration_milliseconds?: number | null; duration_seconds?: number | null }) {
  if (asset.duration_milliseconds && asset.duration_milliseconds > 0) {
    return asset.duration_milliseconds / 1000;
  }
  return asset.duration_seconds && asset.duration_seconds > 0 ? asset.duration_seconds : null;
}

function parseWordTimestamps(value: unknown): HeygenGeneratedSpeech["wordTimestamps"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.word !== "string"
      || typeof entry.start !== "number" || typeof entry.end !== "number") return [];
    return [{ word: entry.word, start: entry.start, end: entry.end }];
  });
}

export function parseHeygenSpeechCheckpoint(
  outputSnapshot: Record<string, unknown> | null | undefined,
): HeygenGeneratedSpeech | null {
  const raw = isRecord(outputSnapshot?.speech_checkpoint)
    ? outputSnapshot.speech_checkpoint
    : null;
  if (
    !raw
    || typeof raw.audio_url !== "string"
    || !raw.audio_url
    || typeof raw.duration_seconds !== "number"
    || raw.duration_seconds <= 0
  ) return null;
  return {
    audioUrl: raw.audio_url,
    durationSeconds: raw.duration_seconds,
    raw: { recovered_from_checkpoint: true },
    requestId: typeof raw.provider_request_id === "string" ? raw.provider_request_id : null,
    wordTimestamps: parseWordTimestamps(raw.word_timestamps),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
