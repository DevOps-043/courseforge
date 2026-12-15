"use client";

import { useUnsavedWarning } from "@/hooks/useUnsavedWarning";
import { useState } from "react";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import type { AgendaSession, HybridRoute } from "../types/delivery.schemas";
import { agendaSchema, hybridRouteSchema } from "../types/delivery.schemas";
import { agendaIssues } from "../lib/delivery-policy";
import { hybridRouteIssues, routeTotals } from "../lib/hybrid-route";
import styles from "./delivery-ui.module.css";
import { initialAgenda } from "../lib/initial-agenda";
import { HybridLessonAssignments } from "./HybridLessonAssignments";

export function HybridRouteEditor({ controller }: { controller: CourseDeliveryController }) {
  const snapshot = controller.snapshot!;
  const document = snapshot.workspace.document;
  const [initial] = useState(() => initialAgenda(document, snapshot.lessons, snapshot.syllabusApproved));
  const [agenda, setAgenda] = useState<AgendaSession[]>(initial.agenda);
  const [route, setRoute] = useState<HybridRoute>(initial.route);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [original] = useState(() => JSON.stringify([agenda, route]));
  useUnsavedWarning(original !== JSON.stringify([agenda, route]));
  function remove(id: string) {
    setRoute(current => current.filter(item => (item.kind === "SYNCHRONOUS" ? item.sessionId : item.id) !== id));
    setAgenda(current => current.filter(session => session.id !== id));
    setAdded(current => current.filter(key => key !== id));
  }
  const totals = routeTotals(route, agenda);
  const issues = [...agendaIssues(agenda, snapshot.lessons, document.config.sessionCount, false), ...hybridRouteIssues(route, agenda, snapshot.lessons)];
  if (!agendaSchema.safeParse(agenda).success || !hybridRouteSchema.safeParse(route).success) issues.push("Completa títulos, objetivos, evidencias, selección de lecciones y duraciones válidas de cada tramo.");
  for (const [index, item] of route.entries()) {
    const empty = item.kind === "ASYNCHRONOUS" ? !item.lessonIds.length
      : !agenda.find(session => session.id === item.sessionId)?.coverage.length;
    if (empty) issues.push(`El tramo ${index + 1} está vacío. Asígnale una lección o quítalo del recorrido.`);
  }
  const updateSession = (id: string, value: Partial<AgendaSession>) => setAgenda(current => current.map(session => session.id === id ? { ...session, ...value } : session));
  const move = (index: number, offset: number) => setRoute(current => { const next = [...current]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next; });
  const setAsync = (index: number, patch: Partial<Extract<HybridRoute[number], { kind: "ASYNCHRONOUS" }>>) => setRoute(current => current.map((item, position) => position === index && item.kind === "ASYNCHRONOUS" ? { ...item, ...patch } : item));
  async function save() {
    setError("");
    try { await controller.command({ action: "SAVE", kind: "HYBRID_ROUTE", value: { agenda, route, syllabusHash: snapshot.syllabusHash } }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar el recorrido."); }
  }
  return <section aria-label="Recorrido del curso híbrido" className={styles.editor}>
    <h3>Recorrido del curso híbrido</h3>
    {document.syllabusHash && document.syllabusHash !== snapshot.syllabusHash &&
      <p role="alert">Cambió el temario. Comprueba los destinos antes de guardar. Se deberán revisar de nuevo los planes y materiales.</p>}
    {initial.proposed && <p role="status" className="rounded-lg border p-3">Propuesta editable según Base · {agenda.length} sesiones en vivo. Revisa los tiempos estimados de estudio y guarda el recorrido.</p>}
    <p role="status">Hub: {totals.synchronous} min · Academy: {totals.asynchronous} min · Total: {totals.synchronous + totals.asynchronous} min</p>
    <h4 className="text-lg font-semibold">1. Ajusta los tramos</h4>
    <p>Indica el instructor al publicar. Programa cada edición en Academy → Talleres híbridos y confirma sede o enlace y cupo con la organización.</p>
    <div className={styles.actions}>
      <button type="button" disabled={controller.busy || !snapshot.syllabusApproved || agenda.length >= 24} onClick={() => {
        const id = crypto.randomUUID();
        setAdded(current => [...current, id]);
        setAgenda(current => [...current, { id, title: "Sesión en vivo", minutes: document.config.sessionMinutes, objectives: [""], evidence: "", coverage: [] }]);
        setRoute(current => [...current, { kind: "SYNCHRONOUS", sessionId: id }]);
      }}>Añadir sesión en Hub</button>
      <button type="button" disabled={controller.busy || !snapshot.syllabusApproved || route.length >= 324} onClick={() => {
        const id = crypto.randomUUID();
        setAdded(current => [...current, id]);
        setRoute(current => [...current, { kind: "ASYNCHRONOUS", id, title: "Estudio en Academy", minutes: 60, lessonIds: [] }]);
      }}>Añadir tramo en Academy</button>
    </div>
    <div aria-live="polite" className="space-y-2">
    {added.map(id => {
      const position = route.findIndex(item => (item.kind === "SYNCHRONOUS" ? item.sessionId : item.id) === id);
      const item = route[position];
      return item && <div key={id} className={styles.actions}>
        <a href={`#tramo-${id}`}>Ver tramo {position + 1} · {item.kind === "SYNCHRONOUS" ? agenda.find(session => session.id === id)?.title : item.title}</a>
        <button type="button" disabled={controller.busy} onClick={() => remove(id)}>Quitar tramo {position + 1}</button>
      </div>;
    })}
    </div>
    {error && <p role="alert">{error}</p>}
    <HybridLessonAssignments agenda={agenda} route={route} lessons={snapshot.lessons} disabled={controller.busy || !snapshot.syllabusApproved}
      onChange={value => { setAgenda(value.agenda); setRoute(value.route); }} onError={setError} />
    <h4 className="border-t pt-5 text-lg font-semibold">3. Recorrido resultante</h4>
    <fieldset className={styles.routeList} disabled={controller.busy || !snapshot.syllabusApproved}>
      {route.map((item, index) => {
        const session = item.kind === "SYNCHRONOUS" ? agenda.find(value => value.id === item.sessionId) : undefined;
        const id = item.kind === "SYNCHRONOUS" ? item.sessionId : item.id;
        const selected = session ? session.coverage.map(coverage => coverage.lessonId) : item.kind === "ASYNCHRONOUS" ? item.lessonIds : [];
        return <details id={`tramo-${id}`} key={`${item.kind}-${id}`} className={styles.session} open={added.includes(id)}>
          <summary><span className={styles.sessionTitle}>{index + 1}. {item.kind === "SYNCHRONOUS" ? "Síncrono · Hub" : "Asíncrono · Academy"} · {session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "Sesión no encontrada")}</span>
            <small>{selected.length} lecciones · {session?.minutes ?? (item.kind === "ASYNCHRONOUS" ? item.minutes : 0)} min</small></summary>
          <div className={styles.sessionBody}>
            <label className={styles.field}>Título del tramo {index + 1}<input value={session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "")} maxLength={8000} onChange={event => session ? updateSession(id, { title: event.target.value }) : setAsync(index, { title: event.target.value })} /></label>
            <label className={styles.field}>Minutos del tramo {index + 1}<input type="number" min={session ? 15 : 1} max={session ? 480 : 4800} value={session?.minutes ?? (item.kind === "ASYNCHRONOUS" ? item.minutes : 0)} onChange={event => session ? updateSession(id, { minutes: Number(event.target.value) }) : setAsync(index, { minutes: Number(event.target.value) })} /></label>
            {session && <>
              <label className={styles.field}>Objetivos de la sesión {index + 1}, uno por línea<textarea value={session.objectives.join("\n")} onChange={event => updateSession(id, { objectives: event.target.value.split("\n") })} /></label>
              <label className={styles.field}>Evidencia de la sesión {index + 1}<textarea value={session.evidence} onChange={event => updateSession(id, { evidence: event.target.value })} /></label>
            </>}
            <details><summary>Consultar lecciones asignadas ({selected.length})</summary>
              <ul>{snapshot.lessons.filter(lesson => selected.includes(lesson.id)).map(lesson => <li key={lesson.id}>{lesson.title}</li>)}</ul>
            </details>
            <div className={styles.actions}>
              <button type="button" aria-label={`Subir tramo ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}>Subir</button>
              <button type="button" aria-label={`Bajar tramo ${index + 1}`} disabled={index === route.length - 1} onClick={() => move(index, 1)}>Bajar</button>
              <button type="button" aria-label={`Quitar tramo ${index + 1}`} onClick={() => remove(id)}>Quitar del borrador</button>
            </div>
          </div>
        </details>;
      })}
      <div className={styles.actions}>
        <button type="button" disabled={issues.length > 0} onClick={() => void save()}>Guardar recorrido híbrido</button>
      </div>
    </fieldset>
    {issues.length > 0 && <ul aria-label="Pendientes del recorrido">{[...new Set(issues)].map(issue => <li key={issue}>{issue}</li>)}</ul>}
    <p>Guardar actualiza la agenda y deja los planes y materiales pendientes de revisión. Para enviarlo a Academy, completa los pasos restantes y revisa los requisitos de Publicar.</p>
  </section>;
}
