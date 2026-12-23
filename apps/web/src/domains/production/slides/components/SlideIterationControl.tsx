"use client";

import { useId, useRef, useState } from "react";

export function SlideIterationControl({ disabled = false, onIterate, description }: {
  disabled?: boolean;
  onIterate: (instructions: string) => Promise<unknown>;
  description?: string;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  async function iterate() {
    if (disabled || submitting.current || !instructions.trim()) return;
    submitting.current = true; setBusy(true); setError(""); setSent(false);
    try {
      const result = await onIterate(instructions.trim());
      if (result === false) throw new Error("No se pudo generar la iteración. Revisa el diagnóstico e inténtalo de nuevo.");
      setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo iniciar la iteración.");
    } finally { submitting.current = false; setBusy(false); }
  }
  return <details className="my-3 rounded-lg border border-current/20 p-3">
    <summary className="cursor-pointer font-medium">Iterar diapositivas</summary>
    <p className="my-2 text-sm">{description || "Describe los cambios para generar una nueva versión. La versión actual se conserva si la generación falla."}</p>
    <label className="block text-sm" htmlFor={id}>Indicaciones para la iteración</label>
    <textarea id={id} value={instructions} maxLength={2000} rows={3} disabled={disabled || busy}
      placeholder="Por ejemplo: explica mejor la comparación, conserva las cifras y usa títulos más claros."
      className="my-2 w-full rounded border border-current/30 bg-transparent p-2 text-sm"
      onChange={event => { setInstructions(event.target.value); setSent(false); }} />
    <button type="button" disabled={disabled || busy || !instructions.trim()}
      className="rounded border border-current/30 px-3 py-2 text-sm disabled:opacity-50" onClick={() => void iterate()}>
      {busy ? "Generando iteración…" : "Generar iteración"}
    </button>
    {sent && <p role="status">Iteración solicitada. Revisa el resultado y su diagnóstico al finalizar.</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
