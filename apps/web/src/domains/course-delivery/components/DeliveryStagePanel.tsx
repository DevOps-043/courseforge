"use client";
import { useUnsavedWarning } from "../../../hooks/useUnsavedWarning";
import { DeliveryRestorePanel } from "./DeliveryRestorePanel";

import { AlertTriangle, CheckCircle2, Pencil, RefreshCw, RotateCcw, Save, Settings2, Sparkles, XCircle } from "lucide-react";
import { useState } from "react";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import { AgendaEditor } from "./AgendaEditor";
import { DeliveryContentEditor } from "./DeliveryContentEditor";
import type { DeliveryConfig } from "../types/delivery.schemas";
import { DeliveryConfigurationFields } from "./DeliveryConfigurationFields";
import { DeliveryLivePanel } from "./DeliveryLivePanel";
import styles from "./delivery-ui.module.css";
import { routeIssues } from "../lib/hybrid-route";
import { isActiveDeliveryRun } from "../lib/delivery-run-status";
import type { DeliveryRunUnit } from "../services/delivery-commands";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { DeliveryMaterialRunStatus } from "./DeliveryMaterialRunStatus";
import { DeliveryProductionReview } from "./DeliveryProductionReview";
import { HybridPublicationPreflight } from "./HybridPublicationPreflight";
const RUN_LABELS: Record<string, string> = { QUEUED: "En cola", RUNNING: "Generando", PAUSED: "En pausa", FAILED: "Requiere atención", COMPLETED: "Completado", CANCELLED: "Cancelado", AGENDA: "Agenda", PLAN: "Plan", MATERIALS: "Materiales" };

function Configuration({ controller }: { controller: CourseDeliveryController }) {
  const [config, setConfig] = useState<DeliveryConfig>(controller.snapshot!.workspace.document.config);
  useUnsavedWarning(JSON.stringify(config) !== JSON.stringify(controller.snapshot!.workspace.document.config));
  return <>
    <details className={styles.configurationSummary}>
      <summary><span className={styles.configurationCurrent}><Settings2 size={16} aria-hidden="true" />Modalidad actual: <strong>{config.mode === "NEXUS" ? "Asíncrono" : config.mode === "SYNCHRONOUS" ? "Síncrono" : "Híbrido"}</strong></span>
        <span className={styles.configurationEdit}><Pencil size={13} aria-hidden="true" />Editar ajustes</span></summary>
      <div><DeliveryConfigurationFields value={config} onChange={setConfig} disabled={controller.busy} sessionsEnabled={controller.snapshot!.enabled} />
        <button type="button" className={styles.button} data-variant="primary" disabled={controller.busy} onClick={() => { void controller.command({ action: "SAVE", kind: "CONFIG", value: config.mode === "NEXUS" ? { mode: "NEXUS" } : config } as Parameters<typeof controller.command>[0]).catch(() => {}); }}><Save size={16} aria-hidden="true" />Guardar modalidad y preferencias</button>
      </div>
    </details>
    {config.mode === "HYBRID" && <HybridPublicationPreflight key={controller.artifactId} artifactId={controller.artifactId} />}
  </>;
}
function DeliveryRefresh({ controller }: { controller: CourseDeliveryController }) {
  const { busy, refreshing, checkedAt, error, refresh } = controller;
  return <div className="flex flex-wrap items-center gap-3">
    <button type="button" className={styles.button} data-variant="ghost" disabled={busy || refreshing} aria-busy={refreshing}
      onClick={() => void refresh()}>
      <RefreshCw size={15} className={refreshing ? "animate-spin" : undefined} aria-hidden="true" />
      {refreshing ? "Actualizando impartición…" : "Actualizar estado de impartición"}
    </button>
    <span role="status" aria-atomic="true" className="text-sm text-[var(--engine-text-muted)]">
      {refreshing ? "Consultando la impartición…" : checkedAt && !error ? "Impartición consultada a las " + checkedAt : ""}
    </span>
    {error && <div role="alert" className={`${styles.notice} w-full`} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{error}</p></div>}
  </div>;
}

export function DeliveryStagePanel({ controller, stage, coordinatedReview = false, onBase }: { onBase?: () => void; controller: CourseDeliveryController; stage: number; coordinatedReview?: boolean }) {
  const snapshot = controller.snapshot;
  const [localError, setLocalError] = useState("");
  if (!snapshot) {
    if (stage !== 1) return null;
    return controller.error || controller.refreshing
      ? <section className={styles.panel}><DeliveryRefresh controller={controller} /></section>
      : <p role="status">Cargando modalidad…</p>;
  }
  const document = snapshot.workspace.document;
  if (stage !== 1 && document.config.mode === "NEXUS") return null;
  if (!snapshot.enabled) return <p role="status" className={styles.notice}>La autoría sincrónica no está habilitada en este entorno. Los datos existentes se conservan.</p>;
  const operation = stage === 2 ? "AGENDA" : stage === 3 ? "PLAN" : "MATERIALS";
  const run = snapshot.run;
  const active = Boolean(run && isActiveDeliveryRun(run.status));
  const materialRun = stage === 5 && run?.operation === "MATERIALS";
  const canResume = !materialRun || (run!.units as DeliveryRunUnit[]).some(unit=>!unit.ready && unit.retryable !== false && (unit.attempts || 0) < DELIVERY_LIMITS.unitAttempts);
  const setting = snapshot.settings.find(item => item.operation === operation);
  const settingError = setting && "configurationError" in setting ? setting.configurationError : "";
  const blockers = [
    controller.busy ? "Hay una operación en curso." : "",
    active ? run?.status === "RUNNING" ? "La generación está en curso. El progreso se actualiza automáticamente." : run?.status === "QUEUED" ? "La generación está en cola. Si no comienza, puedes reanudarla." : run?.status === "FAILED" ? "La ejecución terminó con errores. Revisa el diagnóstico; cancela esta ejecución si necesitas iniciar una nueva con entradas corregidas." : "Reanuda o cancela la ejecución pendiente antes de iniciar otra." : "",
    stage !== 2 && !snapshot.syllabusApproved ? "Aprueba el temario y actualiza el estado antes de generar la agenda." : "",
    stage === 2 ? "" : settingError || "",
    stage === 3 && !document.agenda.length ? "Guarda primero la agenda de sesiones." : "",
    stage === 3 && routeIssues(document, snapshot.lessons).length ? "Completa y guarda el recorrido híbrido en Temario." : "",
    stage === 5 && !snapshot.readiness.planReady ? "Aprueba el plan completo y vigente antes de generar materiales." : "",
  ].filter(Boolean);
  const generate = async () => {
    setLocalError("");
    try {
      await controller.command({ action: "GENERATE", operation } as Parameters<typeof controller.command>[0]);
    } catch (failure) { setLocalError(failure instanceof Error ? failure.message : "No se pudo iniciar."); }
  };
  const exportUrl = (audience: string, download = false, draft = false) => `/api/artifacts/${controller.artifactId}/delivery/export?audience=${audience}${download ? "&download=1" : ""}${draft ? "&draft=1" : ""}`;
  return <section className={`${styles.panel} space-y-4`}>
    <header className={styles.panelHeader}><p className={styles.eyebrow}>Impartición · {document.config.mode === "HYBRID" ? "Curso híbrido" : document.config.mode === "NEXUS" ? "Modalidad del curso" : "Sesiones en vivo"}</p>
    <h2>{stage === 1 ? "Modalidad del curso" : stage === 2 ? "Agenda de sesiones" : stage === 3 ? "Planes de sesiones en vivo · Hub" : stage === 5 ? "Materiales para impartir · Hub" : stage === 6 ? "Presentación y documentos · Hub" : "Entrega del paquete sincrónico · Hub"}</h2></header>
    {document.config.mode === "HYBRID" && [3, 5].includes(stage) && <p>Este apartado genera únicamente la preparación de las sesiones en vivo. El estudio asíncrono se prepara en el apartado de Academy. La aprobación conjunta verifica ambas partes.</p>}
    {localError && <div role="alert" className={styles.notice} data-tone="danger"><AlertTriangle size={18} aria-hidden="true" /><p>{localError}</p></div>}
    {materialRun && <DeliveryMaterialRunStatus status={run!.status} units={run!.units as DeliveryRunUnit[]} />}
    <DeliveryRefresh controller={controller} />
    {stage === 1 ? <Configuration key={snapshot.workspace.revision} controller={controller} /> : <>
      {stage !== 2 && snapshot.settings.length > 0 && <p className="text-sm">Configuración para nuevas ejecuciones: {snapshot.settings.filter(setting => setting.operation === operation).map(setting => `${setting.model}${setting.inherited ? " (heredado)" : ""} · prompt ${setting.version}`).join("")}. Modificable en Configuración.</p>}
      {[2, 3, 5].includes(stage) && <>
        {blockers.length > 0 && <div className={styles.notice} data-tone="warning"><AlertTriangle size={18} aria-hidden="true" />
          <div><strong>Antes de continuar</strong><ul aria-label="Requisitos pendientes">{blockers.map(message => <li key={message}>{message}</li>)}</ul></div></div>}
        {stage !== 2 && <div><button type="button" disabled={blockers.length > 0} onClick={generate} className={styles.button} data-variant="primary">
          <Sparkles size={16} aria-hidden="true" />{controller.busy ? "Procesando…" : stage === 3 ? "Generar planes de sesiones en vivo" : "Generar materiales de sesiones en vivo"}</button></div>}
        {active && run && <div role="status" className="space-y-2">
          <p>{RUN_LABELS[run.operation]} · {RUN_LABELS[run.status]} · {run.units.filter((unit: { ready: boolean }) => unit.ready).length}/{run.units.length} unidades guardadas.</p>
          {run.last_error && <p>{materialRun && run.status === "FAILED" && run.last_error.includes("UNSUPPORTED_OUTPUT")
            ? "La revisión no pudo verificar parte del contenido generado con las fuentes de la sesión. Revisa los campos señalados en cada sesión y comprueba que los documentos cubran esos temas."
            : run.last_error}</p>}
          {materialRun && run.status === "FAILED" && !canResume && snapshot.canReview && <div className="space-y-2">
            <p>Se cerrará la ejecución fallida y se iniciará otra solo para sesiones pendientes o desactualizadas. Se conserva el contenido vigente. Esta acción consume IA.</p>
            <button type="button" disabled={controller.busy} className={styles.button} data-variant="primary"
              onClick={() => { void controller.command({ action: "RECOVER_MATERIALS", runId: run.id }).catch(() => {}); }}>
              Recuperar sesiones pendientes
            </button>
          </div>}
          {run.status !== "RUNNING" && <button type="button" disabled={controller.busy || !canResume} className={`${styles.button} mr-2`} onClick={() => { void controller.command({ action: "RESUME", runId: run.id } as Parameters<typeof controller.command>[0]).catch(() => {}); }}><RotateCcw size={15} aria-hidden="true" />Reanudar pendientes</button>}
          {!canResume && run.status !== "RUNNING" && <p>No hay unidades que admitan reintento directo. Revisa las fuentes y el contenido señalado, o el límite de intentos, antes de iniciar otra generación.</p>}
          <button type="button" disabled={controller.busy} className={styles.button} data-variant="danger" onClick={() => { void controller.command({ action: "CANCEL", runId: run.id } as Parameters<typeof controller.command>[0]).catch(() => {}); }}><XCircle size={15} aria-hidden="true" />Cancelar ejecución</button>
        </div>}
        {stage === 3 && run?.operation === "PLAN" && <div className="space-y-3" aria-label="Progreso de sesiones">
          {(run.units as DeliveryRunUnit[]).map(unit => <article key={unit.id} className="space-y-2 rounded-2xl bg-[var(--engine-canvas)] p-4">
            <p className="font-semibold">{document.agenda.find(session => session.id === unit.id)?.title || "Sesión"}</p>
            <p>{unit.ready ? "Guardado" : unit.generating && run.status === "RUNNING" ? "Generando…" : unit.error ? "Requiere atención" : "Pendiente"}</p>
            {unit.error && <p>{unit.error}</p>}
          </article>)}
        </div>}
        {stage === 5 && run?.operation === "MATERIALS" && <div className="space-y-3" aria-label="Progreso de sesiones">
          {(run.units as DeliveryRunUnit[]).map(unit => <article key={unit.id} className="space-y-2 rounded-2xl bg-[var(--engine-canvas)] p-4">
            <p className="font-semibold">{document.agenda.find(session => session.id === unit.id)?.title || "Sesión"}</p>
            <p>{unit.ready ? "Guardado" : unit.generating && run.status === "RUNNING" ? "Generando…" : unit.error ? "Requiere atención" : "Pendiente"} · Intentos de esta unidad: {unit.attempts || 0}/{DELIVERY_LIMITS.unitAttempts}</p>
            {unit.error && <p>{unit.error}</p>}
            {unit.error && !unit.ready && <button type="button" className={styles.button} disabled={controller.busy || unit.retryable === false || (unit.attempts || 0) >= DELIVERY_LIMITS.unitAttempts || run.retry_units?.includes(unit.id) || !["RUNNING", "QUEUED", "PAUSED", "FAILED"].includes(run.status)}
              onClick={() => { void controller.command({ action: "RETRY_UNIT", runId: run.id, unitId: unit.id }).catch(() => {}); }}>
              <RotateCcw size={15} aria-hidden="true" />{run.retry_units?.includes(unit.id) ? "Reintento en cola" : "Reintentar esta sesión"}</button>}
          </article>)}
          <p className="text-sm">Los reintentos se atienden después de la sesión en curso, antes de la siguiente pendiente. No detienen Academy.</p>
        </div>}
      </>}
      {stage === 2 && onBase && <AgendaEditor key={controller.artifactId} controller={controller} active={active} onBase={onBase} />}
      {stage === 2 && <DeliveryRestorePanel key={`restore:${controller.artifactId}:${snapshot.workspace.revision}`} controller={controller} />}
      {(stage === 3 || stage === 5) && <><DeliveryContentEditor controller={controller} kind={stage === 3 ? "PLAN" : "MATERIALS"} />
        {!(coordinatedReview && stage === 5) && <><p>La aprobación confirma todas las partes requeridas por la modalidad y sus versiones actuales.</p>
        {snapshot.canReview && <div><button type="button" disabled={controller.busy || active} className={styles.button} data-variant="primary" onClick={() => { void controller.command({ action: "APPROVE", operation: stage === 3 ? "PLAN" : "MATERIALS" } as Parameters<typeof controller.command>[0]).catch(() => {}); }}><CheckCircle2 size={16} aria-hidden="true" />{stage === 3 ? "Aprobar plan completo" : "Aprobar materiales completos"}</button></div>}
        <p role="status">{(stage === 3 ? snapshot.readiness.planReady : snapshot.readiness.materialsReady) ? "Aprobado y vigente." : "Pendiente de revisión o reconciliación."}</p></>}
      </>}
      {stage === 6 && <DeliveryProductionReview controller={controller} />}
      {stage === 8 && <><p>Descarga el paquete aprobado. Abre la guía o el cuaderno y utiliza Imprimir para obtener una copia.</p>
        {!snapshot.readiness.documentsReady && <p role="status">Genera y aprueba los materiales para completar los instrumentos, contingencias y documentos de la sesión.</p>}
        <div className={styles.exports}>{[["presentation", "Presentación web", "Láminas para revisar y presentar."], ["facilitator", "Guía del facilitador", "Preparación y respuestas reservadas."], ["participant", "Material del participante", "Consignas y material para el grupo."]].map(([audience, label, description]) => <div key={audience} className={styles.exportCard}>
          <a className={styles.exportLink} href={exportUrl(audience)} target="_blank" rel="noreferrer">{label}<span aria-hidden="true">↗</span></a>
          <p>{description}</p>
          {stage === 8 && snapshot.readiness.materialsReady && <a className={styles.exportDownload} aria-label={`Descargar HTML · ${label}`} href={exportUrl(audience, true)}>Descargar HTML</a>}
        </div>)}</div>
        {stage === 8 && !snapshot.readiness.materialsReady && <p role="status">La entrega se habilita cuando los materiales requeridos estén aprobados y vigentes.</p>}
        {stage === 8 && <DeliveryLivePanel controller={controller}/>}
      </>}
    </>}
  </section>;
}
