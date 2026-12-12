"use client";

import { useState } from "react";
import { z } from "zod";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import styles from "./delivery-ui.module.css";

const previewSchema = z.object({
  sourceRevision: z.number().int().positive(), sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  academyPlanMatches: z.boolean(), sessions: z.array(z.object({ title: z.string(), minutes: z.number() })),
  pendingPlans: z.number(), pendingMaterials: z.number(),
});

export function DeliveryRestorePanel({ controller }: { controller: CourseDeliveryController }) {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<z.infer<typeof previewSchema> | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const snapshot = controller.snapshot;
  if (!snapshot?.canReview || snapshot.workspace.document.config.mode !== "HYBRID") return null;
  const revision = Number(source);
  const valid = Number.isSafeInteger(revision) && revision > 0 && revision < snapshot.workspace.revision;
  async function inspect() {
    setError(""); setPreview(null); setConfirmed(false);
    try { setPreview(previewSchema.parse(await controller.command({ action: "PREVIEW_RESTORE", sourceRevision: revision }))); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo consultar la revisión."); }
  }
  return <details className={styles.session}>
    <summary>Recuperar un diseño anterior aprobado</summary>
    <div className={styles.sessionBody}>
      <p>Recupera el recorrido, la conducción y los materiales de sesión como borrador. Las ediciones ya programadas conservan su preparación.</p>
      <label className={styles.field}>Revisión anterior
        <input type="number" min="1" max={snapshot.workspace.revision - 1} value={source} disabled={controller.busy}
          onChange={event => { setSource(event.target.value); setPreview(null); setConfirmed(false); }} />
      </label>
      <button type="button" disabled={!valid || controller.busy} onClick={() => void inspect()}>Previsualizar revisión</button>
      {preview && <div>
        <p>Revisión {preview.sourceRevision}: {preview.sessions.length} sesiones.</p>
        <ul>{preview.sessions.map((session, index) => <li key={index}>{session.title} · {session.minutes} min</li>)}</ul>
        <p>{preview.pendingPlans} planes y {preview.pendingMaterials} materiales de sesión requieren actualizar sus dependencias.</p>
        <p>{preview.academyPlanMatches ? "El plan de Academy coincide con el que respaldó esta revisión." : "El plan de Academy cambió. Debe reconciliarse y validarse por separado; no se sustituye con esta recuperación."}</p>
        <label><input type="checkbox" checked={confirmed} disabled={controller.busy} onChange={event => setConfirmed(event.target.checked)} />
          Recuperar este diseño como borrador y retirar sus aprobaciones para revisarlo de nuevo.</label>
        <button type="button" disabled={!confirmed || controller.busy} onClick={() => {
          setError("");
          void controller.command({ action: "RESTORE_DRAFT", sourceRevision: preview.sourceRevision, sourceHash: preview.sourceHash })
            .then(() => { setPreview(null); setConfirmed(false); })
            .catch(failure => setError(failure instanceof Error ? failure.message : "No se pudo recuperar el borrador."));
        }}>Recuperar borrador sin regenerar</button>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
