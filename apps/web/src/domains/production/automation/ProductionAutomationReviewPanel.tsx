"use client";

import { HEYGEN_AVATAR_ENGINE_OPTIONS, getHeygenAvatarResolutionOptions, isHeygenAvatar6, type HeygenAvatarVideoEngine } from "@/domains/production/providers/heygen/heygen.types";
import { EngineSelect } from "@/components/ui/EngineSelect";
import { APP_CONFIG } from "../../../config/app";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, CircleHelp, Loader2, Play, Settings2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { SlideTemplateLibraryItem } from "@/domains/production/slides/slide-template-library.actions";

import { productionProfiles, readActiveProductionRun } from "./production-profile.client";
import type {
  ProductionAvatarConfiguration as AvatarConfiguration,
  ProductionSlidesConfiguration as SlidesConfiguration,
  ProductionCaptionOverwriteRequest,
  ProductionNativeCaptionReadiness,
} from "./production-automation.types";

type AvatarPreset = { id: string; name: string; avatar_type?: string | null; supported_api_engines?: string[] | null };
type VoicePreset = { id: string; name: string; language?: string | null };
type Profile = { avatar: AvatarConfiguration; nativeCaptions: boolean; slides: SlidesConfiguration };
type ClipDraft = { id: string; script_text: string; avatar_preset_id?: string; voice_preset_id?: string; deleted?: boolean; order: number };
type RunItem = { id: string; material_component_id: string; module_order: number; lesson_order: number; requirements: Array<{ kind: string }>; configuration?: Partial<Profile>; readiness?: { nativeCaptions?: ProductionNativeCaptionReadiness }; status: string };
type Run = { id: string; status: string; configuration?: { defaults?: Partial<Profile>; approval_state?: string }; items: RunItem[] };

const emptyProfile: Profile = {
  nativeCaptions: false,
  avatar: { aspectRatio: "16:9", avatarPresetId: "", caption: false, engine: "avatar_iv", generationMode: "scene_clips", outputFormat: "mp4", resolution: "1080p", voicePresetId: "" },
  slides: { appearance: "light", generateVisuals: true, locale: "es", template: "concept-lesson" },
};

function serializeProfile({ avatar, nativeCaptions, slides }: Profile) {
  if (Boolean(avatar.avatarPresetId) !== Boolean(avatar.voicePresetId)) {
    throw new Error("Selecciona tanto el avatar como la voz antes de guardar.");
  }
  return { nativeCaptions, slides, ...(avatar.avatarPresetId ? { avatar } : {}) };
}

function configurationBody(run: Run, profile: Profile, overrides: Record<string, Profile>, approve: boolean) {
  const items = [];
  for (const { material_component_id: componentId, configuration } of run.items) {
    if (overrides[componentId]) items.push({ componentId, ...serializeProfile(overrides[componentId]) });
    else if (configuration?.avatar || configuration?.slides || configuration?.nativeCaptions !== undefined) {
      items.push({ componentId, inherit: true });
    }
  }
  return JSON.stringify({ approve, defaults: serializeProfile(profile), items });
}

export function ProductionAutomationReviewPanel({ artifactId, onProfiles }: { artifactId: string; onProfiles: (profiles: ReturnType<typeof productionProfiles>) => void }) {
  const [run, setRun] = useState<Run | null>(null);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [overrides, setOverrides] = useState<Record<string, Profile>>({});
  const [avatars, setAvatars] = useState<AvatarPreset[]>([]);
  const [voices, setVoices] = useState<VoicePreset[]>([]);
  const [templates, setTemplates] = useState<SlideTemplateLibraryItem[]>([]);
  const [clipDrafts, setClipDrafts] = useState<Record<string, ClipDraft[]>>({});
  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const restoreProfile = useCallback((nextRun: Run) => {
    setRun(nextRun);
    onProfiles(productionProfiles(nextRun));
    const defaults = nextRun.configuration?.defaults;
    const general: Profile = {
      nativeCaptions: defaults?.nativeCaptions === true,
      avatar: { ...emptyProfile.avatar, ...defaults?.avatar },
      slides: { ...emptyProfile.slides, ...defaults?.slides },
    };
    setProfile(general);
    const custom: Record<string, Profile> = {};
    for (const { material_component_id, configuration } of nextRun.items) {
      if (!configuration?.avatar && !configuration?.slides && configuration?.nativeCaptions === undefined) continue;
      custom[material_component_id] = {
        nativeCaptions: configuration.nativeCaptions ?? general.nativeCaptions,
        avatar: configuration.avatar ?? general.avatar,
        slides: configuration.slides ?? general.slides,
      };
    }
    setOverrides(custom);
  }, [onProfiles]);

  const loadRun = useCallback(async (runId: string, loadProfile = true) => {
    const response = await fetch(`/api/production/automation/runs/${runId}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "No se pudo cargar la automatizacion.");
    const nextRun = payload.data as Run;
    if (loadProfile) restoreProfile(nextRun);
    else setRun(nextRun);
  }, [restoreProfile]);

  const refreshStatus = async (overwriteCaptions?: ProductionCaptionOverwriteRequest) => {
    if (!run) return;
    setRefreshing(true);
    try {
      const response = await fetch(`/api/production/automation/runs/${run.id}`, { method: "POST",
        ...(overwriteCaptions ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ overwriteCaptions }) } : {}),
      });
      if (!response.ok) throw new Error("No se pudo actualizar el estado de producción.");
      await loadRun(run.id, false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar el estado.");
    } finally { setRefreshing(false); }
  };

  const confirmCaptionOverwrite = (item: RunItem) => {
    const offer = item.readiness?.nativeCaptions?.overwrite;
    if (!offer || !window.confirm("¿Quieres sobrescribir la capa de subtítulos existente? Se reemplazarán el texto, los tiempos y los ajustes por frase. Se conservarán la posición y el estilo de capa, con fondo transparente.")) return;
    void refreshStatus({ itemId: item.id, ...offer });
  };

  const loadCatalogs = useCallback(async () => {
    const [presetsResponse, templatesResponse] = await Promise.all([
      fetch("/api/production/heygen/presets", { cache: "no-store" }),
      fetch("/api/production/slides/templates", { cache: "no-store" }),
    ]);
    const presets = await presetsResponse.json();
    const templateResult = await templatesResponse.json().catch(() => ({}));
    if (!presetsResponse.ok) throw new Error(presets.error || "No se pudieron cargar los presets de avatar.");
    setAvatars(Array.isArray(presets.data?.avatars) ? presets.data.avatars : []);
    setVoices(Array.isArray(presets.data?.voices) ? presets.data.voices : []);
    // No template package must block opening the reviewer. The built-in deck
    // templates remain selectable even if the custom library is unavailable.
    if (templatesResponse.ok && templateResult.success) setTemplates(templateResult.slideTemplates || []);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void readActiveProductionRun(artifactId, signal).then((saved) => {
      if (signal.aborted) return;
      if (!saved) return onProfiles(productionProfiles(null));
      restoreProfile(saved as Run);
      void loadCatalogs().catch(() => toast.error("No se pudieron cargar todos los catálogos."));
    }).catch((error) => {
      if (signal.aborted) return;
      toast.error(error.message);
      onProfiles(productionProfiles(null));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [artifactId, loadCatalogs, onProfiles, restoreProfile]);

  const start = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/production/automation/runs", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artifactId }),
      });
      const payload = await response.json();
      if (!response.ok && response.status === 409) {
        const existingResponse = await fetch(`/api/production/automation/runs?artifactId=${artifactId}`, { cache: "no-store" });
        const existingPayload = await existingResponse.json();
        if (existingResponse.ok && existingPayload.data?.id) {
          await loadRun(existingPayload.data.id);
          void loadCatalogs();
          toast.success("Se reanudó la revisión existente.");
          return;
        }
      }
      if (!response.ok) throw new Error(payload.error || "No se pudo preparar la automatizacion.");
      await loadRun(payload.data.runId);
      void loadCatalogs().catch((error) => {
        console.warn("No se pudo cargar el catalogo completo de produccion:", error);
        toast.error("El perfil está listo; algunos catálogos no se pudieron cargar.");
      });
      toast.success("Revisa el perfil antes de generar los assets.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo preparar la automatizacion.");
    } finally { setLoading(false); }
  };

  const saveAndDispatch = async () => {
    if (!run) return;
    setSaving(true);
    try {
      const configResponse = await fetch(`/api/production/automation/runs/${run.id}/configuration`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: configurationBody(run, profile, overrides, true),
      });
      const configPayload = await configResponse.json();
      if (!configResponse.ok) throw new Error(configPayload.message || configPayload.error || "Revisa la configuracion requerida.");
      const dispatchResponse = await fetch(`/api/production/automation/runs/${run.id}/dispatch`, { method: "POST" });
      const dispatchPayload = await dispatchResponse.json();
      if (!dispatchResponse.ok) throw new Error(dispatchPayload.error || "No se pudo iniciar la produccion.");
      await loadRun(run.id);
      toast.success("Assets enviados a generacion. El ensamblaje seguira siendo manual.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar la configuracion.");
    } finally { setSaving(false); }
  };

  const saveDraft = async () => {
    if (!run) return;
    setSavingDraft(true);
    try {
      const response = await fetch(`/api/production/automation/runs/${run.id}/configuration`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: configurationBody(run, profile, overrides, false),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || payload.error || "No se pudo guardar el borrador.");
      await loadRun(run.id);
      toast.success("Perfil aplicado a Producción. No se generaron archivos.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el borrador.");
    } finally { setSavingDraft(false); }
  };

  const prepareClips = async (componentId: string) => {
    if (!run) return;
    try {
      const response = await fetch(`/api/production/automation/runs/${run.id}/items/${componentId}/clips`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudieron preparar los clips.");
      setClipDrafts((current) => ({ ...current, [componentId]: payload.data.clips || [] }));
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudieron preparar los clips."); }
  };

  const saveClips = async (componentId: string) => {
    if (!run) return;
    const clips = clipDrafts[componentId] || [];
    try {
      const response = await fetch(`/api/production/automation/runs/${run.id}/items/${componentId}/clips`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clips: clips.filter((clip) => !clip.deleted).map((clip) => ({ id: clip.id, ...(clip.avatar_preset_id ? { avatarPresetId: clip.avatar_preset_id } : {}), ...(clip.voice_preset_id ? { voicePresetId: clip.voice_preset_id } : {}) })) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudieron guardar los clips.");
      toast.success("Configuración individual de clips guardada.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudieron guardar los clips."); }
  };

  // Show every planned video component. Older draft runs may predate the
  // requirement inference update, but must still be reviewable.
  const requiredItems = useMemo(() => run?.items || [], [run]);

  if (!run) return <section className="font-[var(--font-system-ui)] rounded-2xl border border-[#00D4B3]/30 bg-gradient-to-br from-[#0A2540] to-[#0D3B56] p-6 text-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-6"><div><p className="font-[var(--font-system-label)] text-xs font-semibold uppercase tracking-[0.16em] text-[#00D4B3]">Producción visual</p><h3 className="mt-2 flex items-center gap-2 font-[var(--font-system-display)] text-2xl font-semibold tracking-tight"><Sparkles size={20} className="text-[#00D4B3]" /> Configura antes de generar</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-white/80">Define el perfil del curso y ajusta cada lección o clip antes de crear assets. Esta etapa no abre el editor ni inicia el render final.</p></div>
      <button type="button" onClick={start} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-[#00D4B3] px-5 py-2.5 font-[var(--font-system-label)] text-sm font-semibold text-[#0A2540] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#22E2C5] disabled:cursor-not-allowed disabled:opacity-60">{loading ? <Loader2 size={16} className="animate-spin" /> : <Settings2 size={16} />} Preparar revisión</button>
    </div></section>;

  return <section className="font-[var(--font-system-ui)] space-y-6 rounded-2xl border border-[#E9ECEF] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#1E2329]">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E9ECEF] pb-5 dark:border-white/10"><div><div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00D4B3]/15 text-[#0A2540] dark:text-[#00D4B3]"><Settings2 size={18} /></span><div><p className="font-[var(--font-system-label)] text-xs font-semibold uppercase tracking-[0.14em] text-[#6C757D]">Configuración previa</p><h3 className="font-[var(--font-system-display)] text-xl font-semibold tracking-tight text-[#0A2540] dark:text-white">Perfil de producción</h3></div></div><p className="mt-3 max-w-2xl text-sm leading-6 text-[#6C757D] dark:text-white/65">Pulsa «Guardar borrador» para aplicar el perfil a las lecciones sin generar archivos. Las configuraciones específicas de cada lección o escena tienen prioridad.</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-[#F59E0B]/15 px-3 py-1 font-[var(--font-system-label)] text-xs font-semibold text-[#9A6500] dark:text-[#F8C65D]">{run.status.replaceAll("_", " ")}</span><span className="rounded-full bg-[#00D4B3]/15 px-3 py-1 font-[var(--font-system-label)] text-xs font-semibold text-[#0A8271] dark:text-[#00D4B3]">{requiredItems.length} componentes</span></div></div>
    <ProfileFields value={profile} onChange={setProfile} avatars={avatars} voices={voices} templates={templates} label="Perfil general del curso" />
    <details className="rounded-xl border border-[#E9ECEF] bg-[#F8FAFB] p-4 transition open:bg-white dark:border-white/10 dark:bg-black/10 dark:open:bg-[#1E2329]"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#0A2540] marker:hidden dark:text-white"><ChevronDown size={16} className="text-[#00A98F]" /> Sobrescrituras por lección o componente <Help text="Una sobrescritura cambia únicamente esta lección; el resto del curso conserva el perfil general." /></summary><p className="mt-2 pl-6 text-xs leading-5 text-[#6C757D] dark:text-white/65">Úsalo para excepciones puntuales, como una plantilla distinta, otro avatar o configuraciones específicas por clip.</p>{requiredItems.length === 0 && <div className="mt-4 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-3 text-xs leading-5 text-[#805300] dark:text-[#F8C65D]">Este borrador no tiene componentes de video asociados, por eso no hay lecciones que personalizar. Puedes guardar el perfil general; prepara una nueva revisión cuando los materiales de video estén disponibles.</div>}<div className="mt-4 space-y-4">{requiredItems.map((item) => {
      const override = overrides[item.material_component_id];
      const clips = clipDrafts[item.material_component_id];
      return <div key={item.material_component_id} className="rounded-xl border border-[#E9ECEF] bg-white p-4 dark:border-white/10 dark:bg-[#1E2329]"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold text-[#0A2540] dark:text-white">Módulo {item.module_order || 1} <span className="mx-1 text-[#6C757D]">·</span> Lección {item.lesson_order || 1}</p><div className="flex flex-wrap gap-3"><button type="button" onClick={() => { if (clips) { setClipDrafts((current) => { const next = { ...current }; delete next[item.material_component_id]; return next; }); } else { void prepareClips(item.material_component_id); } }} className="text-xs font-semibold text-[#008E78] transition hover:underline dark:text-[#00D4B3]">{clips ? "Cerrar configuración de clips" : "Configurar clips individuales"}</button><button type="button" onClick={() => setOverrides((current) => { const next = { ...current }; if (next[item.material_component_id]) delete next[item.material_component_id]; else next[item.material_component_id] = structuredClone(profile); return next; })} className="text-xs font-semibold text-[#0A2540] transition hover:text-[#008E78] dark:text-[#00D4B3]">{override ? "Usar perfil general" : "Personalizar esta lección"}</button></div></div>{item.readiness?.nativeCaptions && <p role="status" className="mt-3 text-xs text-[#6C757D] dark:text-white/65">Subtítulos: {item.readiness.nativeCaptions.detail}</p>}{item.readiness?.nativeCaptions?.overwrite && <button type="button" disabled={refreshing || saving || savingDraft} onClick={() => confirmCaptionOverwrite(item)} className="mt-2 rounded-lg border border-amber-500 px-3 py-2 text-xs font-semibold text-amber-700 disabled:opacity-50 dark:text-amber-300">Sobrescribir subtítulos…</button>}{override && <div className="mt-4"><ProfileFields value={override} onChange={(value) => setOverrides((current) => ({ ...current, [item.material_component_id]: value }))} avatars={avatars} voices={voices} templates={templates} compact /></div>}{clips && <div className="mt-4 space-y-3 rounded-lg border border-[#E9ECEF] bg-[#F8FAFB] p-4 dark:border-white/10 dark:bg-black/10">{clips.filter((clip) => !clip.deleted).map((clip) => <div key={clip.id} className="grid gap-3 md:grid-cols-[1fr_180px_180px]"><p className="text-xs leading-5 text-[#6C757D] dark:text-white/65"><span className="font-semibold text-[#0A2540] dark:text-white">Clip {clip.order + 1}</span> · {clip.script_text.slice(0, 110)}</p>
        <EngineSelect
          aria-label="Avatar del clip"
          className="self-center"
          size="compact"
          value={clip.avatar_preset_id || ""}
          onValueChange={(nextValue) =>
            setClipDrafts((current) => ({
              ...current,
              [item.material_component_id]: current[item.material_component_id].map((entry) =>
                entry.id === clip.id ? { ...entry, avatar_preset_id: nextValue } : entry,
              ),
            }))
          }
          options={[
            { value: "", label: "Avatar del perfil" },
            ...avatars.map((avatar) => ({ value: avatar.id, label: avatar.name })),
          ]}
        />
        <EngineSelect
          aria-label="Voz del clip"
          className="self-center"
          size="compact"
          value={clip.voice_preset_id || ""}
          onValueChange={(nextValue) =>
            setClipDrafts((current) => ({
              ...current,
              [item.material_component_id]: current[item.material_component_id].map((entry) =>
                entry.id === clip.id ? { ...entry, voice_preset_id: nextValue } : entry,
              ),
            }))
          }
          options={[
            { value: "", label: "Voz del perfil" },
            ...voices.map((voice) => ({ value: voice.id, label: voice.name })),
          ]}
        />
      </div>)}<button type="button" onClick={() => void saveClips(item.material_component_id)} className="rounded-lg bg-[#0A2540] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0D3B56] dark:bg-[#00A98F] dark:text-[#0A2540] dark:hover:bg-[#00D4B3]">Guardar configuraciones por clip</button></div>}</div>;
    })}</div></details>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E9ECEF] pt-5 dark:border-white/10"><p className="max-w-2xl text-xs leading-5 text-[#6C757D]">Al finalizar la generación podrás revisar los segmentos en el editor. <strong className="font-semibold text-[#0A2540] dark:text-white">READY FOR ASSEMBLY</strong> sólo indica que los assets están listos; incluye los subtítulos nativos si los activaste; no inicia el render final.</p><div className="flex flex-wrap gap-3"><button type="button" disabled={refreshing || savingDraft || saving} onClick={() => void refreshStatus()} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-[#0A2540] disabled:opacity-60 dark:text-white">{refreshing ? "Actualizando…" : "Actualizar estado"}</button><button type="button" disabled={savingDraft || saving} onClick={saveDraft} className="inline-flex items-center gap-2 rounded-xl border border-[#0A2540] px-4 py-2.5 text-sm font-semibold text-[#0A2540] transition hover:bg-[#0A2540]/5 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#00D4B3] dark:text-[#00D4B3] dark:hover:bg-[#00D4B3]/10">{savingDraft ? <Loader2 size={16} className="animate-spin" /> : <Settings2 size={16} />} Guardar borrador</button><button type="button" disabled={saving || savingDraft} onClick={saveAndDispatch} className="inline-flex items-center gap-2 rounded-xl bg-[#0A2540] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#0D3B56] disabled:cursor-not-allowed disabled:opacity-60">{saving ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Aprobar y generar assets</button></div></div>
  </section>;
}

function ProfileFields({ value, onChange, avatars, voices, templates, label, compact = false }: { value: Profile; onChange: (value: Profile) => void; avatars: AvatarPreset[]; voices: VoicePreset[]; templates: SlideTemplateLibraryItem[]; label?: string; compact?: boolean }) {
  const updateAvatar = <K extends keyof AvatarConfiguration>(key: K, next: AvatarConfiguration[K]) => onChange({ ...value, avatar: { ...value.avatar, [key]: next } });
  const updateSlides = <K extends keyof SlidesConfiguration>(key: K, next: SlidesConfiguration[K]) => onChange({ ...value, slides: { ...value.slides, [key]: next } });
  return <fieldset className={compact ? "grid gap-4 font-[var(--font-system-label)]" : "rounded-xl border border-[#E9ECEF] bg-[#F8FAFB] p-5 font-[var(--font-system-label)] dark:border-white/10 dark:bg-black/10"}><legend className="px-1 font-[var(--font-system-display)] text-base font-semibold text-[#0A2540] dark:text-white">{label}</legend><p className="mb-4 px-1 text-xs leading-5 text-[#6C757D]">Configura los valores predeterminados. Las excepciones de lección y clip tienen prioridad.</p><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    <div className="text-xs font-semibold text-[#0A2540] dark:text-white"><Help text="Motor de HeyGen que interpreta el avatar. El catálogo indica cuáles avatares son compatibles." /> Tipo / engine
      <EngineSelect
        aria-label="Tipo / engine"
        value={value.avatar.engine}
        onValueChange={(nextValue) => {
          const engine = nextValue as HeygenAvatarVideoEngine;
          const resolution = isHeygenAvatar6(engine) ? "1080p" : value.avatar.resolution;
          onChange({ ...value, avatar: { ...value.avatar, engine, resolution } });
        }}
        options={HEYGEN_AVATAR_ENGINE_OPTIONS}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Avatar base para el curso. Puede sustituirse por lección o por clip antes del despacho." /> Avatar
      <EngineSelect
        aria-label="Avatar"
        value={value.avatar.avatarPresetId}
        onValueChange={(nextValue) => updateAvatar("avatarPresetId", nextValue)}
        options={[
          { value: "", label: "Seleccionar avatar…" },
          ...avatars.map((avatar) => ({
            value: avatar.id,
            label: `${avatar.name}${avatar.avatar_type ? ` · ${avatar.avatar_type}` : ""}`,
          })),
        ]}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Voz base asociada a los clips. Se puede cambiar por clip cuando el formato sea Clips por escena." /> Voz
      <EngineSelect
        aria-label="Voz"
        value={value.avatar.voicePresetId}
        onValueChange={(nextValue) => updateAvatar("voicePresetId", nextValue)}
        options={[
          { value: "", label: "Seleccionar voz…" },
          ...voices.map((voice) => ({
            value: voice.id,
            label: `${voice.name}${voice.language ? ` · ${voice.language}` : ""}`,
          })),
        ]}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Clips por escena permite personalizar cada segmento. Video completo usa una sola toma para toda la lección." /> Formato de avatar
      <EngineSelect
        aria-label="Formato de avatar"
        value={value.avatar.generationMode}
        onValueChange={(nextValue) =>
          updateAvatar("generationMode", nextValue as AvatarConfiguration["generationMode"])
        }
        options={[
          { value: "scene_clips", label: "Clips por escena" },
          { value: "single_video", label: "Video completo" },
        ]}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Proporción del video que se generará." /> Relación
      <EngineSelect
        aria-label="Relación"
        value={value.avatar.aspectRatio}
        onValueChange={(nextValue) =>
          updateAvatar("aspectRatio", nextValue as AvatarConfiguration["aspectRatio"])
        }
        options={[
          { value: "16:9", label: "16:9" },
          { value: "9:16", label: "9:16" },
        ]}
      />
    </div>
    <label className="flex items-center gap-2 text-xs font-medium">
      <input
        type="checkbox"
        checked={value.avatar.outputFormat === "webm"}
        onChange={(event) => updateAvatar("outputFormat", event.target.checked ? "webm" : "mp4")}
      />
      Fondo transparente del avatar (WebM)
    </label>
    <div className="text-xs font-medium"><Help text="Resolución de los assets de avatar. Verifica que el plan de HeyGen soporte la resolución elegida." /> Resolución
      <EngineSelect
        aria-label="Resolución"
        value={value.avatar.resolution}
        onValueChange={(nextValue) => updateAvatar("resolution", nextValue as AvatarConfiguration["resolution"])}
        options={getHeygenAvatarResolutionOptions(value.avatar.engine)}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Estructura editorial que el motor usará para organizar el deck generado." /> Plantilla de deck
      <EngineSelect
        aria-label="Plantilla de deck"
        value={value.slides.template}
        onValueChange={(nextValue) => updateSlides("template", nextValue as SlidesConfiguration["template"])}
        options={[
          { value: "concept-lesson", label: "Lección conceptual" },
          { value: "course-module", label: "Módulo de curso" },
          { value: "data-explainer", label: "Explicador de datos" },
          { value: "demo-guide", label: "Guía demostrativa" },
        ]}
      />
    </div>
    <div className="text-xs font-medium"><Help text="Diseño visual reutilizable. Diseño estándar usa los estilos base; una plantilla guardada aplica su sistema de diseño." /> Plantilla visual
      <EngineSelect
        aria-label="Plantilla visual"
        value={value.slides.slideTemplateRunId || ""}
        onValueChange={(nextValue) => updateSlides("slideTemplateRunId", nextValue || undefined)}
        options={[
          { value: "", label: "Diseño estándar" },
          ...templates
            .filter((template) => template.status === "PACKAGED")
            .map((template) => ({ value: template.id, label: template.title })),
        ]}
      />
    </div>
    <div className="text-xs font-medium"><Help text={`Apariencia del deck renderizado. Claro es el valor predeterminado; oscuro conserva los acentos de marca sobre superficies ${APP_CONFIG.shortName} oscuras.`} /> Apariencia de slides
      <EngineSelect
        aria-label="Apariencia de slides"
        value={value.slides.appearance}
        onValueChange={(nextValue) => updateSlides("appearance", nextValue as SlidesConfiguration["appearance"])}
        options={[
          { value: "light", label: "Claro" },
          { value: "dark", label: "Oscuro" },
        ]}
      />
    </div>
  </div><label className="mt-5 flex items-center gap-2 text-xs font-medium text-[#0A2540] dark:text-white"><input className="h-4 w-4 rounded border-[#6C757D] text-[#00A98F] focus:ring-[#00D4B3]" type="checkbox" checked={value.avatar.caption} onChange={(event) => updateAvatar("caption", event.target.checked)} /> <Help text="Solicita captions/subtítulos al proveedor del avatar." /> Incluir captions en avatar</label>
    <label className="mt-3 flex items-center gap-2 text-xs font-medium text-[#0A2540] dark:text-white">
      <input type="checkbox" checked={value.nativeCaptions} onChange={event => onChange({ ...value, nativeCaptions: event.target.checked })} />
      Crear subtítulos transparentes editables automáticamente
    </label>
    <p className="mt-2 text-xs leading-5 text-[#6C757D] dark:text-white/65">Requiere voces por escena con tiempos por palabra. Se preparará el borrador al actualizar el estado de producción, los subtítulos existentes solo se reemplazan si lo confirmas. Los captions del avatar se solicitan por separado y pueden aparecer duplicados si activas ambas opciones.</p>
  </fieldset>;
}

function Help({ text }: { text: string }) {
  return <span className="group relative mr-1 inline-flex align-middle"><button type="button" aria-label={text} className="inline-flex rounded-full text-[#008E78] outline-none focus-visible:ring-2 focus-visible:ring-[#00D4B3]"><CircleHelp size={14} strokeWidth={2} /></button><span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-20 mb-2 hidden w-56 rounded-lg bg-[#0A2540] px-3 py-2 text-xs font-normal leading-5 text-white shadow-lg group-hover:block group-focus-within:block">{text}</span></span>;
}
