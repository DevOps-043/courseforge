"use client";
import { useUnsavedWarning } from "../../../hooks/useUnsavedWarning";

import { AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, Lock, RefreshCw, Save, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Undo2, Wand2 } from "lucide-react";
import { useState } from "react";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import { proposeAgenda, type AgendaDraft } from "../lib/agenda-proposal";
import { deliveryApproachHelp, deliveryBalanceHelp } from "../lib/delivery-field-help";
import { agendaIssues } from "../lib/delivery-policy";
import { hybridRouteIssues } from "../lib/hybrid-route";
import { agendaSessionSchema, hybridRouteSchema, type CurriculumLesson, type DeliveryConfig } from "../types/delivery.schemas";
import { DeliveryAgendaEditor } from "./DeliveryAgendaEditor";
import { HybridRouteEditor } from "./HybridRouteEditor";
import styles from "./delivery-ui.module.css";

function pending({ agenda, route }: AgendaDraft, config: DeliveryConfig, lessons: CurriculumLesson[]) {
  const hybrid = config.mode === "HYBRID";
  const issues = agendaIssues(agenda, lessons, config.sessionCount, !hybrid);
  agenda.forEach((session, i) => {
    const result = agendaSessionSchema.safeParse(session);
    if (result.success) return;
    const fields: Record<string, string> = {
      title: "título",
      evidence: "evidencia",
      minutes: "duración de 15 a 480 minutos",
      coverage: "lecciones y alcance",
      objectives: "entre 1 y 20 objetivos",
    };
    const missing = new Set(result.error.issues.map((issue) => fields[String(issue.path[0])] || "identificador"));
    issues.push("Sesión " + (i + 1) + " · Revisa " + [...missing].join(", ") + ".");
  });
  if (hybrid) {
    issues.push(...hybridRouteIssues(route, agenda, lessons));
    const result = hybridRouteSchema.safeParse(route);
    if (!result.success)
      for (const issue of result.error.issues) {
        const field = issue.path[1];
        const label =
          field === "lessonIds"
            ? "asigna al menos una lección"
            : field === "minutes"
              ? "indica de 1 a 4800 minutos"
              : "revisa el título y el identificador";
        issues.push("Tramo " + (Number(issue.path[0]) + 1) + " · " + label + ".");
      }
  }
  return [...new Set(issues)];
}

type LocalDraft = { value: AgendaDraft; revision: number; hash: string | null; proposal: boolean };

export function AgendaEditor({
  controller,
  active,
  onBase,
}: {
  controller: CourseDeliveryController;
  active: boolean;
  onBase: () => void;
}) {
  const { workspace, lessons, syllabusHash, syllabusApproved } = controller.snapshot!;
  const { document, revision } = workspace;
  const { config } = document;
  const hybrid = config.mode === "HYBRID";
  const [local, setLocal] = useState<LocalDraft | null>(null);
  useUnsavedWarning(local !== null);
  const [protectedIds, setProtectedIds] = useState<string[]>([]);
  const locked = protectedIds.filter(id => document.agenda.some(item => item.id === id));
  const setting = controller.snapshot!.settings.find(item => item.operation === "AGENDA");
  const configurationError = setting && "configurationError" in setting ? setting.configurationError : "";
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const draft = local?.value ?? {
    agenda: document.agenda,
    route: document.hybridRoute ?? document.agenda.map((session) => ({ kind: "SYNCHRONOUS" as const, sessionId: session.id })),
  };
  const exists = Boolean(draft.agenda.length || (hybrid && draft.route.length));
  const stale = Boolean(local && (local.revision !== revision || local.hash !== syllabusHash));
  const changed = document.syllabusHash && document.syllabusHash !== syllabusHash && !local?.proposal;
  const disabled = controller.busy || active || !syllabusApproved;
  const issues = exists || local ? pending(draft, config, lessons) : [];
  function change(value: AgendaDraft, proposal = false) {
    setLocal({ value, revision, hash: syllabusHash, proposal: proposal || Boolean(local?.proposal) });
    setMessage("");
    setError("");
  }
  async function generate() {
    if (exists && !window.confirm("¿Regenerar la agenda guardada con SofLIA? Se conservan las sesiones protegidas. Los planes y materiales requerirán revisión.")) return;
    setError("");
    setMessage("");
    try {
      await controller.command({ action: "GENERATE", operation: "AGENDA", locked });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo iniciar la generación.");
    }
  }
  function propose() {
    if (
      (exists || local) &&
      !window.confirm(
        "¿Sustituir el borrador y sus cambios por una nueva propuesta? La agenda guardada se conservará hasta que guardes.",
      )
    )
      return;
    try {
      const ids = Array.from({ length: DELIVERY_LIMITS.sessions * 2 }, () => crypto.randomUUID());
      change(proposeAgenda(config, lessons, ids), true);
      setMessage("Propuesta lista. Revisa la distribución antes de guardar.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo proponer la agenda.");
    }
  }
  async function save() {
    if (!local || stale || changed || disabled || issues.length) return;
    setError("");
    try {
      await controller.command({
        action: "SAVE",
        kind: hybrid ? "HYBRID_ROUTE" : "AGENDA",
        value: hybrid ? draft : draft.agenda,
        syllabusHash: local.hash ?? undefined,
      });
      setLocal(null);
      setMessage("Agenda guardada.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar la agenda.");
    }
  }
  const Editor = hybrid ? HybridRouteEditor : DeliveryAgendaEditor;
  // Bloquear solo la edición: buscar, filtrar y abrir módulos siguen disponibles.
  const readOnly = disabled || stale || Boolean(changed);
  return (
    <section className={styles.sessionList} aria-label="Distribución de sesiones">
      <div className={styles.planner}>
        <header className={styles.plannerHeader}>
          <span className={styles.plannerIcon}><SlidersHorizontal size={20} aria-hidden="true" /></span>
          <div>
            <p className={styles.sectionLabel}>Ajustes de Base</p>
            <h3 className={styles.plannerTitle}>
              {config.sessionCount
                ? config.sessionCount + (config.sessionCount === 1 ? " sesión" : " sesiones")
                : "Una sesión por módulo"}{" "}
              · {config.sessionMinutes} min por sesión · {deliveryBalanceHelp[config.balance].label}
            </h3>
          </div>
        </header>
        {hybrid && (
          <p className={styles.hint}>
            <strong className={styles.strongText}>{deliveryApproachHelp[config.approach].label}.</strong>{" "}
            {config.approach === "COMPLEMENTARY"
              ? "La propuesta prepara cada lección en Academy y la trabaja en Hub. Requiere contenido para ambos destinos."
              : "La propuesta lleva todas las lecciones a Hub y comparte la primera con Academy como introducción."}
          </p>
        )}
        <p className={styles.hint}>SofLIA equilibra objetivos, práctica y evidencias. Revisa la distribución antes de generar planes.</p>
        {!hybrid && (
          <p className={styles.hint}>
            En Academy podrás programar el calendario completo y gestionar participantes en In Live. El instructor depende
            de la asignación del curso y de los permisos de administración.
          </p>
        )}
        <div className={styles.toolbar}>
          <button type="button" className={styles.button} data-variant="primary" disabled={disabled || !!local || !!configurationError || (exists && locked.length === document.agenda.length)} onClick={() => void generate()}>
            <Sparkles size={16} aria-hidden="true" />
            {exists ? (locked.length ? "Regenerar sesiones sin proteger con SofLIA" : "Regenerar sesiones con SofLIA") : "Generar agenda completa con SofLIA"}
          </button>
          <button type="button" className={styles.button} disabled={disabled || locked.length > 0} onClick={propose}>
            <Wand2 size={16} aria-hidden="true" />
            {exists ? "Volver a proponer sin IA" : "Proponer agenda sin IA"}
          </button>
          <button type="button" className={styles.button} data-variant="ghost" disabled={controller.busy} onClick={onBase}>
            <Settings2 size={16} aria-hidden="true" />Cambiar ajustes en Base
          </button>
          {local && (
            <button
              type="button"
              className={styles.button}
              data-variant="danger"
              disabled={controller.busy}
              onClick={() => {
                if (window.confirm("¿Descartar el borrador y recuperar la versión guardada?")) {
                  setLocal(null);
                  setError("");
                  setMessage("");
                }
              }}
            >
              <Undo2 size={16} aria-hidden="true" />Descartar cambios
            </button>
          )}
        </div>
        {configurationError && <div role="alert" className={styles.notice} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{configurationError}</p></div>}
        {local && <p className={styles.hint}>Guarda o descarta los cambios antes de usar SofLIA.</p>}
        {!local && exists && <details className={styles.disclosure}>
          <summary><ShieldCheck size={16} aria-hidden="true" /><span>Proteger sesiones en la próxima generación con SofLIA</span>
            <span className={styles.pill} data-tone={locked.length ? "ready" : undefined}>{locked.length}</span>
            <ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
          <div className={styles.disclosureBody}>
            <p className={styles.hint}>Las sesiones protegidas se conservan tal como están al regenerar.</p>
            <fieldset className={styles.chips} disabled={disabled}>
              <legend className="sr-only">Sesiones protegidas</legend>
              {document.agenda.map(item => <label key={item.id} className={styles.chip}>
                <input type="checkbox" checked={locked.includes(item.id)} onChange={event =>
                  setProtectedIds(event.target.checked ? [...locked, item.id] : locked.filter(id => id !== item.id))} />
                {locked.includes(item.id) && <Check size={13} aria-hidden="true" />}<span>{item.title}</span>
              </label>)}
            </fieldset>
          </div>
        </details>}
        <p role="status" className={styles.statusLine}>
          <span className={styles.statusDot} data-tone={local ? "warning" : "ready"} aria-hidden="true" />
          {message ||
            (local
              ? "Cambios sin guardar."
              : exists
                ? "Estás viendo la agenda guardada."
                : "La opción sin IA distribuye las lecciones mediante reglas locales.")}
        </p>
      </div>
      {!syllabusApproved && (
        <div role="alert" className={styles.notice} data-tone="warning">
          <Lock size={18} aria-hidden="true" />
          <div className={styles.noticeBody}>
            <strong>Aprueba el temario para preparar la agenda.</strong>
            <p>Mientras tanto puedes consultar las asignaciones y el recorrido; la edición se habilita al aprobarlo.</p>
            <a className={styles.textLink} href="#revision-temario">Ir a revisar el temario <ArrowRight size={14} aria-hidden="true" /></a>
          </div>
        </div>
      )}
      {stale && (
        <div role="alert" className={styles.notice} data-tone="warning">
          <AlertTriangle size={18} aria-hidden="true" />
          <p>La versión guardada cambió. Conservamos tu borrador. Revisa la nueva versión antes de volver a proponer o descarta tus cambios.</p>
        </div>
      )}
      {changed && (
        <div role="alert" className={styles.notice} data-tone="info">
          <RefreshCw size={18} aria-hidden="true" />
          {hybrid && exists && !issues.length && !local ? (
            <div className={styles.noticeBody}>
              <p>El temario cambió. Revisa los objetivos, tiempos y destinos antes de guardar. Los planes requerirán revisión.</p>
              <div><button type="button" className={styles.button} disabled={disabled} onClick={() => change(draft, true)}>
                <CheckCircle2 size={16} aria-hidden="true" />Revisar y conservar recorrido
              </button></div>
            </div>
          ) : (
            <p>El temario cambió. Vuelve a proponer la agenda con las lecciones actuales.</p>
          )}
        </div>
      )}
      {(hybrid || exists || local) && (
        <div className={styles.sessionList}>
          <Editor draft={draft} change={change} config={config} lessons={lessons} readOnly={readOnly} />
          {issues.length > 0 && (
            <div className={styles.notice} data-tone="warning">
              <AlertTriangle size={18} aria-hidden="true" />
              <div><strong>Pendientes de la agenda</strong>
                <ul aria-label="Pendientes de la agenda">
                  {issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div className={styles.saveBar}>
            <p className={styles.hint}>Guardar puede dejar planes y materiales pendientes de revisión. Se conserva el contenido anterior.</p>
            <button type="button" className={styles.button} data-variant="primary" disabled={readOnly || !local || !exists || Boolean(issues.length)} onClick={() => void save()}>
              <Save size={16} aria-hidden="true" />{hybrid ? "Guardar recorrido híbrido" : "Guardar distribución"}
            </button>
          </div>
        </div>
      )}
      {error && <div role="alert" className={styles.notice} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{error}</p></div>}
    </section>
  );
}
