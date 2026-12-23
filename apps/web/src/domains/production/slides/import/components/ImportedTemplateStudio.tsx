"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ImportedSlidePreview } from "./ImportedSlidePreview";
import type { ImportedSlideDesign } from "../imported-slide-design.contract";
import type { ImportedTemplateBase } from "../imported-template-base.contract";
import type { GeneratedSlideTemplateDesign, SlideTemplateAiDesignJob, SlideTemplateAiDesignMode } from "../slide-template-ai-design.contract";

interface StudioView { design: ImportedSlideDesign; previews: string[]; base?: ImportedTemplateBase; generated?: GeneratedSlideTemplateDesign }
interface StudioMessage { id?: string; role: string; content_redacted: string; metadata?: Record<string, unknown> | null }
interface StudioRun { id: string; status: string }
interface StudioJob { job: SlideTemplateAiDesignJob; message: string; issues: string[] }

const DESIGN_POLL_MS = 5000;
const DESIGN_STALE_MS = 15 * 60 * 1000;

async function requestStudio(url: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { method: body === undefined ? "GET" : "POST", cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body), signal: signal ?? AbortSignal.timeout(120_000) });
  const payload = await response.json();
  if (!response.ok || !payload.success) throw new Error(payload.error || payload.message || "No se pudo actualizar el estudio.");
  return payload;
}

/** Último trabajo de diseño con IA registrado en la conversación. */
function latestDesignJob(messages: StudioMessage[]): StudioJob | null {
  for (const message of [...messages].reverse()) {
    const job = message.metadata?.aiDesignJob as SlideTemplateAiDesignJob | undefined;
    if (!job?.id) continue;
    const stale = job.status === "PENDING" && Date.now() - Date.parse(job.requestedAt) >= DESIGN_STALE_MS;
    const issues = Array.isArray(message.metadata?.issues) ? (message.metadata!.issues as unknown[]).filter((issue): issue is string => typeof issue === "string") : [];
    return stale ? { job: { ...job, status: "FAILED" }, message: "El diseño con IA no respondió. Vuelve a intentarlo.", issues: [] }
      : { job, message: message.content_redacted, issues };
  }
  return null;
}

/** Estudio HTML: derivados de una base importada o plantillas diseñadas con IA desde una instrucción. */
export function ImportedTemplateStudio() {
  const params = useParams<{ empresaSlug?: string }>(), search = useSearchParams(), router = useRouter();
  const adminBasePath = params?.empresaSlug ? `/${params.empresaSlug}/admin` : "/admin";
  const [view, setView] = useState<StudioView | null>(null);
  const [title, setTitle] = useState(() => search.get("mode") === "generated" ? "Plantilla diseñada con IA" : "");
  const [selected, setSelected] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<StudioMessage[]>([]);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [operation, setOperation] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const loaded = useRef("");
  const busyRef = useRef(false);
  const baseRunId = search.get("baseRunId"), requestedConversation = search.get("conversationId");
  const generatedMode = search.get("mode") === "generated" || Boolean(view?.generated);
  const job = latestDesignJob(messages);
  const designing = job?.job.status === "PENDING";
  const busy = Boolean(operation) || designing;

  const applyView = useCallback((next: StudioView) => {
    setView(next); setSelected(next.design.layouts.map(layout => layout.id)); setActive(0);
  }, []);
  const loadConversation = useCallback(async (id: string, signal?: AbortSignal) => {
    const state = await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}`, undefined, signal);
    const spec = state.specs?.[0]?.spec_json;
    const base = spec?.designBase as ImportedTemplateBase | undefined;
    const generated = spec?.generatedDesign as GeneratedSlideTemplateDesign | undefined;
    const studioMessages = (state.messages ?? []) as StudioMessage[];
    if (spec && !base && !generated) throw new Error("Esta importación es una base de origen. Usa «Usar como base» desde la biblioteca para crear una plantilla independiente.");
    if (!spec && !latestDesignJob(studioMessages)) throw new Error("Esta plantilla todavía no tiene un diseño.");
    const preview = spec ? await requestStudio("/api/admin/slides/templates/import", { action: "load", conversationId: id }, signal) : null;
    return { view: preview ? { ...preview, base, generated } as StudioView : null, title: state.conversation.title as string,
      messages: studioMessages, runs: (state.generationRuns ?? []) as StudioRun[] };
  }, []);
  useEffect(() => {
    const key = requestedConversation ? `conversation:${requestedConversation}` : baseRunId ? `base:${baseRunId}` : "generated";
    if (loaded.current === key) return;
    loaded.current = key;
    const controller = new AbortController();
    setOperation(requestedConversation || baseRunId ? "Cargando plantilla…" : ""); setError(""); setStatus(""); setView(null);
    setConversationId(null); setMessages([]); setRuns([]);
    (async () => {
      if (requestedConversation) {
        const result = await loadConversation(requestedConversation, controller.signal);
        if (controller.signal.aborted) return;
        if (result.view) applyView(result.view);
        setTitle(result.title); setMessages(result.messages); setRuns(result.runs); setConversationId(requestedConversation);
      } else if (baseRunId) {
        const result = await requestStudio(`/api/admin/slides/templates/design-bases/${encodeURIComponent(baseRunId)}`, undefined, controller.signal);
        if (controller.signal.aborted) return;
        applyView(result); setTitle(`${result.base.title} — nueva plantilla`.slice(0, 120));
      }
    })().catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo cargar la plantilla."); })
      .finally(() => { if (!controller.signal.aborted) setOperation(""); });
    return () => { controller.abort(); if (loaded.current === key) loaded.current = ""; };
  }, [baseRunId, requestedConversation, applyView, loadConversation]);
  const missingSource = !requestedConversation && !baseRunId && search.get("mode") !== "generated";

  // El diseño con IA corre en segundo plano: se consulta hasta que termine.
  const pendingJobId = designing ? job?.job.id : null;
  useEffect(() => {
    if (!pendingJobId || !conversationId) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void loadConversation(conversationId, AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])).then(result => {
        if (controller.signal.aborted) return;
        setMessages(result.messages); setRuns(result.runs);
        const latest = latestDesignJob(result.messages);
        if (latest?.job.id !== pendingJobId || latest.job.status === "PENDING") return;
        if (result.view) applyView(result.view);
        if (latest.job.status === "DONE") setStatus("Diseño listo. Revisa cada diapositiva antes de guardar la plantilla.");
      }).catch(() => undefined);
    }, DESIGN_POLL_MS);
    return () => { clearInterval(timer); controller.abort(); };
  }, [pendingJobId, conversationId, loadConversation, applyView]);

  async function saveTitle(id: string) {
    const response = await fetch(`/api/admin/remotion/bundle-agent/conversations/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title.trim() }), signal: AbortSignal.timeout(30_000) });
    if (!response.ok) { const failure = await response.json(); throw new Error(failure.error || "No se pudo guardar el nombre."); }
  }
  async function ensureConversation() {
    if (conversationId) return conversationId;
    const result = await requestStudio("/api/admin/remotion/bundle-agent/conversations", { artifactKind: "slide_template", title: title.trim() });
    const id = result.conversation.id as string;
    setConversationId(id);
    if (view?.base) {
      // Conserva un borrador recuperable antes de una revisión del proveedor.
      await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/specs`, { artifactKind: "slide_template",
        importedBase: { baseRunId: view.base.runId, layoutIds: selected, reviseWithAi: false } });
      const indices = selected.map(layoutId => view.design.layouts.findIndex(layout => layout.id === layoutId));
      applyView({ ...view, design: { ...view.design, layouts: indices.map(index => view.design.layouts[index]) }, previews: indices.map(index => view.previews[index]) });
    }
    loaded.current = `conversation:${id}`;
    router.replace(`${adminBasePath}/slides/templates?mode=${view?.base ? "imported" : "generated"}&conversationId=${id}`, { scroll: false });
    return id;
  }
  async function designWithAi(mode: SlideTemplateAiDesignMode) {
    if (busyRef.current || busy || !title.trim() || !prompt.trim()) return;
    busyRef.current = true;
    setOperation(mode === "create" ? "Iniciando el diseño con IA…" : "Iniciando el rediseño con IA…");
    setError(""); setStatus("");
    try {
      const id = await ensureConversation();
      await saveTitle(id);
      await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/messages`, { content: prompt.trim(), role: "USER" });
      await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/specs`, { artifactKind: "slide_template", importedBase: { aiDesign: mode } });
      const refreshed = await loadConversation(id);
      setMessages(refreshed.messages); setRuns(refreshed.runs);
      setPrompt("");
      setStatus("La IA está diseñando la plantilla. Puede tardar unos minutos; puedes salir y volver más tarde.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo iniciar el diseño con IA."); }
    finally { busyRef.current = false; setOperation(""); }
  }
  async function revise(withAi: boolean, save: boolean) {
    if (busyRef.current || busy || !view || !selected.length || !title.trim() || withAi && !prompt.trim()) return;
    busyRef.current = true;
    setOperation(withAi ? "Ajustando el diseño con IA…" : save ? "Guardando plantilla independiente…" : "Preparando plantilla…");
    setError(""); setStatus("");
    try {
      const id = await ensureConversation();
      await saveTitle(id);
      if (withAi) await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/messages`, { content: prompt.trim(), role: "USER" });
      const result = await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/specs`, { artifactKind: "slide_template",
        importedBase: { ...(view.base ? { baseRunId: view.base.runId } : {}), layoutIds: selected, reviseWithAi: withAi } });
      if (save) await requestStudio(`/api/admin/remotion/bundle-agent/conversations/${id}/generate`, { artifactKind: "slide_template", specId: result.spec.id });
      const refreshed = await loadConversation(id);
      if (refreshed.view) applyView(refreshed.view);
      setMessages(refreshed.messages); setRuns(refreshed.runs);
      if (withAi) setPrompt("");
      setStatus(save ? `Plantilla guardada en la biblioteca.${view.base ? " La base original se conserva." : ""}` : "Revisión preparada. Revisa el diseño antes de guardar la plantilla.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo completar la revisión."); }
    finally { busyRef.current = false; setOperation(""); }
  }
  const layout = view?.design.layouts[active];
  const latestRun = runs.find(run => run.status === "PACKAGED");
  const jobNotice = job && job.job.status !== "DONE" && <div role={job.job.status === "FAILED" ? "alert" : "status"}
    className={`rounded-lg border p-3 text-sm ${job.job.status === "FAILED" ? "border-red-400 text-red-700 dark:text-red-300" : "border-[var(--engine-accent)]"}`}>
    <p>{job.job.status === "PENDING" ? "La IA está diseñando la plantilla. Puede tardar unos minutos." : job.message}</p>
    {job.issues.length > 0 && <details className="mt-2"><summary>Problemas del último intento ({job.issues.length})</summary>
      <ul className="list-disc pl-5">{job.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul></details>}
  </div>;
  const designForm = (mode: SlideTemplateAiDesignMode) => <form onSubmit={event => { event.preventDefault(); void designWithAi(mode); }} className="space-y-2">
    <label className="flex flex-col gap-1 text-sm font-semibold">{mode === "create" ? "Describe la estética de la plantilla" : "Instrucción para rediseñar"}
      <textarea value={prompt} disabled={busy} maxLength={12_000} onChange={event => setPrompt(event.target.value)} rows={mode === "create" ? 6 : 4}
        placeholder={mode === "create"
          ? "Ej. Editorial oscuro con tipografía serif, acentos dorados, mucho espacio negativo y líneas finas. Para cursos de liderazgo."
          : "Ej. Cambia a una paleta pastel con formas orgánicas y una portada a sangre."}
        className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-2 font-normal" /></label>
    <button disabled={busy || !prompt.trim() || !title.trim()} className="w-full rounded-lg bg-[var(--engine-action)] px-3 py-2 font-bold text-[var(--engine-on-action)] disabled:opacity-50">
      {mode === "create" ? "Diseñar con IA" : "Rediseñar con IA"}</button>
    <p className="text-xs">La IA genera el HTML completo con la paleta, tipografía y composición que describas. El resultado pasa por el mismo saneamiento y validación que una plantilla importada; las fuentes son del sistema.</p>
  </form>;
  return <main className="space-y-4 p-4 text-[var(--engine-text)]">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold">{generatedMode ? "Diseñar plantilla con IA" : "Crear plantilla desde una base importada"}</h1>
        <p className="mt-1 text-sm">{generatedMode ? "Describe la estética y la IA diseña una familia de diapositivas nueva." : "Edita textos, estilos y diseños con IA. Cada plantilla se guarda de forma independiente."}</p></div>
      <Link href={`${adminBasePath}/templates`} className="rounded-lg border border-[var(--engine-border)] px-3 py-2">Biblioteca de plantillas</Link>
    </header>
    {missingSource && <p role="alert">Selecciona una base importada desde la biblioteca.</p>}
    {operation && <p role="status">{operation}</p>}{error && <p role="alert" className="rounded-lg border border-red-400 p-3 text-red-700 dark:text-red-300">{error}</p>}
    {status && <p role="status" className="rounded-lg border border-[var(--engine-accent)] p-3">{status}</p>}
    {jobNotice}
    {generatedMode && !view && <section className="max-w-3xl space-y-3 rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] p-4">
      <label className="flex flex-col gap-1 text-sm font-semibold">Nombre de la plantilla
        <input value={title} maxLength={120} disabled={busy} onChange={event => setTitle(event.target.value)} className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-2" />
      </label>
      {designForm("create")}
    </section>}
    {view && layout && <>
      <div className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] p-3">
        <p className="text-sm">{view.base
          ? <>Base: <strong>{view.base.title}</strong> · {view.design.layouts.length} diseños disponibles. La fuente no se modifica.</>
          : <>Diseñada con IA · revisión {view.generated?.revision ?? 1} · {view.design.layouts.length} diseños. {view.generated?.summary}</>}</p>
        <label className="mt-3 flex flex-col gap-1 text-sm font-semibold">{view.base ? "Nombre de la nueva plantilla" : "Nombre de la plantilla"}
          <input value={title} maxLength={120} disabled={busy} onChange={event => setTitle(event.target.value)} className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-2" />
        </label>
      </div>
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <div className="min-w-0 space-y-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">Diseño para revisar
            <EngineSelect
              aria-label="Diseño para revisar"
              disabled={busy}
              value={String(active)}
              onValueChange={(nextValue) => setActive(Number(nextValue))}
              options={view.design.layouts.map((item, index) => ({
                value: String(index),
                label: `${index + 1}. ${item.label}`,
              }))}
            />
          </label>
          <ImportedSlidePreview html={view.previews[active]} assets={view.design.assets} title={`Diseño de ${layout.label}`} />
          <p className="text-xs">Vista HTML real · diseño estático. La edición no ejecuta scripts.</p>
          <fieldset className="rounded-lg border border-[var(--engine-border)] p-3"><legend className="px-1 font-semibold">Diseños de la plantilla</legend>
            <p className="mb-2 text-xs">Puedes elegir uno para una plantilla individual. Al guardar, solo se incluyen los seleccionados.</p>
            {view.design.layouts.map(item => <label key={item.id} className="flex items-start gap-2 py-1 text-sm">
              <input type="checkbox" disabled={busy} checked={selected.includes(item.id)} onChange={event => setSelected(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} />{item.label}
            </label>)}
          </fieldset>
        </div>
        <aside className="min-w-0 space-y-3 rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] p-4">
          {view.generated && <><h2 className="font-bold">Rediseñar con IA</h2>{designForm("rewrite")}</>}
          <h2 className="font-bold">{view.generated ? "Ajustar textos y estilos con IA" : "Editar esta plantilla con IA"}</h2>
          <p className="text-sm">Describe cambios de texto, campos reutilizables, colores o composición. {view.base ? "Para retirar contexto anterior, indica qué fechas, nombres o pies deben vaciarse. Los gráficos y sus cifras requieren revisión." : "Este ajuste no reescribe el HTML: cambia textos, roles y añade CSS."}</p>
          <div className="max-h-72 space-y-2 overflow-y-auto" aria-label="Historial de revisiones">{messages.map((message, index) => <p key={message.id ?? index} className="rounded-lg bg-[var(--engine-canvas)] p-2 text-sm"><strong>{message.role === "USER" ? "Tú" : "Sistema"}: </strong>{message.content_redacted}</p>)}</div>
          <form onSubmit={event => { event.preventDefault(); void revise(true, false); }} className="space-y-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">Instrucción para la IA<textarea value={prompt} disabled={busy} maxLength={12_000} onChange={event => setPrompt(event.target.value)} rows={5}
              placeholder="Ej. Crea una variante para cursos de liderazgo: cambia la portada, conserva las fuentes y vacía las fechas y el nombre del cliente anterior."
              className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-2 font-normal" /></label>
            <button disabled={busy || !prompt.trim() || !selected.length || !title.trim()} className="w-full rounded-lg bg-[var(--engine-action)] px-3 py-2 font-bold text-[var(--engine-on-action)] disabled:opacity-50">Aplicar cambios con IA</button>
          </form>
          <button type="button" disabled={busy || !selected.length || !title.trim()} onClick={() => void revise(false, true)} className="w-full rounded-lg bg-[var(--engine-action)] px-3 py-2 font-bold text-[var(--engine-on-action)] disabled:opacity-50">{view.base ? "Guardar como plantilla nueva" : "Guardar en la biblioteca"}</button>
          {latestRun && conversationId && <a className="block text-center underline" href={`/api/admin/remotion/bundle-agent/conversations/${conversationId}/runs/${latestRun.id}/download`}>Descargar plantilla guardada</a>}
        </aside>
      </section>
    </>}
  </main>;
}
