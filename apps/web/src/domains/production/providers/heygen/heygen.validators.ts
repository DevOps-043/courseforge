import { HEYGEN_AVATAR_ENGINES, isHeygenAvatar6, type HeygenAvatarVideoEngine, type HeygenAvatarVideoResolution } from "./heygen.types";
import { z } from "zod";
import { sceneVisualPlanSchema } from "../../composition-editor/composition-narrative.types";

export function validateHeygenAvatarResolution(
  request: { engine: HeygenAvatarVideoEngine; resolution: HeygenAvatarVideoResolution },
  context: z.RefinementCtx,
) {
  if (isHeygenAvatar6(request.engine) && request.resolution !== "1080p") {
    context.addIssue({
      code: "custom",
      path: ["resolution"],
      message: "Selecciona 1080p para generar con Avatar 6 o Avatar 6 Turbo.",
    });
  }
}

export const heygenBackgroundSchema = z
  .object({
    asset_id: z.string().trim().min(1).optional(),
    url: z.string().url().optional(),
    value: z.string().trim().min(1).optional(),
  })
  .strict()
  .refine(
    (background) =>
      Boolean(background.asset_id || background.url || background.value),
    "El background debe incluir asset_id, url o value.",
  );

export const heygenApiErrorPayloadSchema = z
  .object({
    code: z.union([z.string(), z.number()]).optional(),
    error: z.unknown().optional(),
    message: z.string().optional(),
  })
  .passthrough();

export const heygenGenerateVideoRequestSchema = z
  .object({
    aspectRatio: z.enum(["16:9", "9:16"]).default("16:9"),
    autoPromote: z.boolean().default(false),
    avatarPresetId: z.string().uuid().optional(),
    background: heygenBackgroundSchema.optional(),
    caption: z.boolean().default(false),
    brandGlossaryId: z.string().trim().min(1).max(255).optional(),
    callbackUrl: z.string().url().optional(),
    componentId: z.string().uuid(),
    engine: z.enum(HEYGEN_AVATAR_ENGINES).default("avatar_iv"),
    outputFormat: z.enum(["mp4", "webm"]).default("mp4"),
    folderId: z.string().trim().min(1).max(255).optional(),
    locale: z.string().trim().min(2).max(35).optional(),
    motionPrompt: z.string().trim().min(1).max(1000).optional(),
    pitch: z.number().min(-50).max(50).default(0),
    referenceLookId: z.string().trim().min(1).max(255).optional(),
    removeBackground: z.boolean().default(false),
    resolution: z.enum(["720p", "1080p", "4k"]).default("1080p"),
    speed: z.number().min(0.5).max(1.5).default(1),
    volume: z.number().min(0).max(1).default(1),
    voicePresetId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine(validateHeygenAvatarResolution);

export const heygenGenerateVoiceoverRequestSchema = z
  .object({
    componentId: z.string().uuid().optional(),
    inputType: z.enum(["text", "ssml"]).default("text"),
    language: z.string().trim().min(2).max(16).optional(),
    locale: z.string().trim().min(2).max(35).optional(),
    script: z.string().trim().min(1).max(5_000).optional(),
    speed: z.number().min(0.5).max(2).default(1),
    title: z.string().trim().min(1).max(120).optional(),
    voicePresetId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((payload, context) => {
    if (!payload.componentId && !payload.script) {
      context.addIssue({
        code: "custom",
        message: "Debes indicar un componente o un texto para la voz en off.",
        path: ["script"],
      });
    }
  });

export const heygenAvatarClipStatusSchema = z.enum([
  "DRAFT",
  "WAITING_PROVIDER",
  "COMPLETED",
  "FAILED",
  "STALE",
]);

export const sceneRenderSchema = z.object({
  engine: z.enum(HEYGEN_AVATAR_ENGINES),
  resolution: z.enum(["720p", "1080p", "4k"]),
  aspectRatio: z.enum(["16:9", "9:16"]),
  outputFormat: z.enum(["mp4", "webm"]),
}).strict().superRefine(validateHeygenAvatarResolution);

export const heygenAvatarClipSchema = z
  .object({
    visual_plan: sceneVisualPlanSchema.optional(),
    asset_name: z.string().trim().min(1).max(120).optional(),
    avatar_preset_id: z.string().uuid().optional(),
    background: heygenBackgroundSchema.nullish().transform(value => value ?? undefined),
    duration: z.number().positive().optional(),
    error_message: z.string().trim().optional(),
    external_id: z.string().trim().optional(),
    file_name: z.string().trim().optional(),
    has_audio: z.boolean().optional(),
    id: z.string().trim().min(1),
    deleted: z.boolean().optional(),
    expected_media_mode: z.enum(["avatar", "voice_only", "none"]).optional(),
    generation_revision: z.number().int().min(0).optional(),
    job_id: z.string().uuid().optional(),
    order: z.number().int().min(1),
    origin: z.enum(["storyboard", "manual"]).optional(),
    provider: z.string().trim().optional(),
    public_url: z.string().url().optional(),
    script_text: z.string().trim().min(1),
    script_hash: z.string().trim().optional(),
    source_hash: z.string().trim().optional(),
    status: heygenAvatarClipStatusSchema,
    storage_path: z.string().trim().optional(),
    storyboard_take_number: z.number().int().min(1).optional(),
    visual_type: z.string().trim().optional(),
    voice_error_message: z.string().trim().optional(),
    voice_preset_id: z.string().uuid().optional(),
    voice_status: heygenAvatarClipStatusSchema.optional(),
    scene_render: sceneRenderSchema.nullish().transform(value => value ?? undefined),
    voice_speed: z.number().min(0.5).max(2).optional(),
  })
  .strict();

// Guardar un borrador no exige que ya esté listo para sintetizar voz.
export const heygenEditableAvatarClipSchema = heygenAvatarClipSchema.extend({
  // Conservar texto editorial al aplicar ajustes, incluso los saltos de línea finales.
  script_text: z.string().transform(text => text.trim() ? text : ""),
  asset_name: z.string().max(120).refine(name => !!name.trim()).optional(),
});

export const heygenScenesPatchRequestSchema = z
  .object({
    avatarGenerationMode: z.enum(["scene_clips", "single_video", "voiceover"]).optional(),
    clips: z.array(heygenEditableAvatarClipSchema),
    componentId: z.string().uuid(),
  })
  .strict();

export const heygenScenesResetRequestSchema = z
  .object({
    clipIds: z.array(z.string().trim().min(1)).min(1).max(50),
    componentId: z.string().uuid(),
  })
  .strict();

export const heygenGenerateClipsRequestSchema = z
  .object({
    aspectRatio: z.enum(["16:9", "9:16"]).default("16:9"),
    brandGlossaryId: z.string().trim().min(1).max(255).optional(),
    callbackUrl: z.string().url().optional(),
    caption: z.boolean().default(false),
    clipIds: z.array(z.string().trim().min(1)).min(1),
    clips: z.array(heygenEditableAvatarClipSchema),
    componentId: z.string().uuid(),
    engine: z.enum(HEYGEN_AVATAR_ENGINES).default("avatar_iv"),
    generationTarget: z.enum(["avatar", "voice_only"]),
    folderId: z.string().trim().min(1).max(255).optional(),
    locale: z.string().trim().min(2).max(35).optional(),
    motionPrompt: z.string().trim().min(1).max(1000).optional(),
    outputFormat: z.enum(["mp4", "webm"]).default("mp4"),
    pitch: z.number().min(-50).max(50).default(0),
    referenceLookId: z.string().trim().min(1).max(255).optional(),
    removeBackground: z.boolean().default(false),
    requestOrigin: z.enum(["admin_heygen_studio", "production_automation"]).optional(),
    resolution: z.enum(["720p", "1080p", "4k"]).default("1080p"),
    speed: z.number().min(0.5).max(1.5).default(1),
    volume: z.number().min(0).max(1).default(1),
  })
  .strict()
  .superRefine((request, context) => {
    if (request.generationTarget === "avatar") validateHeygenAvatarResolution(request, context);
    const selectedIds = new Set(request.clipIds);
    request.clips.forEach((clip, index) => {
      if (selectedIds.has(clip.id) && !clip.deleted && !clip.script_text) {
        context.addIssue({
          code: "custom",
          message: `Agrega un guion a la escena ${clip.order} antes de generar.`,
          path: ["clips", index, "script_text"],
        });
      }
    });
  });

export const heygenGenerateSceneVoiceRequestSchema = z
  .object({
    clipIds: z.array(z.string().trim().min(1)).min(1).max(12),
    componentId: z.string().uuid(),
  })
  .strict();

export const heygenCreateVideoProviderResponseSchema = z
  .object({
    data: z
      .object({
        output_format: z.string().nullable().optional(),
        status: z.string().nullable().optional(),
        video_id: z.string().min(1),
      })
      .passthrough(),
  })
  .passthrough();

export const heygenGenerateSpeechProviderResponseSchema = z
  .object({
    data: z.object({
      audio_url: z.string().url(),
      duration: z.number().positive(),
      request_id: z.string().nullable().optional(),
      word_timestamps: z.array(z.object({
        end: z.number().nonnegative(),
        start: z.number().nonnegative(),
        word: z.string(),
      })).nullable().optional(),
    }),
  })
  .passthrough();

export const heygenVideoDetailsProviderResponseSchema = z
  .object({
    data: z.unknown().optional(),
  })
  .passthrough();

export const heygenJobStatusResponseSchema = z.object({
  asset: z
    .object({
      id: z.string().uuid(),
      publicUrl: z.string().url(),
      storagePath: z.string().min(1),
    })
    .nullable(),
  voiceAsset: z
    .object({
      durationSeconds: z.number().positive().nullable(),
      id: z.string().uuid(),
      publicUrl: z.string().url(),
      providerRequestId: z.string().nullable(),
      storagePath: z.string().min(1),
      wordTimestamps: z.array(z.object({
        end: z.number().nonnegative(),
        start: z.number().nonnegative(),
        word: z.string(),
      })),
    })
    .nullable(),
  jobId: z.string().uuid(),
  providerJobId: z.string().nullable(),
  providerErrorCode: z.string().nullable().optional(),
  providerErrorMessage: z.string().nullable().optional(),
  providerStatus: z.string().nullable().optional(),
  scriptHash: z.string().nullable(),
  status: z.string(),
});

export const heygenAvatarLookSchema = z.object({
  avatarType: z.string().nullable().optional(),
  defaultVoiceId: z.string().nullable().optional(),
  groupId: z.string().nullable().optional(),
  id: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()),
  name: z.string().min(1),
  previewImageUrl: z.string().url().nullable().optional(),
  previewVideoUrl: z.string().url().nullable().optional(),
  status: z.string().nullable().optional(),
  supportedApiEngines: z.array(z.string()),
});

export const heygenVoiceSchema = z.object({
  gender: z.string().nullable().optional(),
  id: z.string().min(1),
  language: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()),
  name: z.string().min(1),
  previewAudioUrl: z.string().url().nullable().optional(),
  type: z.string().nullable().optional(),
});

export function getStringField(
  source: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

export function getStringArrayField(
  source: Record<string, unknown>,
  keys: string[],
): string[] {
  for (const key of keys) {
    const value = source[key];
    if (Array.isArray(value)) {
      return value.filter((entry): entry is string => typeof entry === "string");
    }
  }

  return [];
}

export function getObjectArrayField(
  source: unknown,
  keys: string[],
): Record<string, unknown>[] {
  const record = toRecord(source);
  if (!record) return [];

  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value.filter((entry): entry is Record<string, unknown> => Boolean(toRecord(entry)));
    }
  }

  return [];
}

export function toRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return null;
}
