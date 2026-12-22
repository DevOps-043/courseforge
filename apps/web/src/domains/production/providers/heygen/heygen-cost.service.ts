import { buildSceneGenerateAllPlan } from "./heygen-scene-generation-policy";
import type { HeygenAvatarVideoEngine } from "./heygen.types";

// Tarifas API self-serve por minuto o su equivalente en segundos.
const AVATAR_API_RATES = {
  avatarIvPhoto: { usd: 2.31, credits: 46 },
  avatarIvTwinOrStudio: { usd: 4.83, credits: 97 },
  avatar_v: { usd: 7.20, credits: 144 },
  "heygen-avatar-6": { usd: 6, credits: 120 },
  "heygen-avatar-6-turbo": { usd: 3, credits: 60 },
} as const;
export const HEYGEN_STARFISH_API_RATE = { usd: 0.12, credits: 2 } as const;

export function getHeygenAvatarApiRate(engine: HeygenAvatarVideoEngine, avatarType?: string | null) {
  if (engine === "avatar_iv") {
    return avatarType?.toLowerCase().includes("photo")
      ? AVATAR_API_RATES.avatarIvPhoto
      : AVATAR_API_RATES.avatarIvTwinOrStudio;
  }
  return AVATAR_API_RATES[engine];
}

export const HEYGEN_PUBLIC_RATES_USD = {
  aiClippingPerClip: 0.15,
  avatarIvDigitalTwinPerSecond: AVATAR_API_RATES.avatarIvTwinOrStudio.usd / 60,
  avatarIvPhotoPerSecond: AVATAR_API_RATES.avatarIvPhoto.usd / 60,
  avatarVPerSecond: AVATAR_API_RATES.avatar_v.usd / 60,
  fillerRemovalPerSecond: 0.01,
  hyperframes1080p30PerMinute: 0.1,
  lipsyncPrecisionPerSecond: 0.0667,
  lipsyncSpeedPerSecond: 0.0333,
  translationPrecisionPerSecond: 0.0667,
  translationSpeedPerSecond: 0.0333,
  ttsPerSecond: HEYGEN_STARFISH_API_RATE.usd / 60,
  videoAgentPerSecond: 0.0333,
} as const;

const NARRATION_WORDS_PER_MINUTE = 145;

export interface HeygenGenerationQuote {
  avatarUsd: number;
  durationSeconds: number;
  includesSpeech: boolean;
  speechUsd: number;
  totalUsd: number;
}

export interface HeygenSceneGenerationQuote {
  avatar: HeygenGenerationQuote;
  emptyScriptClipIds: string[];
  ignoredClipIds: string[];
  plan: {
    avatarClipIds: string[];
    voiceOnlyClipIds: string[];
  };
  total: HeygenGenerationQuote;
  voiceOnly: HeygenGenerationQuote;
}

type HeygenQuotableScene = {
  scene_render?: { engine: HeygenAvatarVideoEngine };
  voice_speed?: number;
  avatar_preset_id?: string;
  deleted?: boolean;
  expected_media_mode?: "avatar" | "voice_only" | "none";
  id: string;
  script_text: string;
};

/**
 * Produces the quote from the exact split that Generate all submits. This
 * prevents a voice-only scene from being shown or budgeted as an avatar.
 */
export function estimateHeygenSceneGenerationQuote(params: {
  avatarType?: string | null;
  avatarTypesByPreset?: ReadonlyMap<string, string | null | undefined>;
  clips: HeygenQuotableScene[];
  engine: HeygenAvatarVideoEngine;
  selectedClipIds: readonly string[];
  speed?: number;
}): HeygenSceneGenerationQuote {
  const plan = buildSceneGenerateAllPlan(params.clips, params.selectedClipIds);
  const clipsById = new Map(params.clips.map((clip) => [clip.id, clip]));
  const avatarClips = plan.avatarClipIds.map((id) => clipsById.get(id)).filter(isDefined);
  const voiceOnlyClips = plan.voiceOnlyClipIds.map((id) => clipsById.get(id)).filter(isDefined);
  const billableIds = new Set([...plan.avatarClipIds, ...plan.voiceOnlyClipIds]);
  const emptyScriptClipIds = [...avatarClips, ...voiceOnlyClips]
    .filter((clip) => !clip.script_text.trim())
    .map((clip) => clip.id);
  const ignoredClipIds = params.selectedClipIds.filter((id) => !billableIds.has(id));
  const avatar = combineQuotes(...avatarClips.map((clip) => estimateHeygenGenerationQuote({
    avatarType: clip.avatar_preset_id
      ? params.avatarTypesByPreset?.get(clip.avatar_preset_id) ?? params.avatarType
      : params.avatarType,
    engine: clip.scene_render?.engine ?? params.engine,
    includeSpeech: true,
    scripts: [clip.script_text],
    speed: clip.voice_speed ?? params.speed,
  })));
  const voiceOnly = combineQuotes(...voiceOnlyClips.map(clip => estimateHeygenGenerationQuote({
    includeSpeech: true,
    scripts: [clip.script_text],
    speed: clip.voice_speed ?? params.speed,
  })));

  return {
    avatar,
    emptyScriptClipIds,
    ignoredClipIds,
    plan,
    total: combineQuotes(avatar, voiceOnly),
    voiceOnly,
  };
}

/**
 * Client-safe, indicative API quote. It deliberately models only the requests
 * SofLIA - Engine sends to HeyGen (speech and/or avatar video), never an avatar
 * for an audio-only request. Provider billing remains authoritative.
 */
export function estimateHeygenGenerationQuote(params: {
  avatarType?: string | null;
  durationSeconds?: number | null;
  engine?: HeygenAvatarVideoEngine;
  includeSpeech: boolean;
  scripts: string[];
  speed?: number;
}): HeygenGenerationQuote {
  const durationSeconds = params.durationSeconds ?? Math.ceil(params.scripts.reduce(
    (total, script) => total + estimateHeygenSpokenSeconds(script, params.speed), 0,
  ));
  const avatarUsd = params.engine
    ? durationSeconds * getHeygenAvatarApiRate(params.engine, params.avatarType).usd / 60
    : 0;
  const speechUsd = params.includeSpeech
    ? durationSeconds * HEYGEN_PUBLIC_RATES_USD.ttsPerSecond
    : 0;

  return {
    avatarUsd: roundMoney(avatarUsd),
    durationSeconds,
    includesSpeech: params.includeSpeech,
    speechUsd: roundMoney(speechUsd),
    totalUsd: roundMoney(avatarUsd + speechUsd),
  };
}

export function estimateHeygenSpokenSeconds(script: string, speed = 1) {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : Math.max(1, words * 60 / NARRATION_WORDS_PER_MINUTE / Math.max(0.5, speed));
}

export function estimateHeygenCost(params: {
  durationSeconds?: number | null;
  itemCount?: number;
  mode?: "precision" | "speed";
  operation:
    | "AI_CLIPPING"
    | "FILLER_REMOVAL"
    | "LIPSYNC"
    | "VIDEO_AGENT"
    | "VIDEO_TRANSLATION"
    | "VOICEOVER";
}) {
  const duration = Math.max(0, params.durationSeconds || 0);
  const items = Math.max(1, params.itemCount || 1);
  switch (params.operation) {
    case "AI_CLIPPING":
      return roundMoney(items * HEYGEN_PUBLIC_RATES_USD.aiClippingPerClip);
    case "FILLER_REMOVAL":
      return roundMoney(Math.max(60, duration) * HEYGEN_PUBLIC_RATES_USD.fillerRemovalPerSecond);
    case "LIPSYNC":
      return roundMoney(duration * (params.mode === "precision"
        ? HEYGEN_PUBLIC_RATES_USD.lipsyncPrecisionPerSecond
        : HEYGEN_PUBLIC_RATES_USD.lipsyncSpeedPerSecond));
    case "VIDEO_AGENT":
      return roundMoney(duration * HEYGEN_PUBLIC_RATES_USD.videoAgentPerSecond);
    case "VIDEO_TRANSLATION":
      return roundMoney(duration * items * (params.mode === "precision"
        ? HEYGEN_PUBLIC_RATES_USD.translationPrecisionPerSecond
        : HEYGEN_PUBLIC_RATES_USD.translationSpeedPerSecond));
    case "VOICEOVER":
      return roundMoney(duration * HEYGEN_PUBLIC_RATES_USD.ttsPerSecond);
  }
}

export function buildHybridCourseEstimate(params: {
  avatarSeconds?: number;
  durationSeconds: number;
  voiceoverSeconds?: number;
}) {
  const voiceoverSeconds = params.voiceoverSeconds ?? params.durationSeconds;
  return {
    avatarUsd: roundMoney(Math.max(0, params.avatarSeconds || 0) * HEYGEN_PUBLIC_RATES_USD.avatarIvPhotoPerSecond),
    hyperframesUsd: roundMoney((Math.max(0, params.durationSeconds) / 60) * HEYGEN_PUBLIC_RATES_USD.hyperframes1080p30PerMinute),
    totalUsd: roundMoney(
      Math.max(0, params.avatarSeconds || 0) * HEYGEN_PUBLIC_RATES_USD.avatarIvPhotoPerSecond
      + (Math.max(0, params.durationSeconds) / 60) * HEYGEN_PUBLIC_RATES_USD.hyperframes1080p30PerMinute
      + Math.max(0, voiceoverSeconds) * HEYGEN_PUBLIC_RATES_USD.ttsPerSecond,
    ),
    voiceoverUsd: roundMoney(Math.max(0, voiceoverSeconds) * HEYGEN_PUBLIC_RATES_USD.ttsPerSecond),
  };
}

function roundMoney(value: number) {
  return Math.round(value * 10_000) / 10_000;
}

function combineQuotes(...quotes: HeygenGenerationQuote[]): HeygenGenerationQuote {
  return {
    avatarUsd: roundMoney(quotes.reduce((total, quote) => total + quote.avatarUsd, 0)),
    durationSeconds: quotes.reduce((total, quote) => total + quote.durationSeconds, 0),
    includesSpeech: quotes.some((quote) => quote.includesSpeech),
    speechUsd: roundMoney(quotes.reduce((total, quote) => total + quote.speechUsd, 0)),
    totalUsd: roundMoney(quotes.reduce((total, quote) => total + quote.totalUsd, 0)),
  };
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}
