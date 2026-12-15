"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { draftEditSchema, type DraftEdit } from "./course-source.schema";
import type { DeliveryConfig } from "../course-delivery/types/delivery.schemas";

export function CourseSourceDraft({ basePath = "/admin", title, fields, disabled, onBusy, deliveryConfig, onCreated }: {
  fields: DraftEdit["fields"]; disabled: boolean; onBusy: (value: boolean) => void;
  basePath?: string; title: string; deliveryConfig?: DeliveryConfig; onCreated?: (artifactId: string) => void;
}) {
  const router = useRouter();
  const [artifactId, setArtifactId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  async function createDraft() {
    if (busy || disabled) return;
    if (!draftEditSchema.safeParse({ title, fields, revision: null }).success) {
      setError("Revisa el título (300 caracteres), el público y los resultados (2000 cada uno), el ID (300) y la duración de video.");
      return;
    }
    onBusy(true);
    setBusy(true); setError(""); key.current ||= crypto.randomUUID();
    try {
      const response = await fetch("/api/artifacts/drafts", { method: "POST", signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, fields, deliveryConfig: deliveryConfig?.mode === "NEXUS" ? { mode: "NEXUS" } : deliveryConfig, idempotencyKey: key.current }) });
      const result = await response.json();
      if (!response.ok) {
        if ([400, 403, 413].includes(response.status)) key.current = "";
        throw new Error(result.message);
      }
      if (!result.artifactId) throw new Error("No se confirmó el guardado. Reintenta sin cambiar los datos.");
      setArtifactId(result.artifactId);
      onCreated?.(result.artifactId);
      router.replace(basePath + "/artifacts/" + result.artifactId);
    } catch (failure) { setError(failure instanceof Error && failure.name === "Error" ? failure.message : "No se confirmó el guardado. Reintenta sin cambiar los datos para recuperar el mismo borrador."); }
    finally { onBusy(false); setBusy(false); }
  }
  return <section aria-label="Borrador del curso" className="my-4 rounded-xl border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-4">
    <h2 className="font-semibold">Guardar y añadir documentos</h2>
    <p className="my-2 text-sm">Guarda el borrador y añade tus documentos en la ficha. Nada se genera hasta que pulses «Generar Base».</p>
    {!artifactId ? <div>
      {!title.trim() && <p className="mb-3 text-sm text-[var(--engine-text-muted)]">Escribe un título para guardar el borrador.</p>}
      <button type="button" disabled={disabled || busy || !title.trim()} onClick={() => void createDraft()} className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] px-4 py-2 text-sm disabled:opacity-50">{busy ? "Guardando borrador…" : "Guardar borrador"}</button></div>
      : <p role="status">Borrador guardado. <a className="underline" href={basePath + "/artifacts/" + artifactId}>Abrir borrador</a></p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
