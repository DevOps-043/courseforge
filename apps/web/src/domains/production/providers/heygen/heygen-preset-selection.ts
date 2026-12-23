import { HEYGEN_AVATAR_ENGINES, getHeygenAvatarResolutionOptions } from "./heygen.types";
import type { ProductionAvatarConfiguration } from "../../automation/production-automation.types";

type CourseOptions = Partial<Omit<ProductionAvatarConfiguration, "generationMode" | "avatarPresetId" | "voicePresetId">> &
  PresetSelection & { generationMode?: ProductionAvatarConfiguration["generationMode"] | "voiceover" };

export function readCourseOptions(query: Pick<URLSearchParams, "get">): CourseOptions {
  if (!query.get("componentId") || query.get("source") !== "course") return {};
  const engine = HEYGEN_AVATAR_ENGINES.find(value => value === query.get("engine")) ?? "avatar_iv";
  const mode = query.get("generationMode");
  return {
    avatarPresetId: query.get("avatarPresetId"),
    voicePresetId: query.get("voicePresetId"),
    aspectRatio: query.get("aspectRatio") === "9:16" ? "9:16" : "16:9",
    caption: query.get("caption") === "true",
    engine,
    resolution: getHeygenAvatarResolutionOptions(engine).find(option => option.value === query.get("resolution"))?.value ?? "1080p",
    generationMode: mode === "single_video" || mode === "scene_clips" || mode === "voiceover" ? mode : undefined,
    outputFormat: query.get("outputFormat") === "webm" ? "webm" : "mp4",
  };
}

interface PresetOption {
  id: string;
  is_default?: boolean;
}

interface PresetSelection {
  avatarPresetId?: string | null;
  voicePresetId?: string | null;
}

/** El enlace transmite preferencias; el catálogo autorizado decide cuáles existen. */
export function resolveHeygenInitialPresetId(
  presets: readonly PresetOption[],
  preferredId?: string | null,
): string {
  return presets.find((preset) => preset.id === preferredId)?.id
    || presets.find((preset) => preset.is_default)?.id
    || presets[0]?.id
    || "";
}

export function buildHeygenCourseQuery(
  context: CourseOptions & { componentId: string; returnTo: string },
): URLSearchParams {
  const query = new URLSearchParams({
    componentId: context.componentId,
    returnTo: context.returnTo,
    source: "course",
  });
  if (context.avatarPresetId) query.set("avatarPresetId", context.avatarPresetId);
  if (context.voicePresetId) query.set("voicePresetId", context.voicePresetId);
  if (context.outputFormat === "webm") query.set("outputFormat", context.outputFormat);
  for (const field of ["engine", "resolution", "aspectRatio", "generationMode", "caption"] as const) {
    if (context[field] !== undefined) query.set(field, String(context[field]));
  }
  return query;
}

/** Materializa el fallback visible antes de persistir, sin alterar ajustes propios. */
export function resolveHeygenScenePresets<T extends {
  avatar_preset_id?: string;
  voice_preset_id?: string;
}>(clips: readonly T[], selection: PresetSelection): T[] {
  return clips.map((clip) => ({
    ...clip,
    avatar_preset_id: clip.avatar_preset_id || selection.avatarPresetId || undefined,
    voice_preset_id: clip.voice_preset_id || selection.voicePresetId || undefined,
  }));
}
