"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { useEffect, useState } from "react";
import { PremiumSelect } from "../../../shared/components/PremiumSelect";
import { TEXT_MODEL_OPTIONS } from "../../../shared/ai/text-model-options";
import { getDeliverySettingsAction, saveDeliverySettingsAction } from "../actions/delivery-settings.actions";
import type { DeliverySettings } from "../services/delivery-settings";
import type { DeliveryOperation } from "../types/delivery.schemas";

const TITLES = { AGENDA: "Agenda de sesiones", PLAN: "Plan sincrónico e híbrido", MATERIALS: "Materiales de sesión" };
const SOURCES = { organization: "organización", global: "global", default: "predeterminado" };
function SettingCard({ operation, settings, reload }: { operation: DeliveryOperation; settings: DeliverySettings; reload: () => Promise<void> }) {
  const [model, setModel] = useState(settings.model);
  const [inherit, setInherit] = useState(settings.inherited);
  const [prompt, setPrompt] = useState(settings.prompt.content);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const result = await saveDeliverySettingsAction({ operation, model: inherit ? null : model, prompt });
      if (!result.success) {
        setMessage(result.message);
        return;
      }
      await reload();
    } catch {
      setMessage("No se pudo confirmar el guardado. Recarga la página y comprueba los valores.");
    }
    finally { setBusy(false); }
  };
  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">{TITLES[operation]}</summary>
    <p className="my-2 text-sm">Modelo efectivo: {settings.model.model_name || "Sin configurar"} · {settings.modelSource === "organization" ? "organización" : "global"}{settings.inherited ? ` · heredado de ${settings.settingType}` : ""}. Prompt: {SOURCES[settings.prompt.source]} · {settings.prompt.version}.</p>
    <label className="block"><input type="checkbox" checked={inherit} onChange={event => setInherit(event.target.checked)} /> Heredar modelo de la fase correspondiente</label>
    <fieldset disabled={inherit || busy} className="my-3 grid gap-3 sm:grid-cols-2">
      <PremiumSelect label="Modelo principal" value={model.model_name}
        disabled={inherit || busy} options={TEXT_MODEL_OPTIONS}
        onChange={value => setModel({ ...model, model_name: value,
          fallback_model: model.fallback_model === value ? null : model.fallback_model })} />
      <PremiumSelect label="Respaldo opcional" value={model.fallback_model || ""}
        disabled={inherit || busy}
        options={[{ value: "", label: "Sin respaldo" }, ...TEXT_MODEL_OPTIONS.filter(option => option.value !== model.model_name)]}
        onChange={value => setModel({ ...model, fallback_model: value || null })} />
      <label>Temperatura<input type="number" min="0" max="2" step="0.1" className="block rounded border bg-transparent p-2" value={model.temperature} onChange={event => setModel({ ...model, temperature: Number(event.target.value) })} /></label>
      <label>Razonamiento
        <EngineSelect
          aria-label="Razonamiento"
          value={model.thinking_level || "medium"}
          onValueChange={(nextValue) =>
            setModel({ ...model, thinking_level: nextValue as typeof model.thinking_level })
          }
          options={["minimal", "low", "medium", "high"].map((level) => ({ value: level, label: level }))}
        />
      </label>
    </fieldset>
    <label className="block">Prompt editable<textarea rows={7} className="my-2 block w-full rounded border bg-transparent p-2" value={prompt} onChange={event => setPrompt(event.target.value)} /></label>
    <button disabled={busy} onClick={save} className="rounded bg-cyan-700 px-4 py-2 text-white">{busy ? "Guardando…" : "Guardar configuración"}</button>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </details>;
}
export function DeliverySettingsPanel() {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getDeliverySettingsAction>>>([]);
  const [status, setStatus] = useState("");
  const reload = async (saved = false) => {
    try {
      setRows(await getDeliverySettingsAction());
      setStatus(saved ? "Configuración guardada. Se aplicará a nuevas ejecuciones." : "");
    } catch {
      setStatus(saved ? "Configuración guardada. Recarga la página para ver los valores actualizados." : "Configuración no disponible. Revisa tu sesión y recarga la página.");
    }
  };
  useEffect(() => { void reload(); }, []);
  return <section className="space-y-3 rounded-xl border p-5">
    <h3 className="text-lg font-bold">Generación sincrónica e híbrida</h3>
    <p>Configura modelos y prompts de tu organización. Las ejecuciones iniciadas conservan su configuración original.</p>
    {status && <p role="status">{status}</p>}
    {rows.map(row => <SettingCard key={row.operation + row.settings.hash} {...row} reload={() => reload(true)} />)}
  </section>;
}
