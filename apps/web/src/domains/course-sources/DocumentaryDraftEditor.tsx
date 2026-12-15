"use client";

import { useState } from "react";
import { useUnsavedWarning } from "../../hooks/useUnsavedWarning";
import { useRouter } from "next/navigation";
import { VideoDurationPolicyFields } from "../artifacts/components/VideoDurationPolicyFields";
import { DEFAULT_VIDEO_DURATION_POLICY } from "../video-duration/video-duration-policy";
import { CourseSourceBaseStart } from "./CourseSourceBaseStart";
import { draftEditSchema, draftFieldsSchema, type DraftEdit } from "./course-source.schema";

interface Props {
  artifactId: string;
  title: string;
  retry?: boolean;
  metadata?: Record<string, unknown> | null;
  onStarted: () => void;
}

export function DocumentaryDraftEditor({ artifactId, title, metadata, retry, onStarted }: Props) {
  const router = useRouter();
  const previous = metadata?.original_input as Record<string, unknown> | undefined;
  const [saved, setSaved] = useState<DraftEdit>(() => ({
    title,
    revision: typeof metadata?.draft_revision === "string" ? metadata.draft_revision : null,
    fields: draftFieldsSchema.parse(metadata?.draft_fields ?? {
      description: typeof previous?.description === "string" ? previous.description : "",
      targetAudience: "", expectedResults: "", courseId: "",
      cloudStorageProvider: null, videoDurationPolicy: DEFAULT_VIDEO_DURATION_POLICY,
    }),
  }));
  const [draft, setDraft] = useState(saved);
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useUnsavedWarning(dirty);

  function change(fields: Partial<DraftEdit["fields"]>) {
    setDraft(current => ({ ...current, fields: { ...current.fields, ...fields } }));
  }

  async function save() {
    const parsed = draftEditSchema.safeParse(draft);
    if (!parsed.success) {
      setError("Comprueba el título y los ajustes de duración.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/artifacts/" + artifactId + "/draft", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      if (!response.ok || !result.revision) {
        setError(result.message || "No se pudo guardar el borrador.");
        return;
      }
      const next = { ...parsed.data, revision: result.revision };
      setSaved(next);
      setDraft(next);
      router.refresh();
    } catch {
      setError("No se confirmó el guardado. Comprueba la ficha antes de reintentar.");
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = "mt-1 block w-full rounded-md border border-[var(--engine-border)] bg-transparent p-2";
  return <section className="my-5 space-y-4 rounded-xl border border-[var(--engine-border)] p-5">
    <h2 className="text-lg font-semibold">Borrador del curso</h2>
    <fieldset disabled={busy || starting} className="space-y-4 text-sm">
      <label className="block">Título del curso
        <input className={inputStyle} maxLength={300} value={draft.title}
          onChange={event => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <label className="block">Descripción y propósito del curso
        <textarea className={inputStyle} rows={4} maxLength={3000} value={draft.fields.description}
          onChange={event => change({ description: event.target.value })} />
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <label>Público objetivo
          <input className={inputStyle} maxLength={2000} value={draft.fields.targetAudience}
            onChange={event => change({ targetAudience: event.target.value })} />
        </label>
        <label>Resultados esperados
          <input className={inputStyle} maxLength={2000} value={draft.fields.expectedResults}
            onChange={event => change({ expectedResults: event.target.value })} />
        </label>
      </div>
      <details>
        <summary className="cursor-pointer">Configuración avanzada</summary>
        <label className="my-3 block">ID del curso (opcional)
          <input className={inputStyle} maxLength={300} value={draft.fields.courseId}
            onChange={event => change({ courseId: event.target.value })} />
        </label>
        {draft.fields.cloudStorageProvider && <p>Almacenamiento seleccionado · {draft.fields.cloudStorageProvider === "google_drive" ? "Google Drive" : "OneDrive"}</p>}
        <VideoDurationPolicyFields value={draft.fields.videoDurationPolicy} onChange={videoDurationPolicy => change({ videoDurationPolicy })} />
      </details>
      <button type="button" className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-60"
        disabled={!dirty || !draft.title.trim()} onClick={() => void save()}>
        {busy ? "Guardando…" : "Guardar cambios sin IA"}
      </button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <p role="status" className="text-sm">{dirty ? "Guarda tus cambios antes de generar Base." : "Borrador guardado. Puedes retomarlo desde la lista de cursos."}</p>
    {!dirty && !saved.fields.description.trim() && <p>Escribe y guarda el propósito del curso para habilitar la generación de Base.</p>}
    {!dirty && <CourseSourceBaseStart retry={retry} artifactId={artifactId} onStarted={onStarted}
      draft={{ onBusy: setStarting, revision: saved.revision, description: saved.fields.description }} />}
  </section>;
}
