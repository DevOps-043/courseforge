"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Eye, Info, Layers, RefreshCw, Save } from "lucide-react";
import { useMemo, useState } from "react";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import styles from "./delivery-ui.module.css";
import { deliverySessionPreview } from "../lib/delivery-session-preview";
import { DeliveryPreviewSections } from "./DeliveryPreviewSections";
import { DeliveryQuizEditor } from "./DeliveryQuizEditor";
import { sessionQuizzesSchema, type SessionQuiz } from "../types/session-quiz.schemas";
import { hybridPlanIssues } from "../lib/hybrid-route";
import { planIssues, reviewSessionMaterials } from "../lib/delivery-policy";
import type { SessionMaterials, SessionPlan } from "../types/delivery.schemas";
import { practiceLengthIssues } from "../lib/delivery-practice-policy";
import { deliveryReadableNames, readableDeliveryValue, readableLessonTitle, type DeliveryReadableNames, type DeliveryTextReferences } from "../lib/delivery-readable-text";

const LABELS: Record<string, string> = {
  taskCount: "Tareas complejas", exchangeFiles: "Intercambio de archivos", quizMinutes: "Minutos de quiz",
  simulatedCase: "Caso simulado", blocks: "Bloques", purpose: "Propósito", minutes: "Minutos", explanation: "Explicación",
  activity: "Actividad o consigna de conducción", criteria: "Criterios", resources: "Recursos",
  nexusLinks: "Conexión con Academy", timing: "Momento de uso",
  concepts: "Conceptos", title: "Título", example: "Ejemplo desarrollado", misconceptions: "Errores comunes a vigilar",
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
const HIDDEN_KEYS = new Set(["id", "sourceRefs", "lessonId", "quizLessonId", "activityId", "blockId"]);
type EditableValue = string | number | boolean | null | EditableValue[] | { [key: string]: EditableValue };

/** Etiqueta legible de un elemento de lista: su título o propósito antes que un número. */
function itemLabel(label: string, entry: EditableValue, index: number) {
  if (entry && typeof entry === "object" && !Array.isArray(entry)) {
    const named = [entry.title, entry.purpose, entry.situation].find(value => typeof value === "string" && value.trim());
    if (typeof named === "string") return `${index + 1}. ${named}`;
  }
  return `${label} ${index + 1}`;
}

function ContentFields({ value, onChange, label, depth = 0, listItem = false }: { value: EditableValue; onChange: (next: EditableValue) => void; label: string; depth?: number; listItem?: boolean }) {
  if (Array.isArray(value)) return <details className={styles.disclosure}>
    <summary><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /><span>{label}</span>
      <span className={styles.pill}>{value.length} {value.length === 1 ? "elemento" : "elementos"}</span></summary>
    <div className={styles.disclosureBody}>{value.length ? value.map((entry, index) => <ContentFields key={index} depth={depth + 1} listItem
      label={typeof entry === "object" && entry !== null ? itemLabel(label, entry, index) : `${label} ${index + 1}`} value={entry}
      onChange={next => onChange(value.map((item, position) => position === index ? next : item))} />)
      : <p className={styles.hint}>Sin elementos en esta sección.</p>}</div>
  </details>;
  if (value !== null && typeof value === "object") {
    const fields = Object.entries(value).filter(([key]) => !HIDDEN_KEYS.has(key)).map(([key, entry]) =>
      <ContentFields key={key} depth={depth + 1} label={LABELS[key] || key} value={entry} onChange={next => onChange({ ...value, [key]: next })} />);
    // Secciones principales y elementos de lista se pliegan; los objetos anidados se agrupan sin marco.
    return depth === 1 || listItem ? <details className={styles.disclosure}>
      <summary><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /><span>{label}</span></summary>
      <div className={styles.disclosureBody}>{fields}</div>
    </details> : <fieldset className={styles.fieldSet}>{depth > 0 && <legend className={styles.sectionLabel}>{label}</legend>}{fields}</fieldset>;
  }
  if (typeof value === "number") return <label className={styles.formField}><span>{label}</span>
    <input className={styles.control} type="number" min={label === LABELS.minutes ? 1 : 0} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
  if (typeof value === "boolean") return <label className={styles.toggleField}><input type="checkbox" checked={value} onChange={event => onChange(event.target.checked)} />{label}</label>;
  if (typeof value !== "string") return null;
  if (label === LABELS.timing) return <label className={styles.formField}><span>{label}</span>
    <EngineSelect aria-label={label} value={value} onValueChange={onChange}
      options={[{ value: "BEFORE", label: "Antes de la clase" }, { value: "AFTER", label: "Después de la clase" }]} />
  </label>;
  return <label className={styles.formField}><span>{label}</span>
    <textarea className={styles.control} rows={value.length > 180 ? 5 : 2} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

function InstructorMaterialPreview({ controller, sessionId, references }: { controller: CourseDeliveryController; sessionId: string; references: DeliveryTextReferences }) {
  const [expanded, setExpanded] = useState(false);
  const sections = expanded ? deliverySessionPreview(controller.snapshot!.workspace, sessionId, "facilitator", references) : [];
  return <details className={styles.disclosure} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><Eye size={16} aria-hidden="true" /><span>Vista previa del material del instructor</span><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
    {expanded && <div className={styles.disclosureBody}>
      {sections.length > 0 ? <>
        <p className={styles.hint}>Versión guardada de la sesión. Guarda tus cambios para verlos aquí.</p>
        <DeliveryPreviewSections sections={sections} showPhases />
      </> : <p role="status" className={styles.hint}>Falta el plan guardado para mostrar la guía del instructor.</p>}
    </div>}
  </details>;
}

function SessionEditor({ controller, kind, sessionId, initial, plan, sources, names, references }: {
  controller: CourseDeliveryController; kind: "PLAN" | "MATERIALS"; sessionId: string; initial: EditableValue; plan?: SessionPlan;
  sources: { id: string; title: string }[]; names: DeliveryReadableNames; references: DeliveryTextReferences;
}) {
  const [{ value: start, humanized }] = useState(() => {
    let base = initial;
    if (kind === "PLAN" && plan && controller.snapshot!.workspace.document.config.mode === "HYBRID") {
      base = { simulatedCase: "", ...plan, blocks: plan.blocks.map(block => ({ taskCount: 0, quizMinutes: 0, exchangeFiles: false, ...block })) } as unknown as EditableValue;
    }
    // Las versiones históricas pueden contener IDs: el editor propone nombres legibles y se guardan al confirmar.
    const readable = readableDeliveryValue(base, names);
    return { value: readable, humanized: JSON.stringify(readable) !== JSON.stringify(base) };
  });
  const [value, setValue] = useState<EditableValue>(start);
  const [error, setError] = useState("");
  const config = controller.snapshot!.workspace.document.config;
  const asyncQuiz = config.mode === "HYBRID" && config.quizMode === "ASYNC";
  const record = value as Record<string, EditableValue>;
  const { quizzes: quizValues, ...otherFields } = record;
  const quizzes = (quizValues || []) as unknown as SessionQuiz[];
  const blockOptions = plan?.blocks.map(block => ({ value: block.id, label: block.purpose })) || [];
  const practiceIssues = kind === "MATERIALS" ? practiceLengthIssues((value as unknown as SessionMaterials).activities) : [];
  async function save() {
    setError("");
    if (kind === "MATERIALS" && !sessionQuizzesSchema.safeParse(quizzes).success) {
      setError("Revisa los quizzes: enunciados y opciones completos, opciones distintas, respuesta correcta, explicación, fuentes e identificadores únicos.");
      return;
    }
    try { await controller.command({ action: "SAVE", kind, sessionId, value } as Parameters<typeof controller.command>[0]); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar la sesión. Conserva los cambios y reintenta."); }
  }
  return <>
    {humanized && <div role="status" className={styles.notice} data-tone="info"><Info size={18} aria-hidden="true" />
      <p>Reemplazamos identificadores técnicos por los nombres de lecciones y fuentes. Guarda los cambios de la sesión para conservarlos.</p></div>}
    {kind === "MATERIALS" && <InstructorMaterialPreview controller={controller} sessionId={sessionId} references={references} />}
    {asyncQuiz && kind === "PLAN" && plan && <label className={styles.formField}><span>Lección de Academy para el quiz</span>
      <EngineSelect aria-label="Lección de Academy para el quiz" placeholder="Elige una lección vinculada" value={String(record.quizLessonId || "")}
        onValueChange={quizLessonId => setValue({ ...record, quizLessonId })}
        options={plan.nexusLinks.map(link => ({ value: link.lessonId, label: readableLessonTitle(link.lessonId, names) || link.purpose, description: link.purpose }))} />
    </label>}
    {kind === "MATERIALS" && plan && <DeliveryQuizEditor asyncQuiz={asyncQuiz} quizzes={quizzes} blocks={plan.blocks} sources={sources} disabled={controller.busy}
      onChange={next => setValue({ ...record, quizzes: next })} />}
    {kind === "MATERIALS" && plan && config.mode === "HYBRID" &&
      (["slides", "concepts"] as const).map(group => <details key={group} className={styles.disclosure}>
        <summary><Layers size={16} aria-hidden="true" /><span>{LABELS[group]} por bloque</span>
          <span className={styles.pill}>{(record[group] as unknown[]).length}</span><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
        <div className={styles.disclosureBody}>
          {(record[group] as Record<string, EditableValue>[]).map((item, index, items) => <div key={index} className={styles.blockRow}>
            <span>{String(item.title)}</span>
            <EngineSelect aria-label={`Bloque de ${String(item.title)}`} placeholder="Selecciona el bloque" value={String(item.blockId || "")} options={blockOptions}
              onValueChange={blockId => setValue({ ...record, [group]: items.map((entry, i) => i === index ? { ...entry, blockId } : entry) })} />
          </div>)}
        </div>
      </details>)}
    <ContentFields value={kind === "MATERIALS" ? otherFields : value} label={kind === "PLAN" ? "Conducción de la sesión" : "Contenido y preparación"}
      onChange={next => setValue(kind === "MATERIALS" ? { ...(next as Record<string, EditableValue>), ...(quizValues !== undefined ? { quizzes: quizValues } : {}) } : next)} />
    {practiceIssues.length > 0 && <div role="status" className={styles.notice} data-tone="warning"><AlertTriangle size={18} aria-hidden="true" /><p>{practiceIssues.join(" ")}</p></div>}
    {error && <div role="alert" className={styles.notice} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{error}</p></div>}
    <div className={styles.toolbar}>
      <button type="button" className={styles.button} data-variant="primary" disabled={controller.busy || practiceIssues.length > 0} onClick={() => void save()}>
        <Save size={16} aria-hidden="true" />Guardar cambios de sesión</button>
      <button type="button" className={styles.button} data-variant="ghost" disabled={controller.busy}
        onClick={() => { void controller.command({ action: "REGENERATE", operation: kind, sessionId } as Parameters<typeof controller.command>[0]).catch(() => {}); }}>
        <RefreshCw size={16} aria-hidden="true" />Marcar para regenerar conservando esta versión</button>
    </div>
  </>;
}

export function DeliveryContentEditor({ controller, kind }: { controller: CourseDeliveryController; kind: "PLAN" | "MATERIALS" }) {
  const snapshot = controller.snapshot!;
  const document = snapshot.workspace.document;
  const references = useMemo<DeliveryTextReferences>(() => ({ lessons: snapshot.lessons, sources: snapshot.sourceOptions }), [snapshot.lessons, snapshot.sourceOptions]);
  const names = useMemo(() => deliveryReadableNames(references), [references]);
  if (!document.agenda.length) return <p className={styles.hint}>La edición estará disponible cuando generes la agenda de sesiones.</p>;
  return <div className={styles.sessionList}>{document.agenda.map((session, position) => {
    const content = kind === "PLAN" ? document.plans[session.id] : document.materials[session.id];
    const stale = content && (document.stalePlans.includes(session.id) || (kind === "MATERIALS" && document.staleMaterials.includes(session.id)));
    const material = document.materials[session.id];
    const missingQuizzes = kind === "MATERIALS" && material && !material.quizzes?.length;
    const sourceIds = [...new Set(material ? [...material.concepts, ...material.activities, ...material.slides, ...(material.quizzes || [])].flatMap(item => item.sourceRefs) : [])];
    const approvedSources = snapshot.sourceOptions;
    const sources = approvedSources ? [...new Map(approvedSources.filter(source => session.coverage.some(item => item.lessonId === source.lessonId)).map(source => [source.id, source])).values()]
      : sourceIds.map((id, index) => ({ id, title: `Fuente citada ${index + 1}` }));
    const plan = document.plans[session.id];
    const warnings = plan && kind === "PLAN" ? [...planIssues(session, plan, document.config, snapshot.lessons), ...hybridPlanIssues(document, session, plan)]
      : material ? reviewSessionMaterials(document, session, material, sources.map(source => source.id), snapshot.lessons).qa_metadata.warnings : [];
    const tone = missingQuizzes || stale || warnings.length ? "warning" : content ? "ready" : "pending";
    const status = missingQuizzes ? "Quizzes pendientes" : stale ? "Pendiente de actualizar" : !content ? "Pendiente" : warnings.length ? "Requiere revisión" : "Generado";
    const Icon = tone === "warning" ? AlertTriangle : tone === "ready" ? CheckCircle2 : Clock;
    return <details key={session.id} className={styles.sessionCard}>
      <summary className={styles.sessionSummary}>
        <span className={styles.sessionIcon} data-tone={tone}><Icon size={18} aria-hidden="true" /></span>
        <span className={styles.sessionHeading}>
          <strong>{session.title}</strong>
          <span className={styles.sessionMeta}>Sesión {position + 1} · {session.minutes} min{plan ? ` · ${plan.blocks.length} ${plan.blocks.length === 1 ? "bloque" : "bloques"}` : ""}</span>
        </span>
        <span className={styles.sessionAside}>
          <span className={styles.pill} data-tone={tone}>{status}</span>
          <ChevronDown size={20} className={styles.chevron} aria-hidden="true" />
        </span>
      </summary>
      <div className={styles.sessionContent}>
        {stale && <div role="status" className={styles.notice} data-tone="warning"><RefreshCw size={18} aria-hidden="true" />
          <p>Las entradas de esta sesión cambiaron. Se conserva la versión anterior hasta que la actualices.</p></div>}
        {warnings.length > 0 && <div role="status" className={styles.notice} data-tone="warning"><AlertTriangle size={18} aria-hidden="true" />
          <div><strong>Revisión de la versión guardada</strong><ul>{warnings.map(message => <li key={message}>{message}</li>)}</ul></div>
        </div>}
        {kind === "MATERIALS" && !content && <p className={styles.hint}>Todavía no hay materiales del instructor guardados para esta sesión.</p>}
        {content && <SessionEditor key={snapshot.workspace.revision} controller={controller} kind={kind} sessionId={session.id} initial={content as unknown as EditableValue}
          plan={plan} sources={sources} names={names} references={references} />}
      </div>
    </details>;
  })}</div>;
}
