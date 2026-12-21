"use client";

import { AlertTriangle, ChevronDown, Eye, History, RotateCcw } from "lucide-react";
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
  return <details className={styles.disclosure}>
    <summary><History size={16} aria-hidden="true" /><span>Recuperar un diseño anterior aprobado</span><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
    <div className={styles.disclosureBody}>
      <p className={styles.hint}>Recupera el recorrido, la conducción y los materiales de sesión como borrador. Las ediciones ya programadas conservan su preparación.</p>
      <div className={styles.inlineForm}>
        <label className={styles.formField}><span>Revisión anterior (1 a {snapshot.workspace.revision - 1})</span>
          <input className={styles.control} type="number" inputMode="numeric" placeholder="Ej. 12" min="1" max={snapshot.workspace.revision - 1} value={source} disabled={controller.busy}
            onChange={event => { setSource(event.target.value); setPreview(null); setConfirmed(false); }} />
        </label>
        <button type="button" className={styles.button} disabled={!valid || controller.busy} onClick={() => void inspect()}>
          <Eye size={16} aria-hidden="true" />Previsualizar revisión</button>
      </div>
      {preview && <div className={styles.previewCard}>
        <div className={styles.previewCardHeader}><h4>Revisión {preview.sourceRevision}</h4>
          <span className={styles.pill}>{preview.sessions.length} sesiones</span></div>
        <ul>{preview.sessions.map((session, index) => <li key={index}>{session.title} · {session.minutes} min</li>)}</ul>
        <p>{preview.pendingPlans} planes y {preview.pendingMaterials} materiales de sesión requieren actualizar sus dependencias.</p>
        <p>{preview.academyPlanMatches ? "El plan de Academy coincide con el que respaldó esta revisión." : "El plan de Academy cambió. Debe reconciliarse y validarse por separado; no se sustituye con esta recuperación."}</p>
        <label className={styles.toggleField}><input type="checkbox" checked={confirmed} disabled={controller.busy} onChange={event => setConfirmed(event.target.checked)} />
          Recuperar este diseño como borrador y retirar sus aprobaciones para revisarlo de nuevo.</label>
        <div><button type="button" className={styles.button} data-variant="primary" disabled={!confirmed || controller.busy} onClick={() => {
          setError("");
          void controller.command({ action: "RESTORE_DRAFT", sourceRevision: preview.sourceRevision, sourceHash: preview.sourceHash })
            .then(() => { setPreview(null); setConfirmed(false); })
            .catch(failure => setError(failure instanceof Error ? failure.message : "No se pudo recuperar el borrador."));
        }}><RotateCcw size={16} aria-hidden="true" />Recuperar borrador sin regenerar</button></div>
      </div>}
      {error && <div role="alert" className={styles.notice} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{error}</p></div>}
    </div>
  </details>;
}
