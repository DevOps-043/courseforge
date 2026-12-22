import { createHash } from "node:crypto";
import type { AvatarClip, VoiceClip } from "@/domains/materials/types/materials.types";
import type { HeygenAccountSummary, HeygenAvatarVideoEngine } from "./heygen.types";

import { estimateHeygenSpokenSeconds, getHeygenAvatarApiRate, HEYGEN_STARFISH_API_RATE } from "./heygen-cost.service";
import { getReusableSceneVoiceAsset } from "./heygen-scene-assets";

const ESTIMATE_SAFETY_FACTOR = 1.1;

export interface HeygenAvatarGenerationBudget {
  available: number | null;
  estimatedCost: number;
  estimatedDurationSeconds: number;
  unit: "credits" | "usd";
}

/** Builds a conservative preflight from the official /v3/users/me billing shapes. */
export function estimateHeygenAvatarGenerationBudget(params: {
  account: HeygenAccountSummary;
  avatarTypesByPreset?: ReadonlyMap<string | undefined, string | null | undefined>;
  clips: AvatarClip[];
  engine: HeygenAvatarVideoEngine;
  speed: number;
  voiceClips?: VoiceClip[];
}): HeygenAvatarGenerationBudget {
  const balance = readHeygenAvailableBalance(params.account);
  const voiceByClipId = new Map((params.voiceClips || []).map((clip) => [clip.clip_id, clip]));
  let estimatedDurationSeconds = 0;
  let estimatedCost = 0;
  for (const clip of params.clips) {
    const scriptHash = createHash("sha256").update(clip.script_text).digest("hex");
    const voice = getReusableSceneVoiceAsset(voiceByClipId.get(clip.id), scriptHash);
    const durationSeconds = voice?.durationSeconds ?? estimateHeygenSpokenSeconds(clip.script_text, clip.voice_speed ?? params.speed);
    const avatarRate = getHeygenAvatarApiRate(clip.scene_render?.engine ?? params.engine, params.avatarTypesByPreset?.get(clip.avatar_preset_id));
    const voiceRate = voice ? 0 : HEYGEN_STARFISH_API_RATE[balance.unit];
    estimatedDurationSeconds += durationSeconds;
    estimatedCost += durationSeconds * (avatarRate[balance.unit] + voiceRate) / 60;
  }

  return {
    available: balance.available,
    estimatedCost: roundMoney(estimatedCost * ESTIMATE_SAFETY_FACTOR),
    estimatedDurationSeconds: Math.ceil(estimatedDurationSeconds),
    unit: balance.unit,
  };
}

export function checkFullVideoBalance(params: {
  account: HeygenAccountSummary;
  avatarType?: string | null;
  engine: HeygenAvatarVideoEngine;
  script: string;
  speed: number;
  voice: { durationSeconds: number | null } | null;
}): string | null {
  const { available, unit } = readHeygenAvailableBalance(params.account);
  if (available === null) {
    if (params.account.billingType === "usage_based" && params.account.usageBased?.spending_cap_usd === null) return null;
    return "No se pudo verificar el saldo API de HeyGen. Revisa la cuenta antes de reintentar.";
  }
  const duration = params.voice?.durationSeconds || estimateHeygenSpokenSeconds(params.script, params.speed);
  const rate = getHeygenAvatarApiRate(params.engine, params.avatarType)[unit];
  const speech = params.voice ? 0 : HEYGEN_STARFISH_API_RATE[unit];
  const required = roundMoney(duration * (rate + speech) / 60 * ESTIMATE_SAFETY_FACTOR);
  if (available >= required) return null;
  const label = unit === "usd" ? "USD" : "créditos";
  const detail = params.voice ? "La voz está guardada. No se envió el video." : "No se solicitó voz ni video.";
  return `Saldo API insuficiente en HeyGen. Hay ${available.toFixed(2)} ${label} y se estiman ${required.toFixed(2)} ${label} con un margen del 10 %. ${detail}`;
}

export function readHeygenAvailableBalance(account: HeygenAccountSummary) {
  if (account.billingType === "subscription") {
    const premium = readNestedNumber(account.subscription, ["credits", "premium_credits", "remaining"]);
    const addOn = readNestedNumber(account.subscription, ["credits", "add_on_credits", "remaining"]);
    return {
      available: premium === null && addOn === null ? null : (premium || 0) + (addOn || 0),
      unit: "credits" as const,
    };
  }

  if (account.billingType === "usage_based") {
    const current = readNestedNumber(account.usageBased, ["spending_current_usd"]);
    const cap = readNestedNumber(account.usageBased, ["spending_cap_usd"]);
    return {
      available: cap === null ? null : Math.max(0, cap - (current || 0)),
      unit: "usd" as const,
    };
  }

  const currency = readNestedString(account.wallet, ["currency"]).toLowerCase();
  return {
    available: readNestedNumber(account.wallet, ["remaining_balance"]),
    unit: currency === "credits" ? "credits" as const : "usd" as const,
  };
}

function readNestedNumber(root: Record<string, unknown> | null, path: string[]) {
  let current: unknown = root;
  for (const segment of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return null;
    current = (current as Record<string, unknown>)[segment];
  }
  return typeof current === "number" && Number.isFinite(current) ? current : null;
}

function readNestedString(root: Record<string, unknown> | null, path: string[]) {
  let current: unknown = root;
  for (const segment of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return "";
    current = (current as Record<string, unknown>)[segment];
  }
  return typeof current === "string" ? current : "";
}

function roundMoney(value: number) {
  return Math.ceil(Number((value * 100).toFixed(8))) / 100;
}
