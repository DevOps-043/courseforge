"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FieldHelp } from "@/components/ui/FieldHelp";
import type { DraftFields } from "./course-source.schema";
import type { DeliveryConfig } from "../course-delivery/types/delivery.schemas";

export function CourseSourceDraft({ basePath = "/admin", fields, disabled, onBusy, deliveryConfig, onCreated }: {
  fields: DraftFields; basePath?: string; disabled: boolean; onBusy: (busy: boolean) => void; deliveryConfig?: DeliveryConfig; onCreated?: (artifactId: string) => void;
}) {
  const { title } = fields;
  const router = useRouter();
  const [artifactId, setArtifactId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  async function createDraft() {
    if (disabled || busy) return;
    onBusy(true); setBusy(true); setError(""); key.current ||= crypto.randomUUID();
    try {
      const response = await fetch("/api/artifacts/drafts", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, fields, deliveryConfig: deliveryConfig?.mode === "NEXUS" ? { mode: "NEXUS" } : deliveryConfig, idempotencyKey: key.current }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.message);
      setArtifactId(result.artifactId);
      onCreated?.(result.artifactId);
      router.push(`${basePath}/artifacts/${result.artifactId}`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo crear el borrador."); }
    finally { onBusy(false); setBusy(false); }
  }
  return <details className="my-4 rounded-xl border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-4">
    <summary className="cursor-pointer font-semibold">Guardar borrador sin IA</summary>
    <div className="flex items-start justify-between gap-3"><p className="my-2 text-sm">Guarda los datos del curso y abre el borrador para cargar archivos. La generación con IA se inicia por separado.</p>
      <FieldHelp label="Preparar documentos" description="Conserva los datos del formulario. Para generar la base desde este borrador tendrás que procesar al menos un documento." /></div>
    {!artifactId ? <div><p className="mb-3 text-sm text-[var(--engine-text-muted)]">{title.trim() ? `Se utilizará el título: ${title}` : "Escribe el título del curso en el formulario para preparar tus documentos."}</p>
      <button type="button" disabled={disabled || busy || !title.trim()} onClick={() => void createDraft()} className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] px-4 py-2 text-sm disabled:opacity-50">{busy ? "Guardando borrador…" : "Crear borrador sin IA"}</button></div>
      : <a className="underline" href={`${basePath}/artifacts/${artifactId}`}>Abrir borrador guardado</a>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
