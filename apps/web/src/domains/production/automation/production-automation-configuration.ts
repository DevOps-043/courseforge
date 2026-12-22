import { z } from "zod";
import { HEYGEN_AVATAR_ENGINES } from "../providers/heygen/heygen.types";
import { validateHeygenAvatarResolution } from "../providers/heygen/heygen.validators";
import type { ProductionRunConfiguration, ProductionRunItemConfiguration } from "./production-automation.types";

export function nativeCaptionsEnabledForItem(run: ProductionRunConfiguration | null, item: ProductionRunItemConfiguration | null) {
  return run?.approval_state === "APPROVED" && (item?.nativeCaptions ?? run.defaults?.nativeCaptions) === true;
}

export const productionAutomationRefreshSchema = z.object({
  overwriteCaptions: z.object({
    itemId: z.string().uuid(),
    clipId: z.string().min(1).max(120),
    documentHash: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict().optional(),
}).strict();

const avatarSchema = z.object({
  aspectRatio: z.enum(["16:9", "9:16"]),
  avatarPresetId: z.string().uuid(),
  caption: z.boolean(),
  engine: z.enum(HEYGEN_AVATAR_ENGINES),
  generationMode: z.enum(["scene_clips", "single_video"]),
  outputFormat: z.enum(["mp4", "webm"]),
  resolution: z.enum(["720p", "1080p", "4k"]),
  voicePresetId: z.string().uuid(),
}).strict().superRefine(validateHeygenAvatarResolution);

const slidesSchema = z.object({
  appearance: z.enum(["light", "dark"]).default("light"),
  generateVisuals: z.boolean(),
  locale: z.enum(["es", "en"]),
  slideTemplateRunId: z.string().uuid().optional(),
  template: z.enum(["concept-lesson", "course-module", "data-explainer", "demo-guide"]),
}).strict();

const itemConfigurationSchema = z.object({
  avatar: avatarSchema.optional(),
  nativeCaptions: z.boolean().optional(),
  slides: slidesSchema.optional(),
}).strict();

export const productionAutomationConfigurationSchema = z.object({
  approve: z.boolean().default(false),
  defaults: itemConfigurationSchema.optional(),
  items: z.array(z.object({
    componentId: z.string().uuid(),
    inherit: z.literal(true).optional(),
  }).merge(itemConfigurationSchema).strict().refine(item => !item.inherit ||
    (item.avatar === undefined && item.slides === undefined && item.nativeCaptions === undefined))).default([])
    .refine(items => new Set(items.map(item => item.componentId)).size === items.length),
}).strict();

export function mergeItemProfile(existing: Record<string, unknown>, patch: z.infer<typeof productionAutomationConfigurationSchema>["items"][number]) {
  const next = { ...existing };
  for (const field of ["avatar", "slides", "nativeCaptions"] as const) {
    if (patch.inherit) delete next[field];
    else if (patch[field] !== undefined) next[field] = patch[field];
  }
  return next;
}
