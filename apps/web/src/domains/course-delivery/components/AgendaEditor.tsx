"use client";
import { useUnsavedWarning } from "../../../hooks/useUnsavedWarning";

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
    if (exists && !window.confirm("¿Regenerar la agenda guardada con LIA? Se conservan las sesiones protegidas. Los planes y materiales requerirán revisión.")) return;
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
  return (
    <section className={styles.editor} aria-label="Distribución de sesiones">
      <div className={styles.agendaSummary}>
        <h3>Ajustes de Base</h3>
        <strong>
          {config.sessionCount
            ? config.sessionCount + (config.sessionCount === 1 ? " sesión" : " sesiones")
            : "Una sesión por módulo"}{" "}
          · {config.sessionMinutes} min por sesión · {deliveryBalanceHelp[config.balance].label}
        </strong>
        {hybrid && (
          <p>
            <strong>{deliveryApproachHelp[config.approach].label}.</strong>{" "}
            {config.approach === "COMPLEMENTARY"
              ? "La propuesta prepara cada lección en Academy y la trabaja en Hub. Requiere contenido para ambos destinos."
              : "La propuesta lleva todas las lecciones a Hub y comparte la primera con Academy como introducción."}
          </p>
        )}
        <p>LIA equilibra objetivos, práctica y evidencias. Revisa la distribución antes de generar planes.</p>
        {!hybrid && (
          <p>
            En Academy podrás programar el calendario completo y gestionar participantes en In Live. El instructor depende
            de la asignación del curso y de los permisos de administración.
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={disabled || !!local || !!configurationError || (exists && locked.length === document.agenda.length)} onClick={() => void generate()}>
            {exists ? "Regenerar sesiones sin proteger con LIA" : "Generar agenda completa con LIA"}
          </button>
          <button type="button" disabled={disabled || locked.length > 0} onClick={propose}>
            {exists ? "Volver a proponer sin IA" : "Proponer agenda sin IA"}
          </button>
          <button
            type="button"
            disabled={controller.busy}
            onClick={onBase}
          >
            Cambiar ajustes en Base
          </button>
          {local && (
            <button
              type="button"
              disabled={controller.busy}
              onClick={() => {
                if (window.confirm("¿Descartar el borrador y recuperar la versión guardada?")) {
                  setLocal(null);
                  setError("");
                  setMessage("");
                }
              }}
            >
              Descartar cambios
            </button>
          )}
        </div>
        {configurationError && <p role="alert">{configurationError}</p>}
        {local && <p>Guarda o descarta los cambios antes de usar LIA.</p>}
        {!local && exists && <details>
          <summary>Proteger sesiones en la próxima generación con LIA ({locked.length})</summary>
          {document.agenda.map(item => <label key={item.id} className="block">
            <input type="checkbox" disabled={disabled} checked={locked.includes(item.id)} onChange={event =>
              setProtectedIds(event.target.checked ? [...locked, item.id] : locked.filter(id => id !== item.id))} /> {item.title}
          </label>)}
        </details>}
        <p role="status">
          {message ||
            (local
              ? "Cambios sin guardar."
              : exists
                ? "Estás viendo la agenda guardada."
                : "La opción sin IA distribuye las lecciones mediante reglas locales.")}
        </p>
      </div>
      {!syllabusApproved && (
        <div role="alert" className={styles.agendaAlert}>
          <strong>Aprueba el temario para preparar la agenda.</strong>
          <a href="#revision-temario">Ir a revisar el temario</a>
        </div>
      )}
      {stale && (
        <p role="alert">
          La versión guardada cambió. Conservamos tu borrador. Revisa la nueva versión antes de volver a proponer o descarta tus
          cambios.
        </p>
      )}
      {changed && (
        <div role="alert" className={styles.agendaAlert}>
          {hybrid && exists && !issues.length && !local ? (
            <>
              El temario cambió. Revisa los objetivos, tiempos y destinos antes de guardar. Los planes requerirán revisión.
              <button type="button" disabled={disabled} onClick={() => change(draft, true)}>
                Revisar y conservar recorrido
              </button>
            </>
          ) : (
            "El temario cambió. Vuelve a proponer la agenda con las lecciones actuales."
          )}
        </div>
      )}
      {(hybrid || exists || local) && (
        <fieldset className={styles.routeList} disabled={disabled || stale || Boolean(changed)}>
          <Editor draft={draft} change={change} config={config} lessons={lessons} />
          {issues.length > 0 && (
            <ul aria-label="Pendientes de la agenda">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
          <p>Guardar puede dejar planes y materiales pendientes de revisión. Se conserva el contenido anterior.</p>
          <button type="button" disabled={!local || !exists || Boolean(issues.length)} onClick={() => void save()}>
            {hybrid ? "Guardar recorrido híbrido" : "Guardar distribución"}
          </button>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
