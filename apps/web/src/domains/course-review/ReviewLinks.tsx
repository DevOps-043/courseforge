"use client";

import { useEffect, useState } from "react";
import { Link2, Copy, ExternalLink } from "lucide-react";
import { manageReview } from "./review.actions";
import { scopes, type Scope, type reviewChoices } from "./review";

export function ReviewLinks({ artifactId }: { artifactId: string }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("syllabus");
  return <details onToggle={event => setOpen(event.currentTarget.open)}
    className="rounded-2xl border border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-[#181e24] dark:text-white">
    <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">
      <Link2 className="mx-2 inline text-teal-600 dark:text-teal-300" size={18}/> Compartir vista previa
    </summary>
    {open && <div className="space-y-4 border-t border-slate-200 p-5 text-sm dark:border-white/10">
      <p>Cualquier persona con el enlace podrá leer y reenviar esta copia durante 7 días, sin iniciar sesión. No podrá editar ni comentar.</p>
      <div className="flex flex-wrap gap-2">{(Object.keys(scopes) as Scope[]).map(key =>
        <button type="button" key={key} aria-pressed={scope === key} onClick={() => setScope(key)}
          className="rounded-lg border border-slate-400/40 px-4 py-2 aria-pressed:border-teal-500 aria-pressed:bg-teal-500/10">{scopes[key]}</button>)}</div>
      <LinkControls key={scope} artifactId={artifactId} scope={scope}/>
    </div>}
  </details>;
}

function LinkControls({ artifactId, scope }: { artifactId: string; scope: Scope }) {
  const [busy, setBusy] = useState(true);
  const [expires, setExpires] = useState<string | null>();
  const [groups, setGroups] = useState<ReturnType<typeof reviewChoices>>([]);
  const [version, setVersion] = useState("");
  const [keys, setKeys] = useState<string[]>([]);
  const [url, setUrl] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    void manageReview(artifactId, scope, "status").then(async result => {
      if (!active) return;
      if ("error" in result) setNotice(result.error);
      else {
        setExpires(result.expires);
        const options = await manageReview(artifactId, scope, "choices");
        if (!active) return;
        if ("error" in options) setNotice(options.error);
        else {
          setVersion(options.version ?? "");
          setGroups(options.choices ?? []);
        }
      }
    }).catch(() => { if (active) setNotice("No se pudo consultar el enlace. Vuelve a abrir el panel."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [artifactId, scope]);

  async function change(operation: "create" | "revoke") {
    if (expires && !window.confirm(operation === "revoke" ? "¿Revocar el acceso a esta copia?" : "El enlace anterior dejará de funcionar. ¿Compartir una nueva copia?")) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await manageReview(artifactId, scope, operation, operation === "create" ? { version, keys } : undefined);
      if ("error" in result) return setNotice(result.error);
      setExpires(result.expires);
      setUrl(result.token ? window.location.origin + "/revision#" + result.token : "");
      setNotice(result.token ? "Copia el enlace antes de cerrar este panel." : "Enlace revocado.");
    } catch {
      setNotice("No se confirmó la operación. Vuelve a abrir el panel para consultar el estado.");
    } finally { setBusy(false); }
  }

  const all = groups.flatMap(group => group.items.map(item => item.key));
  const canShare = (scope === "agenda" || keys.some(key => key.startsWith("lesson-")))
    && (scope === "syllabus" || keys.some(key => key.startsWith("session-")));
  function toggle(items: string[], checked: boolean) {
    setKeys(current => checked ? [...new Set([...current, ...items])] : current.filter(key => !items.includes(key)));
    setUrl("");
    setNotice(expires ? "La selección nueva se aplicará al reemplazar el enlace." : "");
  }

  return <div className="space-y-3">
    {groups.length > 0 && <fieldset disabled={busy} className="space-y-3">
      <legend className="font-semibold">Elige qué podrá ver la persona invitada</legend>
      <p>Se incluirán el título del curso y los elementos marcados con todos sus detalles.{scope === "both" && " Marca al menos una lección y una sesión."}</p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => toggle(all, true)} className="underline">Seleccionar todo</button>
        <button type="button" onClick={() => toggle(all, false)} className="underline">Limpiar selección</button>
        <span aria-live="polite">{keys.length} de {all.length} seleccionados</span>
      </div>
      <div className="max-h-80 divide-y divide-slate-400/30 overflow-y-auto rounded-xl border border-slate-400/30">
        {groups.map(group => {
          const ids = group.items.map(item => item.key);
          const total = ids.filter(id => keys.includes(id)).length;
          return <div key={ids[0]} className="p-3">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={total === ids.length}
                ref={node => { if (node) node.indeterminate = total > 0 && total < ids.length; }}
                onChange={event => toggle(ids, event.target.checked)}/>
              {group.title}
            </label>
            {group.items.map(item => <label key={item.key} className="ml-6 mt-2 flex items-center gap-2">
              <input type="checkbox" checked={keys.includes(item.key)}
                onChange={event => toggle([item.key], event.target.checked)}/>
              {item.title}
            </label>)}
          </div>;
        })}
      </div>
    </fieldset>}
    <p className="text-slate-600 dark:text-slate-300">{expires
      ? "Enlace activo hasta el " + new Date(expires).toLocaleString("es-MX") + ". Reemplázalo para compartir cambios posteriores."
      : "Se compartirá la última versión guardada. Los cambios posteriores quedarán fuera de la copia."}</p>
    {url && <div className="flex flex-wrap items-center gap-3">
      <input aria-label="Enlace de solo lectura" className="min-w-0 flex-1 rounded-lg border border-slate-400/50 bg-transparent p-2" readOnly value={url} onFocus={event => event.target.select()}/>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setNotice("Enlace copiado."); }
        catch { setNotice("Selecciona el enlace y cópialo manualmente."); }
      }}><Copy className="inline" size={16}/> Copiar</button>
      <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="inline" size={16}/> Ver copia</a>
    </div>}
    <div className="flex items-center gap-4">
      <button type="button" disabled={busy || expires === undefined || !canShare} onClick={() => change("create")}
        className="rounded-xl bg-[#00d4b3] px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">
        {busy ? "Consultando…" : expires ? "Reemplazar enlace" : "Crear enlace"}</button>
      {expires && <button type="button" disabled={busy} className="text-red-700 dark:text-red-300" onClick={() => change("revoke")}>Revocar enlace</button>}
    </div>
    <p role="status">{notice}</p>
  </div>;
}
