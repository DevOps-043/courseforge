"use client";

import { useState } from "react";
import { useUnsavedWarning } from "@/hooks/useUnsavedWarning";
import { createDefaultVideoDurationPolicy, VideoDurationPolicyFields } from "../artifacts/components/VideoDurationPolicyFields";
import { CourseSourceBaseStart } from "./CourseSourceBaseStart";
import { CourseSourceLibrary } from "./CourseSourceLibrary";
import { saveDocumentDraft } from "./save-draft.action";
import type { DraftFields } from "./course-source.schema";

const labels = {
  title: "Título", description: "Propósito del curso", targetAudience: "Público objetivo",
  expectedResults: "Resultados esperados", courseId: "ID de referencia del curso",
};

export function DocumentDraftEditor({ id, title, initial, revision, liveOnly, onStarted }: {
  id: string; title: string; initial?: Partial<DraftFields>; revision?: string; liveOnly: boolean; onStarted: () => void;
}) {
  const [saved, setSaved] = useState<DraftFields>(() => ({
    title, description: "", targetAudience: "", expectedResults: "", courseId: "",
    cloudStorageProvider: null, videoDurationPolicy: createDefaultVideoDurationPolicy(), ...initial,
  }));
  const [fields, setFields] = useState(saved);
  const [version, setVersion] = useState(revision ?? null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify(saved) !== JSON.stringify(fields);
  useUnsavedWarning(dirty);
  function change(patch: Partial<DraftFields>) {
    setNotice("");
    setFields(current => ({ ...current, ...patch }));
  }
  async function save() {
    setBusy(true);
    try {
      const result = await saveDocumentDraft({ id, revision: version, fields });
      if (!result.revision) return setNotice(result.error || "No se pudo guardar.");
      setVersion(result.revision);
      setSaved(fields);
      setNotice("Borrador guardado.");
    } catch { setNotice("No se pudo confirmar el guardado. Comprueba la conexión."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-5">
    <fieldset disabled={busy} className="space-y-3 rounded-xl border p-5">
      <legend className="text-lg font-bold">Borrador editable · Sin generar</legend>
      {Object.entries(labels).map(([key, label]) => <label key={key} className="block text-sm font-medium">{label}
        <textarea rows={key === "title" || key === "courseId" ? 1 : 3}
          className="mt-1 block w-full rounded-lg border bg-transparent p-2"
          maxLength={key === "title" || key === "courseId" ? 300 : 3000}
          value={fields[key as keyof typeof labels]} onChange={event => change({ [key]: event.target.value })} />
      </label>)}
      {!liveOnly && <details><summary>Duración de los videos</summary>
        <VideoDurationPolicyFields value={fields.videoDurationPolicy} onChange={videoDurationPolicy => change({ videoDurationPolicy })} />
      </details>}
      <button type="button" disabled={!dirty || !fields.title.trim()} onClick={save}
        className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50">{busy ? "Guardando…" : "Guardar cambios sin IA"}</button>
      <p role="status">{notice || (dirty ? "Guarda los cambios antes de generar." : "Borrador guardado.")}</p>
    </fieldset>
    <CourseSourceLibrary artifactId={id} />
    {!dirty && <CourseSourceBaseStart key={version} artifactId={id} initialDescription={saved.description} readOnly onStarted={onStarted} />}
  </section>;
}
