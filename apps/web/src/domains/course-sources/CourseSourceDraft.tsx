"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FieldHelp } from "@/components/ui/FieldHelp";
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
      setArtifactId(result.artifactId);
      onCreated?.(result.artifactId);
      router.replace(basePath + "/artifacts/" + result.artifactId);
    } catch (failure) { setError(failure instanceof Error && failure.name === "Error" ? failure.message : "No se confirmó el guardado. Reintenta sin cambiar los datos para recuperar el mismo borrador."); }
    finally { onBusy(false); setBusy(false); }
  }
  return <details className="my-4 rounded-xl border border-[var(--engine-border)] bg-[var(--engine-canvas)] p-4">
    <summary className="cursor-pointer font-semibold">Preparar documentos antes de generar</summary>
    <div className="flex items-start justify-between gap-3"><p className="my-2 text-sm">Guarda un borrador y carga tus archivos sin iniciar IA. Elige la política y procesa los documentos antes de generar la base del curso.</p>
      <FieldHelp label="Preparar documentos" description="Crea un borrador con los datos y la modalidad del formulario para cargar y revisar documentos antes de iniciar IA. Continúa desde ese borrador para trabajar sobre el mismo curso." /></div>
    {!artifactId ? <div><p className="mb-3 text-sm text-[var(--engine-text-muted)]">{title.trim() ? `Se utilizará el título: ${title}` : "Escribe el título del curso en el formulario para preparar tus documentos."}</p>
      <button type="button" disabled={disabled || busy || !title.trim()} onClick={() => void createDraft()} className="rounded-lg border border-[var(--engine-border)] bg-[var(--engine-surface-solid)] px-4 py-2 text-sm disabled:opacity-50">{busy ? "Guardando borrador…" : "Crear borrador sin IA"}</button></div>
      : <p role="status">Borrador guardado. <a className="underline" href={basePath + "/artifacts/" + artifactId}>Abrir borrador</a></p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
