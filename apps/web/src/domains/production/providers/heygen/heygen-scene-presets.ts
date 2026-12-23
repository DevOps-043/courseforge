import { z } from "zod";
import { heygenBackgroundSchema, sceneRenderSchema } from "./heygen.validators";

export type SceneRender = z.infer<typeof sceneRenderSchema>;
const presetSchema = z.object({
  name: z.string().trim().min(1).max(60),
  expected_media_mode: z.enum(["avatar", "voice_only", "none"]),
  avatar_preset_id: z.string().uuid().optional(),
  voice_preset_id: z.string().uuid().optional(),
  voice_speed: z.number().min(0.5).max(2),
  background: heygenBackgroundSchema.optional(),
  scene_render: sceneRenderSchema,
}).strict().refine(p => p.expected_media_mode !== "avatar" || !!p.avatar_preset_id)
  .refine(p => p.expected_media_mode === "none" || !!p.voice_preset_id);
export const sceneLibrarySchema = z.object({
  presets: z.array(presetSchema).max(50),
  defaultName: z.string().nullable(),
  revision: z.number().int().nonnegative(),
}).strict();
export const scenePresetRequest = z.object({
  componentId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  action: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("save"), preset: presetSchema }).strict(),
    z.object({ kind: z.literal("default"), name: z.string().trim().min(1).max(60).nullable() }).strict(),
  ]),
}).strict();
export type ScenePreset = z.infer<typeof presetSchema>;
export type SceneLibrary = z.infer<typeof sceneLibrarySchema>;
export type PresetAction = z.infer<typeof scenePresetRequest>["action"];
export const emptyLibrary: SceneLibrary = { presets: [], defaultName: null, revision: 0 };
export type PresetScope = "scene" | "pending" | "lesson";
type Scene = { id: string; deleted?: boolean; expected_media_mode?: ScenePreset["expected_media_mode"] };

export function applyScenePreset<T extends Scene>(clips: T[], preset: ScenePreset, scope: PresetScope, id?: string): T[] {
  return clips.map(clip => {
    if (clip.deleted || (scope === "pending" && clip.expected_media_mode) || (scope === "scene" && clip.id !== id)) return clip;
    return {
      ...clip,
      expected_media_mode: preset.expected_media_mode,
      avatar_preset_id: preset.avatar_preset_id,
      voice_preset_id: preset.voice_preset_id,
      voice_speed: preset.voice_speed,
      background: preset.background,
      scene_render: preset.scene_render,
    };
  });
}

export function applyCourseDefault<T extends Scene>(clips: T[], library: SceneLibrary) {
  const preset = library.presets.find(p => p.name === library.defaultName);
  return preset ? applyScenePreset(clips, preset, "pending") : clips;
}
