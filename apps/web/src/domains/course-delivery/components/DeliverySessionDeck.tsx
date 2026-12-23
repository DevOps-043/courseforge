"use client";

import { useCallback, useEffect, useState } from "react";
import type { SessionDeckOptions, SessionDeckResult } from "../services/delivery-deck";
import styles from "./delivery-ui.module.css";
import { SlideIterationControl } from "../../production/slides/components/SlideIterationControl";
import { useSlideTemplateLibrary } from "../../production/slides/components/slide-template-library.client";
import type { SlideTemplateLibraryItem } from "../../production/slides/slide-template-library.actions";

const VISUALS_POLL_MS = 5_000;
const DEFAULT_OPTIONS: SessionDeckOptions = { slideTemplateRunId: null, generateVisuals: true };

export function DeliverySessionDeck({ artifactId, sessionId, revision, approved, onIterate, iterationBusy = false }: {
  artifactId: string; sessionId: string; revision: number; approved: boolean;
  onIterate?: (instructions: string) => Promise<unknown>; iterationBusy?: boolean;
}) {
  const [deck, setDeck] = useState<SessionDeckResult | null>(null);
  const [busy, setBusy] = useState(approved);
  const [error, setError] = useState("");
  // Sin elección explícita, se proponen las opciones del deck guardado.
  const [choice, setChoice] = useState<SessionDeckOptions | null>(null);
  const [previous, setPrevious] = useState<SessionDeckOptions | null>(null);
  const options = choice ?? deck?.options ?? previous ?? DEFAULT_OPTIONS;
  const library = useSlideTemplateLibrary(approved);
  const endpoint = `/api/artifacts/${artifactId}/delivery/sessions/${sessionId}/deck`;
  const read = useCallback((signal: AbortSignal) => fetch(endpoint, { cache: "no-store", signal }).then(async response => {
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "No se pudo consultar la presentación.");
    return result as { deck: SessionDeckResult | null; previousOptions?: SessionDeckOptions | null };
  }), [endpoint]);
  useEffect(() => {
    const controller = new AbortController();
    if (!approved) return () => controller.abort();
    void read(AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(result => {
      if (controller.signal.aborted) return;
      setDeck(result.deck);
      setPrevious(result.previousOptions ?? null);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error && failure.name !== "TimeoutError" ? failure.message : "La consulta tardó demasiado. Reintenta para recuperar la presentación."); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [read, revision, approved]);
  // El ajuste a la plantilla y las imágenes ocurren en segundo plano; se consulta hasta que terminen.
  const pending = deck?.visuals.status === "PENDING" || deck?.status === "PREPARING";
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void read(AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
        .then(result => { if (!controller.signal.aborted && result.deck) setDeck(result.deck); })
        .catch(() => undefined);
    }, VISUALS_POLL_MS);
    return () => { clearInterval(timer); controller.abort(); };
  }, [pending, read]);
  async function generate() {
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, ...options }), signal: AbortSignal.timeout(30_000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "No se pudo producir la presentación.");
      setDeck(result.deck);
      setChoice(null);
    } catch (failure) { setError(failure instanceof Error && failure.name !== "TimeoutError" ? failure.message : "La confirmación tardó demasiado. Reintenta para consultar la misma presentación."); }
    finally { setBusy(false); }
  }
  return <DeliverySessionDeckView approved={approved} busy={busy} error={error} deck={deck} endpoint={endpoint}
    onGenerate={() => void generate()} onIterate={onIterate} iterationBusy={iterationBusy}
    options={options} onOptionsChange={setChoice} templates={library.templates}
    templatesLoading={library.loading} templatesError={library.error} />;
}

function sameOptions(left: SessionDeckOptions, right: SessionDeckOptions) {
  return left.slideTemplateRunId === right.slideTemplateRunId && left.generateVisuals === right.generateVisuals;
}

function fitMessage(deck: SessionDeckResult) {
  const fit = deck.fit;
  if (!fit) return "";
  if (fit.status === "PENDING") return `Ajustando con IA ${fit.slides} ${fit.slides === 1 ? "diapositiva" : "diapositivas"} a los campos de la plantilla…`;
  if (fit.status === "DONE") return fit.rewritten ? `Se ajustaron con IA ${fit.rewritten} ${fit.rewritten === 1 ? "diapositiva" : "diapositivas"} a la plantilla.` : "";
  return "El texto no cabe en la plantilla seleccionada. Elige otra plantilla, ajusta los materiales o vuelve a producir para reintentar.";
}

function visualsMessage(deck: SessionDeckResult) {
  const visuals = deck.visuals;
  switch (visuals.status) {
    case "PENDING": return `Generando ${visuals.planned} ${visuals.planned === 1 ? "imagen" : "imágenes"} en segundo plano…`;
    case "READY": return `${visuals.ready} ${visuals.ready === 1 ? "imagen generada" : "imágenes generadas"}.`;
    case "PARTIAL": return `${visuals.ready} imagen(es) generada(s). ${visuals.message || ""}`;
    case "FAILED": case "SKIPPED": return visuals.message || "No se generaron imágenes.";
    default: return deck.options.generateVisuals ? "Esta presentación no tiene diapositivas con espacio para imágenes." : "";
  }
}

export function DeliverySessionDeckView({ approved, busy, error, deck, endpoint, onGenerate, onIterate, iterationBusy = false,
  options = DEFAULT_OPTIONS, onOptionsChange, templates = [], templatesLoading = false, templatesError = "" }: {
  approved: boolean; busy: boolean; error: string; deck: SessionDeckResult | null; endpoint: string; onGenerate: () => void;
  onIterate?: (instructions: string) => Promise<unknown>; iterationBusy?: boolean;
  options?: SessionDeckOptions; onOptionsChange?: (options: SessionDeckOptions) => void;
  templates?: SlideTemplateLibraryItem[]; templatesLoading?: boolean; templatesError?: string;
}) {
  const unchanged = Boolean(deck && sameOptions(deck.options, options) && deck.visuals.status !== "FAILED" && deck.fit?.status !== "FAILED");
  const slideCount = deck?.qa?.summary.slideCount ?? deck?.fit?.slides ?? 0;
  const selectedMissing = options.slideTemplateRunId && !templatesLoading && !templates.some(template => template.id === options.slideTemplateRunId);
  return <section aria-label="Deck de la sesión" className={styles.previewSection}>
    <h4>Presentación de la sesión</h4>
    {!approved && <p>Aprueba los materiales vigentes en Materiales para producir la presentación.</p>}
    {approved && !deck && <p>El contenido ya está preparado. Falta producir su deck visual.</p>}
    {approved && <fieldset disabled={busy}>
      <legend>Diseño de la presentación</legend>
      <label>Plantilla{" "}
        <select value={options.slideTemplateRunId ?? ""}
          onChange={event => onOptionsChange?.({ ...options, slideTemplateRunId: event.target.value || null })}>
          <option value="">{templatesLoading ? "Cargando plantillas…" : "Base SofLIA"}</option>
          {selectedMissing && <option value={options.slideTemplateRunId!}>{deck?.templateTitle || "Plantilla guardada"}</option>}
          {templates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}
        </select>
      </label>{" "}
      <label>
        <input type="checkbox" checked={options.generateVisuals}
          onChange={event => onOptionsChange?.({ ...options, generateVisuals: event.target.checked })} />{" "}
        Generar imágenes con IA
      </label>
      {templatesError && <p>{templatesError}</p>}
    </fieldset>}
    {approved && <button type="button" disabled={busy || unchanged} onClick={onGenerate}>
      {busy ? "Consultando presentación…" : unchanged ? "Deck guardado" : deck ? "Volver a producir con estas opciones" : "Producir presentación"}
    </button>}
    {error && <p role="alert">{error}</p>}
    {approved && onIterate && <SlideIterationControl disabled={busy || iterationBusy} onIterate={onIterate}
      description="Mejora solo las diapositivas de esta sesión. Revisa y aprueba nuevamente los materiales al terminar. Si falla, se conserva el contenido anterior." />}
    {approved && deck && <>
      <p role="status">{deck.qa
        ? <>{slideCount} {slideCount === 1 ? "diapositiva" : "diapositivas"} · {deck.templateTitle || "Base SofLIA"} · QA: {deck.qa.status}{deck.status === "QA_FAILED" ? " · Corrige el contenido en Materiales antes de continuar." : " · Presentación producida"}</>
        : <>{deck.templateTitle || "Base SofLIA"} · {deck.status === "PREPARING" ? "Preparando presentación" : "Presentación no producida"}</>}</p>
      {fitMessage(deck) && <p>{fitMessage(deck)}</p>}
      {deck.fit?.status === "FAILED" && deck.fit.messages?.length ? <details><summary>Diapositivas que no caben ({deck.fit.messages.length})</summary>
        <ul>{deck.fit.messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
      </details> : null}
      {deck.qa && visualsMessage(deck) && <p>{visualsMessage(deck)}</p>}
      {deck.qa && deck.qa.findings.length > 0 && <details><summary>Diagnóstico de QA ({deck.qa.findings.length})</summary>
        <ul>{deck.qa.findings.map((finding, index) => <li key={index}>{finding.severity === "error" ? "Error" : "Advertencia"}{finding.slideId ? ` · ${finding.slideId}` : ""}: {finding.message}</li>)}</ul>
      </details>}
      {deck.status === "READY" && <>
        <iframe key={`${deck.id}-${deck.visuals.status}-${deck.fit?.status ?? ""}`} title="Presentación visual de la sesión" src={`${endpoint}?preview=1&v=${deck.id}-${deck.visuals.status}-${deck.fit?.status ?? ""}`}
          sandbox="allow-scripts" className={styles.deckFrame} />
        <a className={styles.exportDownload} href={`${endpoint}?download=1`}>Descargar presentación HTML</a>
      </>}
    </>}
  </section>;
}
