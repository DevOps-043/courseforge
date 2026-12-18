"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { useState } from "react";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import styles from "./delivery-ui.module.css";
import { deliverySessionPreview } from "../lib/delivery-session-preview";
import { DeliveryPreviewSections } from "./DeliveryPreviewSections";
import { DeliveryQuizEditor } from "./DeliveryQuizEditor";
import { sessionQuizzesSchema, type SessionQuiz } from "../types/session-quiz.schemas";
import type { SessionMaterials, SessionPlan } from "../types/delivery.schemas";
import { practiceLengthIssues } from "../lib/delivery-practice-policy";

const LABELS: Record<string, string> = {
  blocks: "Bloques", purpose: "Propósito", minutes: "Minutos", explanation: "Explicación",
  activity: "Actividad o consigna de conducción", criteria: "Criterios", resources: "Recursos",
  nexusLinks: "Conexión con Nexus", timing: "Momento de uso",
  concepts: "Conceptos", title: "Título", example: "Ejemplo desarrollado", misconceptions: "Confusiones frecuentes",
  activities: "Actividades", instructions: "Consigna", template: "Plantilla", answer: "Respuesta razonada",
  preparation: "Preparación del facilitador", understand: "Qué comprender", explain: "Qué explicar",
  conduct: "Qué conducir", deepen: "Dónde profundizar", expand: "Cómo ampliar",
  slides: "Presentación", points: "Ideas visibles", notes: "Notas del facilitador",
  documents: "Documentos de la sesión", instruments: "Instrumentos de evaluación",
  participantCriteria: "Criterios para el participante", expectedAnswer: "Respuesta esperada reservada",
  feedback: "Retroalimentación", criticalErrors: "Errores críticos", retry: "Reglas de reintento",
  contingencies: "Contingencias", situation: "Situación", trigger: "Cuándo activar",
  action: "Acción", timeImpact: "Impacto en tiempos", evidenceImpact: "Impacto en evidencias",
  objectiveLimit: "Cuándo se pierde el objetivo", recordTemplate: "Formato de registro",
  sessionFields: "Campos de sesión", participantFields: "Campos por participante",
  jobAid: "Ayuda de trabajo", followUp: "Refuerzo posterior", absence: "Alternativa por ausencia",
  applicable: "Aplica", reason: "Justificación", content: "Contenido",
};
type EditableValue = string | number | boolean | null | EditableValue[] | { [key: string]: EditableValue };
function ContentFields({ value, onChange, label }: { value: EditableValue; onChange: (next: EditableValue) => void; label: string }) {
  if (Array.isArray(value)) return <details className={styles.fieldGroup}><summary>{label} <span>{value.length} {value.length === 1 ? "elemento" : "elementos"}</span></summary><div className={styles.fieldGrid}>{value.length ? value.map((entry, index) => <ContentFields key={index} label={`${label} ${index + 1}`} value={entry} onChange={next => onChange(value.map((item, position) => position === index ? next : item))} />) : <p>Sin elementos en esta sección.</p>}</div></details>;
  if (value !== null && typeof value === "object") return <fieldset className={styles.fieldGroup}><legend>{label}</legend><div className={styles.fieldGrid}>{Object.entries(value).filter(([key]) => !["id", "sourceRefs", "lessonId", "activityId", "blockId"].includes(key)).map(([key, entry]) => <ContentFields key={key} label={LABELS[key] || key} value={entry} onChange={next => onChange({ ...value, [key]: next })} />)}</div></fieldset>;
  if (typeof value === "number") return <label className={styles.field}>{label}<input type="number" min="1" value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
  if (typeof value === "boolean") return <label className={styles.field}><input type="checkbox" checked={value} onChange={event => onChange(event.target.checked)} /> {label}</label>;
  if (typeof value !== "string") return null;
  if (label === "Momento de uso") return <label className={styles.field}>{label}
    <EngineSelect
      aria-label={label}
      className={styles.selectField}
      value={value}
      onValueChange={onChange}
      options={[
        { value: "BEFORE", label: "Antes de la clase" },
        { value: "AFTER", label: "Después de la clase" },
      ]}
    />
  </label>;
  return <label className={styles.field}>{label}<textarea rows={value.length > 180 ? 5 : 2} value={value} onChange={event => onChange(event.target.value)} /></label>;
}
function InstructorMaterialPreview({ controller, sessionId }: { controller: CourseDeliveryController; sessionId: string }) {
  const [expanded, setExpanded] = useState(false);
  const sections = expanded ? deliverySessionPreview(controller.snapshot!.workspace, sessionId, "facilitator") : [];
  return <details className={styles.fieldGroup} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Vista previa del material del instructor</summary>
    {expanded && <div className={styles.previewContent + " mt-3"}>
      {sections.length > 0 ? <>
        <p>Versión guardada de la sesión. Guarda tus cambios para verlos aquí.</p>
        <DeliveryPreviewSections sections={sections} />
      </> : <p role="status">Falta el plan guardado para mostrar la guía del instructor.</p>}
    </div>}
  </details>;
}

function SessionEditor({ controller, kind, sessionId, initial, plan, sources }: { controller: CourseDeliveryController; kind: "PLAN" | "MATERIALS"; sessionId: string; initial: EditableValue; plan?: SessionPlan; sources: { id: string; title: string }[] }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const record = value as Record<string, EditableValue>;
  const { quizzes: quizValues, ...otherFields } = record;
  const quizzes = (quizValues || []) as unknown as SessionQuiz[];
  const practiceIssues = kind === "MATERIALS"
    ? practiceLengthIssues((value as unknown as SessionMaterials).activities)
    : [];
  async function save() {
    setError("");
    if (kind === "MATERIALS" && !sessionQuizzesSchema.safeParse(quizzes).success) {
      setError("Revisa los quizzes: enunciados y opciones completos, opciones distintas, respuesta correcta, explicación, fuentes e identificadores únicos.");
      return;
    }
    try { await controller.command({ action: "SAVE", kind, sessionId, value } as Parameters<typeof controller.command>[0]); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar la sesión. Conserva los cambios y reintenta."); }
  }
  return <div className={styles.sessionBody}>
    {kind === "MATERIALS" && <InstructorMaterialPreview controller={controller} sessionId={sessionId} />}
    {kind === "MATERIALS" && plan && <DeliveryQuizEditor quizzes={quizzes} blocks={plan.blocks} sources={sources} disabled={controller.busy}
      onChange={next => setValue({ ...record, quizzes: next })} />}
    <ContentFields value={kind === "MATERIALS" ? otherFields : value} onChange={next => setValue(kind === "MATERIALS" ? { ...(next as Record<string, EditableValue>), ...(quizValues !== undefined ? { quizzes: quizValues } : {}) } : next)} label={kind === "PLAN" ? "Conducción de la sesión" : "Contenido y preparación"} />
    {practiceIssues.length > 0 && <p role="status">{practiceIssues.join(" ")}</p>}
    {error && <p role="alert">{error}</p>}
    <div className={styles.actions}><button type="button" disabled={controller.busy || practiceIssues.length > 0} onClick={() => void save()}>Guardar cambios de sesión</button>
    <button type="button" disabled={controller.busy} onClick={() => { void controller.command({ action: "REGENERATE", operation: kind, sessionId } as Parameters<typeof controller.command>[0]).catch(() => {}); }}>Marcar para regenerar conservando esta versión</button></div></div>;
}
export function DeliveryContentEditor({ controller, kind }: { controller: CourseDeliveryController; kind: "PLAN" | "MATERIALS" }) {
  const document = controller.snapshot!.workspace.document;
  return <div className={styles.editor}>{!document.agenda.length && <p>La edición estará disponible cuando generes la agenda de sesiones.</p>}{document.agenda.map(session => {
    const content = kind === "PLAN" ? document.plans[session.id] : document.materials[session.id];
    const stale = content && (document.stalePlans.includes(session.id) || (kind === "MATERIALS" && document.staleMaterials.includes(session.id)));
    const material = document.materials[session.id];
    const missingQuizzes = kind === "MATERIALS" && material && !material.quizzes?.length;
    const sourceIds = [...new Set(material ? [...material.concepts, ...material.activities, ...material.slides, ...(material.quizzes || [])].flatMap(item => item.sourceRefs) : [])];
    const approvedSources = controller.snapshot!.sourceOptions;
    const sources = approvedSources ? [...new Map(approvedSources.filter(source => session.coverage.some(item => item.lessonId === source.lessonId)).map(source => [source.id, source])).values()]
      : sourceIds.map((id, index) => ({ id, title: `Fuente citada ${index + 1}` }));
    return <details key={session.id} className={styles.session}><summary><span className={styles.sessionTitle}>{session.title}<small>{session.minutes} min</small></span><span className={styles.status}>{stale ? "Pendiente de actualizar; versión anterior conservada" : missingQuizzes ? "Quizzes pendientes" : content ? "Generado" : "Pendiente"}</span></summary>
      {kind === "MATERIALS" && !content && <p className={styles.sessionBody}>Todavía no hay materiales del instructor guardados para esta sesión.</p>}
      {content && <SessionEditor key={controller.snapshot!.workspace.revision} controller={controller} kind={kind} sessionId={session.id} initial={content as unknown as EditableValue} plan={document.plans[session.id]} sources={sources} />}
    </details>;
  })}</div>;
}
