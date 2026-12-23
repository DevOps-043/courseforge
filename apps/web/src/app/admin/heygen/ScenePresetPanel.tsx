"use client";

import { useState } from "react";
import { toast } from "sonner";
import { readApiResponse } from "@/lib/client/api-response";
import { HEYGEN_AVATAR_ENGINE_OPTIONS } from "@/domains/production/providers/heygen/heygen.types";
import type { SceneLibrary, ScenePreset, SceneRender, PresetAction, PresetScope } from "@/domains/production/providers/heygen/heygen-scene-presets";

type Scene = Partial<Omit<ScenePreset, "name">> & { id: string; order: number };
type Option = { id: string; name?: string | null };
const field = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-white/10 dark:bg-[var(--engine-canvas)] dark:text-white";
const button = "rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const labels = { avatar: "Avatar y voz", voice_only: "Solo voz", none: "Sin medio" };

export function ScenePresetPanel(props: {
  componentId: string; library: SceneLibrary; clips: Scene[]; disabled: boolean;
  avatars: Option[]; voices: Option[]; avatarId: string; voiceId: string; render: SceneRender;
  onLibrary: (library: SceneLibrary, apply: boolean) => void;
  onApply: (preset: ScenePreset, scope: PresetScope, id?: string) => Promise<void>;
}) {
  const { library, clips } = props;
  const [selected, setSelected] = useState("");
  const [sceneId, setSceneId] = useState("");
  const [name, setName] = useState("");
  const [scope, setScope] = useState<PresetScope | "course">("scene");
  const [busy, setBusy] = useState(false);
  const scene = clips.find(c => c.id === sceneId) ?? clips[0];
  const preset = library.presets.find(p => p.name === (selected || library.defaultName)) ?? library.presets[0];
  const pending = clips.filter(c => !c.expected_media_mode).length;
  const avatar = props.avatars.find(a => a.id === preset?.avatar_preset_id);
  const voice = props.voices.find(v => v.id === preset?.voice_preset_id);
  const unavailable = !!preset && ((!!preset.avatar_preset_id && !avatar) || (!!preset.voice_preset_id && !voice));
  async function run(operation: () => Promise<void>) {
    setBusy(true);
    try { await operation(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar el preset."); }
    finally { setBusy(false); }
  }
  async function persist(action: PresetAction) {
    const response = await fetch("/api/production/heygen/scenes", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ componentId: props.componentId, revision: library.revision, action }),
    });
    const payload = await readApiResponse<{ success: boolean; data?: SceneLibrary; error?: string }>(response);
    if (!response.ok || !payload.success || !payload.data) throw new Error(payload.error || "No se pudo guardar el preset.");
    props.onLibrary(payload.data, action.kind === "default" && !!action.name);
    if (action.kind === "save") {
      setSelected(action.preset.name);
      setName("");
      toast.success("Preset guardado en el curso.");
    } else toast.success(action.name ? "Predeterminado guardado para las escenas nuevas y pendientes." : "Predeterminado retirado.");
  }
  function save() {
    if (!scene?.expected_media_mode) return;
    const render = scene.scene_render ?? props.render;
    if (scene.expected_media_mode === "avatar" && !scene.avatar_preset_id && !props.avatarId) return toast.error("Selecciona un avatar.");
    if (scene.expected_media_mode !== "none" && !scene.voice_preset_id && !props.voiceId) return toast.error("Selecciona una voz.");
    void run(() => persist({ kind: "save", preset: {
      name: name.trim(), expected_media_mode: scene.expected_media_mode!,
      avatar_preset_id: scene.avatar_preset_id || props.avatarId || undefined,
      voice_preset_id: scene.voice_preset_id || props.voiceId || undefined,
      voice_speed: scene.voice_speed ?? 1, background: scene.background, scene_render: render,
    } }));
  }
  return (
    <fieldset disabled={busy || props.disabled} className="min-w-0 space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-sm text-gray-700 dark:text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Presets de escenas</strong>
        {library.defaultName && <span className="text-xs">Predeterminado del curso · {library.defaultName} <button type="button" className="ml-2 underline" onClick={() => void run(() => persist({ kind: "default", name: null }))}>Quitar</button></span>}
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <label className="min-w-0">Escena de origen o destino
          <select className={field} value={scene?.id ?? ""} onChange={e => setSceneId(e.target.value)}>
            {clips.map(c => <option key={c.id} value={c.id}>Escena {c.order} · {c.expected_media_mode ? labels[c.expected_media_mode] : "Pendiente"}</option>)}
          </select>
        </label>
        <label className="min-w-0">Nombre del preset
          <input className={field} placeholder="Ej. Narración con Lia" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
        </label>
        <button type="button" className={button} disabled={!name.trim() || !scene?.expected_media_mode} onClick={save}>Guardar preset</button>
      </div>
      {!scene?.expected_media_mode && <p className="text-xs">Define el medio esperado de la escena de origen antes de guardar un preset.</p>}
      {preset && <>
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className="min-w-0">Preset del curso
            <select className={field} value={preset.name} onChange={e => setSelected(e.target.value)}>
              {library.presets.map(p => <option key={p.name}>{p.name}</option>)}
            </select>
          </label>
          <label className="min-w-0">Aplicar a
            <select className={field} value={scope} onChange={e => setScope(e.target.value as typeof scope)}>
              <option value="scene">Escena {scene?.order}</option>
              <option value="pending">Pendientes ({pending})</option>
              <option value="lesson">Toda la lección ({clips.length})</option>
              <option value="course">Predeterminado del curso</option>
            </select>
          </label>
          <button type="button" className={button} disabled={unavailable || (scope === "pending" && !pending) || (!scene && scope !== "course")}
            onClick={() => void run(async () => {
              if (scope === "course") return persist({ kind: "default", name: preset.name });
              await props.onApply(preset, scope, scene?.id);
              toast.success("Preset aplicado y escenas guardadas.");
            })}>Aplicar preset</button>
        </div>
        <p className="break-words text-xs">{labels[preset.expected_media_mode]} · {avatar?.name} · {voice?.name} · {preset.voice_speed}× · {HEYGEN_AVATAR_ENGINE_OPTIONS.find(o => o.value === preset.scene_render.engine)?.label} · {preset.scene_render.resolution} · {preset.scene_render.aspectRatio} · {preset.scene_render.outputFormat.toUpperCase()} · {preset.background ? "Con fondo" : "Sin fondo personalizado"}</p>
        {unavailable && <p role="alert">El avatar o la voz del preset ya no está disponible.</p>}
        <p className="text-xs">{scope === "course" ? "Se usará al abrir escenas sin modalidad y al crear escenas. No reemplaza escenas configuradas." : "Se guardarán las ediciones de la lección. El preset conserva los guiones y nombres."}</p>
      </>}
    </fieldset>
  );
}
