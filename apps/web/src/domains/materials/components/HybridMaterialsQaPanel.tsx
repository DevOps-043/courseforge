"use client";

import { AlertTriangle, BadgeCheck, CheckCircle2, CircleDashed, Clock, GraduationCap, Loader2, Radio, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import styles from "./hybrid-qa-panel.module.css";
import type { CourseDeliveryController } from "../../course-delivery/hooks/useCourseDelivery";
import type { useMaterials } from "../hooks/useMaterials";

export function HybridMaterialsQaPanel({ delivery, academy }: {
  delivery: CourseDeliveryController; academy: ReturnType<typeof useMaterials>;
}) {
  const pending = useRef(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState("");
  const snapshot = delivery.snapshot;
  if (!snapshot) return null;
  const document = snapshot.workspace.document;
  const hubReady = document.agenda.length > 0 && document.agenda.every(session =>
    Boolean(document.materials[session.id]?.documents) && !document.staleMaterials.includes(session.id));
  const lessons = academy.materials?.lessons || [];
  const academyReady = academy.isApproved || Boolean(academy.isReadyForQA && lessons.length &&
    lessons.every(lesson => lesson.state === "APPROVABLE"));
  const status = snapshot.run?.status;
  const hubBlocker = status === "FAILED" ? "Hub terminó con errores. Revisa las sesiones afectadas y reanuda las pendientes si está disponible. Para iniciar otra generación, cancela la ejecución fallida."
    : status === "PAUSED" ? "Hub está en pausa. Reanuda o cancela la ejecución pendiente."
    : status === "QUEUED" ? "La solicitud de Hub está en cola."
    : status === "RUNNING" ? "Hub está generando materiales." : "";
  const blockers = [
    !snapshot.readiness.planReady ? "Aprueba el plan completo y vigente antes de revisar materiales." : "",
    !hubReady ? "Hub: completa o actualiza los materiales y documentos de las sesiones." : "",
    academy.loading ? "Academy: consultando el estado de QA." : !academyReady ? "Academy: valida las lecciones y envíalas a QA desde su apartado." : "",
    hubBlocker,
    academy.isGenerating || academy.isValidating || academy.isStartingGeneration ? "Academy está procesando las lecciones." : "",
  ].filter(Boolean);
  async function approve() {
    if (pending.current) return;
    pending.current = true; setReviewing(true); setError("");
    try {
      await delivery.command({ action: "APPROVE", operation: "MATERIALS" });
      await academy.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo confirmar la revisión. Actualiza el estado antes de reintentar.");
      // Academy puede haberse aprobado antes de un conflicto al confirmar Hub.
      await Promise.allSettled([delivery.refresh(), academy.refresh()]);
    } finally { pending.current = false; setReviewing(false); }
  }
  const approved = snapshot.readiness.materialsReady;
  const destinations = [
    { key: "hub", label: "Síncronos · Hub", icon: <Radio size={18} aria-hidden="true" />,
      tone: approved ? "ready" : hubReady ? "ready" : "warning",
      status: approved ? "QA aprobado" : hubReady ? "Materiales generados, listos para revisar" : "Materiales pendientes de completar o actualizar" },
    { key: "academy", label: "Asíncronos · Academy", icon: <GraduationCap size={18} aria-hidden="true" />,
      tone: academy.isApproved || academyReady ? "ready" : "warning",
      status: academy.isApproved ? "QA aprobado" : academyReady ? "Listo para revisión QA" : "Validación o envío a QA pendiente" },
  ];
  const overall = approved ? { tone: "ready", label: "Aprobado", icon: <CheckCircle2 size={14} aria-hidden="true" /> }
    : blockers.length ? { tone: "warning", label: `${blockers.length} ${blockers.length === 1 ? "pendiente" : "pendientes"}`, icon: <Clock size={14} aria-hidden="true" /> }
      : { tone: "ready", label: "Listo para aprobar", icon: <CheckCircle2 size={14} aria-hidden="true" /> };
  return <section aria-label="Revisión QA del curso híbrido" className={styles.panel}>
    <header className={styles.header}>
      <span className={styles.badge}><ShieldCheck size={22} aria-hidden="true" /></span>
      <div className={styles.heading}>
        <p className={styles.eyebrow}>Control de calidad</p>
        <h3 className={styles.title}>Revisión QA de materiales</h3>
        <p className={styles.subtitle}>Revisa el contenido de Hub y Academy antes de aprobar el curso. La generación completa no equivale a aprobación.</p>
      </div>
      <span className={styles.pill} data-tone={overall.tone}>{overall.icon}{overall.label}</span>
    </header>
    <div className={styles.destinations}>
      {destinations.map(item => <div key={item.key} className={styles.destination} data-tone={item.tone}>
        <span className={styles.destinationIcon}>{item.icon}</span>
        <div className={styles.destinationBody}><strong>{item.label}</strong><span>{item.status}</span></div>
      </div>)}
    </div>
    {approved ? <p role="status" className={styles.done}><CheckCircle2 size={18} aria-hidden="true" />Materiales de ambos destinos aprobados y vigentes.</p> : <>
      {blockers.length > 0 && <ul aria-label="Requisitos pendientes de QA" className={styles.checklist}>
        {blockers.map(message => <li key={message}><CircleDashed size={16} aria-hidden="true" />{message}</li>)}
      </ul>}
      <div className={styles.footer}>
        <p className={styles.footerHint}>{snapshot.canReview
          ? blockers.length ? "La aprobación se habilita cuando ambos destinos cumplan los requisitos." : "Confirma la revisión para aprobar Hub y Academy a la vez."
          : "La aprobación requiere un usuario con permiso de revisión de contenido."}</p>
        {snapshot.canReview && <button type="button" className={styles.approve} disabled={reviewing || delivery.busy || blockers.length > 0} onClick={() => void approve()}>
          {reviewing ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <BadgeCheck size={16} aria-hidden="true" />}
          {reviewing ? "Confirmando revisión…" : "Aprobar materiales de Hub y Academy"}
        </button>}
      </div>
    </>}
    {error && <p role="alert" className={styles.alert}><AlertTriangle size={16} aria-hidden="true" />{error}</p>}
  </section>;
}
