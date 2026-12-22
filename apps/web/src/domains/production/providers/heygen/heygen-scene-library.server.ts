import { HeygenRepository } from "./heygen.repository";
import { avatarSupportsEngine, type HeygenSupabaseClient } from "./heygen.types";
import { sceneLibrarySchema, emptyLibrary, type PresetAction } from "./heygen-scene-presets";
import { HeygenScenesServiceError } from "./heygen-scenes.service";
import { getHeygenTransparencyError } from "./heygen-transparency";

export async function courseSceneLibrary(
  admin: HeygenSupabaseClient, artifactId: string, organizationId: string,
  change?: { revision: number; action: PresetAction },
) {
  const { data, error } = await admin.from("artifacts").select("generation_metadata, updated_at")
    .eq("id", artifactId).eq("organization_id", organizationId).maybeSingle();
  if (error) throw error;
  if (!data) throw new HeygenScenesServiceError("Curso no disponible.", 404);
  const metadata = data.generation_metadata ?? {};
  const current = sceneLibrarySchema.parse(metadata.heygen_scene_presets ?? emptyLibrary);
  if (!change) return current;
  const conflict = () => new HeygenScenesServiceError("El curso cambió. Recarga la página antes de guardar.", 409);
  if (change.revision !== current.revision) throw conflict();
  const { action } = change;
  const next = { ...current, revision: current.revision + 1 };
  if (action.kind === "save") {
    if (current.presets.some(p => p.name.toLowerCase() === action.preset.name.toLowerCase())) {
      throw new HeygenScenesServiceError("Ya existe un preset con ese nombre.", 409);
    }
    if (current.presets.length >= 50) throw new HeygenScenesServiceError("El curso ya tiene 50 presets.", 409);
    next.presets = [...current.presets, action.preset];
  } else {
    next.defaultName = action.name;
  }
  const name = action.kind === "save" ? action.preset.name : action.name;
  if (name) {
    const preset = next.presets.find(p => p.name === name);
    if (!preset) throw new HeygenScenesServiceError("Preset desconocido.", 404);
    const repository = new HeygenRepository(admin);
    if (preset.avatar_preset_id) {
      const avatar = await repository.getAvatarPresetForGeneration({ organizationId, presetId: preset.avatar_preset_id });
      if (!avatar || (preset.expected_media_mode === "avatar" && !avatarSupportsEngine(avatar.supported_api_engines, preset.scene_render.engine))) {
        throw new HeygenScenesServiceError("Avatar no disponible o incompatible con el motor.", 409);
      }
      const issue = getHeygenTransparencyError({ background: preset.background, metadata: avatar.metadata, outputFormat: preset.scene_render.outputFormat });
      if (preset.expected_media_mode === "avatar" && issue) throw new HeygenScenesServiceError(issue, 409);
    }
    if (preset.voice_preset_id && !await repository.getVoicePresetForGeneration({ organizationId, presetId: preset.voice_preset_id })) {
      throw new HeygenScenesServiceError("Voz no disponible para esta empresa.", 409);
    }
  }
  const { data: saved, error: saveError } = await admin.from("artifacts")
    .update({ generation_metadata: { ...metadata, heygen_scene_presets: next }, updated_at: new Date().toISOString() })
    .eq("id", artifactId).eq("organization_id", organizationId).eq("updated_at", data.updated_at)
    .select("id").maybeSingle();
  if (saveError) throw saveError;
  if (!saved) throw conflict();
  return next;
}
