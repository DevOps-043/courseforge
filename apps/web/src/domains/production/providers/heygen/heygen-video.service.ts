import {
  buildProductionIdempotencyKey,
  claimPendingProductionJob,
  createOrReuseProductionJob,
  failProductionJob,
  resolveProductionComponentContext,
} from "../../jobs/production-jobs.service";
import {
  PRODUCTION_JOB_STATUSES,
  PRODUCTION_JOB_TYPES,
  PRODUCTION_PROVIDERS,
  type ProductionJobStatus,
} from "../../types/production.types";
import { HeygenApiError, HeygenClient } from "./heygen.client";
import { checkFullVideoBalance } from "./heygen-billing";
import { HeygenRepository } from "./heygen.repository";
import { splitHeygenNarration } from "./heygen-long-speech.server";
import { buildHeygenScriptFromComponent } from "./heygen-script-builder";
import {
  assertHeygenTextInputWithinLimits,
} from "./heygen-request-constraints";
import {
  avatarSupportsEngine,
  HEYGEN_VIDEO_STATUSES,
  type HeygenAvatarVideoGenerationOptions,
  type HeygenAvatarVideoOutputFormat,
  type HeygenCreateVideoRequest,
  type HeygenProductionJobRow,
  type HeygenSupabaseClient,
  type HeygenVideoDetails,
  type HeygenVoiceoverGenerationOptions,
} from "./heygen.types";
import { HeygenTransparentVideoFormatError, HeygenVideoImportService } from "./heygen-video-import.service";
import { getHeygenTransparencyError } from "./heygen-transparency";
import {
  HeygenAudioImportService,
  type HeygenImportedVoiceAsset,
} from "./heygen-audio-import.service";

export class HeygenVideoServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "HeygenVideoServiceError";
    this.status = status;
  }
}

export class HeygenVideoSubmissionUnknownError extends Error {
  readonly jobId: string;

  constructor(jobId: string) {
    super(
      "HeyGen no confirmo el envio dentro del tiempo esperado. El trabajo se conserva y puede reintentarse sin duplicar el video.",
    );
    this.name = "HeygenVideoSubmissionUnknownError";
    this.jobId = jobId;
  }
}

export interface HeygenCreateAvatarVideoResult {
  jobId: string;
  providerJobId: string | null;
  script: {
    durationEstimateSeconds: number;
    hash: string;
    sectionCount: number;
    title: string;
  };
  status: ProductionJobStatus;
  voiceAsset: PublicVoiceAsset | null;
}

interface PublicVoiceAsset {
  durationSeconds: number | null;
  id: string;
  publicUrl: string;
  providerRequestId: string | null;
  storagePath: string;
  wordTimestamps: HeygenImportedVoiceAsset["wordTimestamps"];
}

export interface HeygenAvatarVideoJobStatusResult {
  asset: {
    id: string;
    publicUrl: string;
    storagePath: string;
  } | null;
  jobId: string;
  providerJobId: string | null;
  providerErrorCode?: string | null;
  providerErrorMessage?: string | null;
  providerStatus?: string | null;
  scriptHash: string | null;
  status: string;
  voiceAsset: PublicVoiceAsset | null;
}

export interface HeygenCreateVoiceoverResult {
  jobId: string;
  script: {
    durationEstimateSeconds: number;
    hash: string;
    sectionCount: number;
    title: string;
  };
  status: ProductionJobStatus;
  voiceAsset: PublicVoiceAsset;
}

export class HeygenVideoService {
  private readonly client: HeygenClient;
  private readonly audioImportService: HeygenAudioImportService;
  private readonly importService: HeygenVideoImportService;
  private readonly repository: HeygenRepository;

  constructor(
    private readonly supabase: HeygenSupabaseClient,
    client?: HeygenClient,
  ) {
    this.client = client || new HeygenClient();
    this.audioImportService = new HeygenAudioImportService(supabase);
    this.importService = new HeygenVideoImportService(supabase);
    this.repository = new HeygenRepository(supabase);
  }

  async createVoiceoverForComponent(params: {
    componentContent: unknown;
    componentType: string;
    createdBy: string;
    fallbackTitle?: string | null;
    options: HeygenVoiceoverGenerationOptions;
    organizationId: string;
  }): Promise<HeygenCreateVoiceoverResult> {
    const context = await resolveProductionComponentContext({
      componentId: params.options.componentId,
      supabase: this.supabase,
    });
    if (context.organizationId !== params.organizationId) {
      throw new HeygenVideoServiceError("El componente no pertenece a la empresa activa.", 403);
    }

    const script = buildHeygenScriptFromComponent({
      componentContent: params.componentContent,
      componentType: params.componentType,
      fallbackTitle: params.fallbackTitle,
    });
    assertHeygenTextInputWithinLimits({ label: "El guion de voz en off", text: script.scriptText });
    const voice = await this.repository.getVoicePresetForGeneration({
      organizationId: params.organizationId,
      presetId: params.options.voicePresetId,
    });
    if (!voice?.heygen_voice_id) {
      throw new HeygenVideoServiceError(
        params.options.voicePresetId
          ? "No se encontró la voz de HeyGen solicitada."
          : "No hay una voz default de HeyGen configurada para esta empresa.",
        404,
      );
    }

    const jobInput = {
      component_id: context.componentId,
      component_type: context.componentType,
      generation_target: "voice_only",
      job_type: PRODUCTION_JOB_TYPES.HEYGEN_VOICEOVER,
      provider_endpoint: "/v3/voices/speech",
      provider_operation: "text_to_speech",
      request_origin: "component_voiceover_generation",
      script_hash: script.scriptHash,
      input_type: params.options.inputType || "text",
      language: params.options.language || null,
      locale: params.options.locale || null,
      speed: params.options.speed,
      voice_preset_id: voice.id,
      voice_provider_id: voice.heygen_voice_id,
    };
    const job = await createOrReuseProductionJob(this.supabase, {
      context,
      createdBy: params.createdBy,
      idempotencyKey: buildProductionIdempotencyKey({
        componentId: context.componentId,
        input: jobInput,
        jobType: PRODUCTION_JOB_TYPES.HEYGEN_VOICEOVER,
        provider: PRODUCTION_PROVIDERS.HEYGEN,
      }),
      inputSnapshot: jobInput,
      jobType: PRODUCTION_JOB_TYPES.HEYGEN_VOICEOVER,
      provider: PRODUCTION_PROVIDERS.HEYGEN,
      providerModel: "starfish",
      retryFailed: true,
    });
    const persistedJob = await this.repository.getProductionJob({
      jobId: job.id,
      organizationId: params.organizationId,
    });
    if (!persistedJob) throw new HeygenVideoServiceError("No se pudo recuperar el job de voz en off.", 500);

    let voiceAsset = await this.audioImportService.findImportedVoice(job.id);
    let claimed = false;
    if (!voiceAsset) {
      if (job.status === PRODUCTION_JOB_STATUSES.PENDING) {
        claimed = await claimPendingProductionJob({ jobId: job.id, supabase: this.supabase });
        if (!claimed) {
          throw new HeygenVideoServiceError(
            "La misma voz en off ya se está generando. Consulta su estado antes de reintentar.",
            409,
          );
        }
      } else {
        throw new HeygenVideoServiceError(
          "La generación existente no tiene un audio recuperable. Usa el flujo de recuperación o restablece el job antes de generar otra voz.",
          409,
        );
      }
    }

    try {
      if (!voiceAsset) {
        voiceAsset = await this.audioImportService.resolveVoiceAsset({
          createdBy: params.createdBy,
          generateSpeech: () => this.client.generateSpeech({
            input_type: params.options.inputType || "text",
            language: params.options.language,
            locale: params.options.locale,
            speed: params.options.speed,
            text: script.scriptText,
            voice_id: voice.heygen_voice_id,
          }),
          job: persistedJob,
          scriptHash: script.scriptHash,
          voiceProviderId: voice.heygen_voice_id,
        });
      }
    } catch (error) {
      if (claimed) await failProductionJob({ error, jobId: job.id, supabase: this.supabase });
      throw error;
    }

    await this.repository.promoteVoiceAudioToMaterialAssets({
      componentId: context.componentId,
      durationSeconds: voiceAsset.durationSeconds,
      providerRequestId: voiceAsset.providerRequestId,
      publicUrl: voiceAsset.publicUrl,
      scriptHash: script.scriptHash,
      storagePath: voiceAsset.storagePath,
      wordTimestamps: voiceAsset.wordTimestamps,
    });
    await this.repository.markVideoJobSucceeded({
      durationSeconds: voiceAsset.durationSeconds,
      jobId: job.id,
      outputSnapshot: {
        asset_id: voiceAsset.id,
        asset_type: "VOICE_AUDIO",
        duration_seconds: voiceAsset.durationSeconds,
        provider_request_id: voiceAsset.providerRequestId,
        public_url: voiceAsset.publicUrl,
        storage_path: voiceAsset.storagePath,
      },
    });

    return {
      jobId: job.id,
      script: buildScriptSummary(script),
      status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
      voiceAsset: toPublicVoiceAsset(voiceAsset)!,
    };
  }

  async createAvatarVideoForComponent(params: {
    componentContent: unknown;
    componentType: string;
    createdBy: string;
    fallbackTitle?: string | null;
    options: HeygenAvatarVideoGenerationOptions;
    organizationId: string;
  }): Promise<HeygenCreateAvatarVideoResult> {
    const context = await resolveProductionComponentContext({
      componentId: params.options.componentId,
      supabase: this.supabase,
    });

    if (context.organizationId !== params.organizationId) {
      throw new HeygenVideoServiceError(
        "El componente no pertenece a la empresa activa.",
        403,
      );
    }

    const script = buildHeygenScriptFromComponent({
      componentContent: params.componentContent,
      componentType: params.componentType,
      fallbackTitle: params.fallbackTitle,
    });
    const avatar = await this.repository.getAvatarPresetForGeneration({
      organizationId: params.organizationId,
      presetId: params.options.avatarPresetId,
    });

    if (!avatar) {
      throw new HeygenVideoServiceError(
        params.options.avatarPresetId
          ? "No se encontro el avatar de HeyGen solicitado."
          : "No hay un avatar default de HeyGen configurado para esta empresa.",
        404,
      );
    }

    if (
      !avatarSupportsEngine(avatar.supported_api_engines, params.options.engine)
    ) {
      throw new HeygenVideoServiceError(
        "El avatar seleccionado no es compatible con el motor solicitado.",
        409,
      );
    }

    const transparencyError = getHeygenTransparencyError({
      outputFormat: params.options.outputFormat,
      background: params.options.background,
      metadata: avatar.metadata,
    });
    if (transparencyError) throw new HeygenVideoServiceError(transparencyError, 409);

    const voice = await this.repository.getVoicePresetForGeneration({
      organizationId: params.organizationId,
      presetId: params.options.voicePresetId,
    });
    const providerVoiceId = voice?.heygen_voice_id || avatar.default_voice_id;
    if (!providerVoiceId) {
      throw new HeygenVideoServiceError(
        "No hay una voz de HeyGen disponible para el avatar seleccionado.",
        409,
      );
    }

    const jobInput = buildAvatarVideoJobInputSnapshot({
      avatarPresetId: avatar.id,
      aspectRatio: params.options.aspectRatio,
      background: params.options.background || null,
      brandGlossaryId: params.options.brandGlossaryId || null,
      caption: params.options.caption,
      componentId: context.componentId,
      componentType: context.componentType,
      engine: params.options.engine,
      outputFormat: params.options.outputFormat,
      locale: params.options.locale || null,
      motionPrompt: params.options.motionPrompt || null,
      pitch: params.options.pitch || 0,
      removeBackground: Boolean(params.options.removeBackground),
      resolution: params.options.resolution,
      speed: params.options.speed || 1,
      scriptHash: script.scriptHash,
      voicePresetId: voice?.id || null,
      voiceProviderId: providerVoiceId,
      volume: params.options.volume ?? 1,
    });
    const job = await createOrReuseProductionJob(this.supabase, {
      context,
      createdBy: params.createdBy,
      idempotencyKey: buildProductionIdempotencyKey({
        componentId: context.componentId,
        input: jobInput,
        jobType: PRODUCTION_JOB_TYPES.HEYGEN_AVATAR_VIDEO,
        provider: PRODUCTION_PROVIDERS.HEYGEN,
      }),
      inputSnapshot: jobInput,
      jobType: PRODUCTION_JOB_TYPES.HEYGEN_AVATAR_VIDEO,
      provider: PRODUCTION_PROVIDERS.HEYGEN,
      providerModel: params.options.engine,
      retryFailed: true,
    });

    if (job.status !== PRODUCTION_JOB_STATUSES.PENDING) {
      const existingVoice = await this.audioImportService.findImportedVoice(job.id);
      return {
        jobId: job.id,
        providerJobId:
          job.provider_job_id || readProviderJobId(job.output_snapshot),
        script: buildScriptSummary(script),
        status: job.status,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    const persistedJob = await this.repository.getProductionJob({
      jobId: job.id,
      organizationId: params.organizationId,
    });
    if (!persistedJob) {
      throw new HeygenVideoServiceError("No se pudo recuperar el job de HeyGen.", 500);
    }
    if (job.status === PRODUCTION_JOB_STATUSES.PENDING) {
      const claimed = await claimPendingProductionJob({ jobId: job.id, supabase: this.supabase });
      if (!claimed) {
        return {
          jobId: job.id,
          providerJobId: null,
          script: buildScriptSummary(script),
          status: PRODUCTION_JOB_STATUSES.RUNNING,
          voiceAsset: null,
        };
      }
    }

    const checkBalance = async (voice: HeygenImportedVoiceAsset | null) => {
      const account = await this.client.getCurrentUser().catch(() => null);
      const message = account ? checkFullVideoBalance({
        account, avatarType: avatar.avatar_type, engine: params.options.engine,
        script: script.scriptText, speed: params.options.speed || 1, voice,
      }) : "No se pudo consultar el saldo API de HeyGen. Revisa la conexión y los permisos de la integración.";
      if (!message) return null;
      await this.repository.markVideoJobFailed({
        jobId: job.id, errorPayload: { stage: "balance_check", message },
      });
      return {
        jobId: job.id, providerJobId: null, script: buildScriptSummary(script),
        status: PRODUCTION_JOB_STATUSES.FAILED, voiceAsset: toPublicVoiceAsset(voice),
      };
    };
    let voiceAsset = await this.audioImportService.findImportedVoice(job.id);
    if (!voiceAsset) {
      const blocked = await checkBalance(null);
      if (blocked) return blocked;
      try {
        voiceAsset = await this.generateAndImportVoice({
          createdBy: params.createdBy,
          job: persistedJob,
          scriptHash: script.scriptHash,
          scriptText: script.scriptText,
          speechOptions: params.options,
          voiceProviderId: providerVoiceId,
        });
      } catch (error) {
        await this.repository.markVideoJobFailed({
          errorPayload: {
            error_message: error instanceof Error ? error.message : String(error),
            stage: "voice_generation",
          },
          jobId: job.id,
        });
        // Netlify reintenta el worker si se propaga la excepción. Una voz sin respuesta
        // puede haber consumido saldo aunque el proveedor no haya devuelto el audio.
        if (error instanceof HeygenApiError && error.status === 408) {
          return {
            jobId: job.id,
            providerJobId: null,
            script: buildScriptSummary(script),
            status: PRODUCTION_JOB_STATUSES.FAILED,
            voiceAsset: null,
          };
        }
        throw error;
      }
    }

    // La duración real y el saldo pueden cambiar durante la síntesis.
    const blocked = await checkBalance(voiceAsset);
    if (blocked) return blocked;
    const requestPayload = buildHeygenCreateVideoPayload({
      avatarId: avatar.heygen_avatar_look_id,
      audioUrl: voiceAsset.publicUrl,
      options: params.options,
      title: script.title,
    });
    let createdVideo;
    try {
      createdVideo = await this.client.createAvatarVideo(
        requestPayload,
        job.id,
      );
    } catch (error) {
      if (error instanceof HeygenApiError && error.status === 408) {
        await this.repository.markVideoJobSubmissionUnknown({
          errorPayload: {
            error_message: error.message,
            resolution: requestPayload.resolution,
            stage: "video_submission",
            submission_state: "unknown",
          },
          jobId: job.id,
        });
        throw new HeygenVideoSubmissionUnknownError(job.id);
      }
      await this.repository.markVideoJobFailed({
        errorPayload: buildCreateFailurePayload(error, requestPayload),
        jobId: job.id,
      });
      throw error;
    }

    await this.repository.markVideoJobWaitingProvider({
      jobId: job.id,
      outputFormat: createdVideo.outputFormat || params.options.outputFormat,
      providerJobId: createdVideo.videoId,
      providerStatus: createdVideo.providerStatus || null,
      requestSnapshot: {
        aspect_ratio: requestPayload.aspect_ratio,
        avatar_preset_id: avatar.id,
        caption_enabled: params.options.caption,
        engine: params.options.engine,
        output_format: requestPayload.output_format,
        resolution: requestPayload.resolution,
        script_hash: script.scriptHash,
        title: requestPayload.title,
        voice_preset_id: voice?.id || null,
        voice_audio_asset_id: voiceAsset.id,
        voice_audio_duration_seconds: voiceAsset.durationSeconds,
      },
    });

    return {
      jobId: job.id,
      providerJobId: createdVideo.videoId,
      script: buildScriptSummary(script),
      status: PRODUCTION_JOB_STATUSES.WAITING_PROVIDER,
      voiceAsset: toPublicVoiceAsset(voiceAsset),
    };
  }

  private async generateAndImportVoice(params: {
    createdBy?: string | null;
    job: HeygenProductionJobRow;
    scriptHash: string;
    scriptText: string;
    speechOptions: Pick<HeygenAvatarVideoGenerationOptions, "locale" | "speed">;
    voiceProviderId: string;
  }) {
    const texts = splitHeygenNarration(params.scriptText, params.job.output_snapshot?.speech_checkpoint);
    const generateSpeech = (text: string) => this.client.generateSpeech({
      input_type: "text",
      locale: params.speechOptions.locale,
      speed: params.speechOptions.speed || 1,
      text,
      voice_id: params.voiceProviderId,
    });
    if (texts.length > 1) {
      return this.audioImportService.resolveLongVoice({ ...params, texts, generateSpeech });
    }
    return this.audioImportService.resolveVoiceAsset({
      ...params, generateSpeech: () => generateSpeech(params.scriptText),
    });
  }

  async getAvatarVideoJobStatus(params: {
    autoPromote?: boolean;
    createdBy?: string | null;
    jobId: string;
    organizationId: string;
  }): Promise<HeygenAvatarVideoJobStatusResult> {
    const job = await this.repository.getProductionJob({
      jobId: params.jobId,
      organizationId: params.organizationId,
    });

    if (!job) {
      throw new HeygenVideoServiceError("Job de HeyGen no encontrado.", 404);
    }

    const existingAsset = await this.repository.findAvatarVideoAssetByJob(job.id);
    const existingVoice = await this.audioImportService.findImportedVoice(job.id);
    if (job.status === PRODUCTION_JOB_STATUSES.SUCCEEDED) {
      if (existingAsset?.public_url && existingAsset.storage_path) {
        await this.promoteSeparatedTracksIfRequested({
          autoPromote: Boolean(params.autoPromote),
          avatar: {
            durationSeconds: preciseAssetDuration(existingAsset) || job.duration_seconds,
            providerJobId: job.provider_job_id || "",
            publicUrl: existingAsset.public_url,
            storagePath: existingAsset.storage_path,
          },
          job,
          voice: existingVoice,
        });
      }
      return {
        asset: existingAsset
          ? {
              id: existingAsset.id,
              publicUrl: existingAsset.public_url || "",
              storagePath: existingAsset.storage_path || "",
            }
          : null,
        jobId: job.id,
        providerJobId: job.provider_job_id || null,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: job.status,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    if (job.status === PRODUCTION_JOB_STATUSES.FAILED) {
      const persistedFailure = readProviderFailure(job.provider_error);
      return {
        asset: null,
        jobId: job.id,
        providerJobId: job.provider_job_id || null,
        providerErrorCode: persistedFailure.code,
        providerErrorMessage: persistedFailure.message,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: job.status,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    if (!job.provider_job_id) {
      return {
        asset: null,
        jobId: job.id,
        providerJobId: null,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: job.status,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    const video = await this.client.getVideo(job.provider_job_id);
    const providerStatus = video.status.toLowerCase();

    if (providerStatus === HEYGEN_VIDEO_STATUSES.FAILED) {
      await this.repository.markVideoJobFailed({
        errorPayload: buildProviderFailurePayload(video),
        jobId: job.id,
      });

      return {
        asset: null,
        jobId: job.id,
        providerJobId: job.provider_job_id,
        providerErrorCode: video.failureCode || null,
        providerErrorMessage:
          video.failureMessage || "HeyGen reporto la generacion como fallida.",
        providerStatus: video.status,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: PRODUCTION_JOB_STATUSES.FAILED,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    if (providerStatus !== HEYGEN_VIDEO_STATUSES.COMPLETED) {
      return {
        asset: null,
        jobId: job.id,
        providerJobId: job.provider_job_id,
        providerStatus: video.status,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: PRODUCTION_JOB_STATUSES.WAITING_PROVIDER,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    const usesSeparatedTracks = job.input_snapshot?.separate_tracks === true;
    let imported;
    try {
      imported = await this.importService.importCompletedVideo({
        autoPromote: Boolean(params.autoPromote) && !usesSeparatedTracks,
        createdBy: params.createdBy || null,
        job,
        video,
      });
    } catch (error) {
      if (!(error instanceof HeygenTransparentVideoFormatError)) throw error;
      return {
        asset: null,
        jobId: job.id,
        providerJobId: job.provider_job_id,
        providerErrorMessage: error.message,
        providerStatus: video.status,
        scriptHash: readNullableString(job.input_snapshot?.script_hash),
        status: PRODUCTION_JOB_STATUSES.FAILED,
        voiceAsset: toPublicVoiceAsset(existingVoice),
      };
    }

    await this.promoteSeparatedTracksIfRequested({
      autoPromote: Boolean(params.autoPromote),
      avatar: {
        durationSeconds: video.durationSeconds,
        providerJobId: video.videoId,
        publicUrl: imported.asset.publicUrl,
        storagePath: imported.asset.storagePath,
      },
      job,
      voice: existingVoice,
    });

    await this.repository.markVideoJobSucceeded({
      durationSeconds: video.durationSeconds || null,
      jobId: job.id,
      outputSnapshot: buildCompletedOutputSnapshot(video, imported.asset, existingVoice),
    });

    return {
      asset: imported.asset,
      jobId: job.id,
      providerJobId: job.provider_job_id,
      providerStatus: video.status,
      scriptHash: readNullableString(job.input_snapshot?.script_hash),
      status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
      voiceAsset: toPublicVoiceAsset(existingVoice),
    };
  }

  private async promoteSeparatedTracksIfRequested(params: {
    autoPromote: boolean;
    avatar: {
      durationSeconds?: number | null;
      providerJobId: string;
      publicUrl: string;
      storagePath: string;
    };
    job: HeygenProductionJobRow;
    voice: HeygenImportedVoiceAsset | null;
  }) {
    if (!params.autoPromote || params.job.input_snapshot?.separate_tracks !== true) return;
    if (!params.job.material_component_id || !params.voice) {
      const error = new HeygenVideoServiceError(
        "El video termino, pero no existe su pista de voz sincronizada.",
        409,
      );
      await this.repository.markVideoJobFailed({
        errorPayload: { error_message: error.message, stage: "track_promotion" },
        jobId: params.job.id,
      });
      throw error;
    }
    try {
      assertTrackDurationsAligned({
        avatarDurationSeconds: params.avatar.durationSeconds,
        voiceDurationSeconds: params.voice.durationSeconds,
      });
    } catch (error) {
      await this.repository.markVideoJobFailed({
        errorPayload: {
          error_message: error instanceof Error ? error.message : String(error),
          stage: "track_duration_validation",
        },
        jobId: params.job.id,
      });
      throw error;
    }
    await this.repository.promoteSeparatedAvatarTracks({
      avatar: params.avatar,
      componentId: params.job.material_component_id,
      scriptHash: readString(params.job.input_snapshot?.script_hash),
      voice: {
        durationSeconds: params.voice.durationSeconds,
        providerRequestId: params.voice.providerRequestId,
        publicUrl: params.voice.publicUrl,
        storagePath: params.voice.storagePath,
        wordTimestamps: params.voice.wordTimestamps,
      },
    });
  }
}

function buildHeygenCreateVideoPayload(params: {
  audioUrl: string;
  avatarId: string;
  options: HeygenAvatarVideoGenerationOptions;
  title: string;
}): HeygenCreateVideoRequest {
  return {
    aspect_ratio: params.options.aspectRatio,
    audio_url: params.audioUrl,
    avatar_id: params.avatarId,
    background: params.options.background,
    callback_id: params.options.componentId,
    callback_url: params.options.callbackUrl,
    caption: params.options.caption
      ? { file_format: "srt", style: "default" }
      : undefined,
    brand_glossary_id: params.options.brandGlossaryId,
    engine: {
      type: params.options.engine,
      reference_look_id: params.options.referenceLookId,
    },
    folder_id: params.options.folderId,
    motion_prompt: params.options.motionPrompt,
    output_format: params.options.outputFormat,
    remove_background: params.options.outputFormat === "webm" || params.options.removeBackground,
    resolution: params.options.resolution,
    title: params.title,
    type: "avatar",
    voice_settings: {
      locale: params.options.locale,
      pitch: params.options.pitch,
      speed: params.options.speed,
      volume: params.options.volume,
    },
  };
}

function buildAvatarVideoJobInputSnapshot(params: {
  aspectRatio: string;
  avatarPresetId: string;
  background: unknown;
  brandGlossaryId: string | null;
  caption: boolean;
  componentId: string;
  componentType: string;
  engine: string;
  outputFormat: HeygenAvatarVideoOutputFormat;
  locale: string | null;
  motionPrompt: string | null;
  pitch: number;
  removeBackground: boolean;
  resolution: string;
  speed: number;
  scriptHash: string;
  voicePresetId: string | null;
  voiceProviderId: string;
  volume: number;
}) {
  return {
    aspect_ratio: params.aspectRatio,
    avatar_preset_id: params.avatarPresetId,
    background: params.background,
    brand_glossary_id: params.brandGlossaryId,
    caption: params.caption,
    component_id: params.componentId,
    component_type: params.componentType,
    engine: params.engine,
    generation_target: "avatar",
    job_type: PRODUCTION_JOB_TYPES.HEYGEN_AVATAR_VIDEO,
    output_format: params.outputFormat,
    provider_endpoint: "/v3/videos",
    provider_operation: "avatar_video",
    request_origin: "component_avatar_generation",
    locale: params.locale,
    motion_prompt: params.motionPrompt,
    pitch: params.pitch,
    remove_background: params.removeBackground,
    resolution: params.resolution,
    speed: params.speed,
    script_hash: params.scriptHash,
    separate_tracks: true,
    voice_preset_id: params.voicePresetId,
    voice_provider_id: params.voiceProviderId,
    volume: params.volume,
  };
}

function buildScriptSummary(script: {
  durationEstimateSeconds: number;
  scriptHash: string;
  sectionCount: number;
  title: string;
}) {
  return {
    durationEstimateSeconds: script.durationEstimateSeconds,
    hash: script.scriptHash,
    sectionCount: script.sectionCount,
    title: script.title,
  };
}

function buildProviderFailurePayload(video: HeygenVideoDetails) {
  return {
    code: video.failureCode || null,
    message:
      video.failureMessage || "HeyGen reporto la generacion como fallida.",
    provider_status: video.status,
    provider_video_id: video.videoId,
  };
}

function buildCompletedOutputSnapshot(
  video: HeygenVideoDetails,
  asset: { id: string; publicUrl: string; storagePath: string },
  voiceAsset: HeygenImportedVoiceAsset | null,
) {
  return {
    asset_id: asset.id,
    asset_type: "AVATAR_VIDEO",
    duration_seconds: video.durationSeconds || null,
    output_format: video.outputFormat || null,
    provider_status: video.status,
    provider_video_id: video.videoId,
    public_url: asset.publicUrl,
    storage_path: asset.storagePath,
    thumbnail_url: video.thumbnailUrl || null,
    voice_audio: voiceAsset ? {
      asset_id: voiceAsset.id,
      duration_seconds: voiceAsset.durationSeconds,
      provider_request_id: voiceAsset.providerRequestId,
      public_url: voiceAsset.publicUrl,
      storage_path: voiceAsset.storagePath,
    } : null,
  };
}

function buildCreateFailurePayload(
  error: unknown,
  requestPayload: HeygenCreateVideoRequest,
) {
  return {
    error_message: error instanceof Error ? error.message : String(error),
    request: {
      aspect_ratio: requestPayload.aspect_ratio,
      caption_enabled: Boolean(requestPayload.caption),
      engine: requestPayload.engine?.type || null,
      output_format: requestPayload.output_format,
      resolution: requestPayload.resolution,
      audio_input: Boolean(requestPayload.audio_url),
      title: requestPayload.title,
    },
  };
}

function readProviderJobId(
  outputSnapshot: Record<string, unknown> | null | undefined,
) {
  const providerJobId = outputSnapshot?.provider_job_id;
  return typeof providerJobId === "string" ? providerJobId : null;
}

function toPublicVoiceAsset(asset: HeygenImportedVoiceAsset | null): PublicVoiceAsset | null {
  if (!asset) return null;
  return {
    durationSeconds: asset.durationSeconds,
    id: asset.id,
    publicUrl: asset.publicUrl,
    providerRequestId: asset.providerRequestId,
    storagePath: asset.storagePath,
    wordTimestamps: asset.wordTimestamps,
  };
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readNullableString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readProviderFailure(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { code: null, message: null };
  }
  const failure = value as Record<string, unknown>;
  return {
    code: readNullableString(failure.code),
    message:
      readNullableString(failure.message) ||
      readNullableString(failure.error_message),
  };
}

function preciseAssetDuration(asset: {
  duration_milliseconds?: number | null;
  duration_seconds?: number | null;
}) {
  return asset.duration_milliseconds && asset.duration_milliseconds > 0
    ? asset.duration_milliseconds / 1000
    : asset.duration_seconds || null;
}

export function assertTrackDurationsAligned(params: {
  avatarDurationSeconds?: number | null;
  voiceDurationSeconds?: number | null;
}) {
  if (!params.avatarDurationSeconds || !params.voiceDurationSeconds) return;
  const difference = Math.abs(params.avatarDurationSeconds - params.voiceDurationSeconds);
  const tolerance = Math.max(1, params.voiceDurationSeconds * 0.03);
  if (difference > tolerance) {
    throw new HeygenVideoServiceError(
      `Las pistas de voz y avatar difieren ${difference.toFixed(2)} segundos; no se promovieron al ensamble.`,
      422,
    );
  }
}
