"use client";

import { ReorderControls } from "@/components/ui/ReorderControls";
import { CalendarClock, ChevronDown, GraduationCap, Map as MapIcon, Plus, Radio, Trash2, Undo2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { AgendaSession, HybridRoute } from "../types/delivery.schemas";
import { addSegment } from "../lib/agenda-proposal";
import { routeTotals } from "../lib/hybrid-route";
import type { AgendaEditorProps } from "./agenda-editor.types";
import styles from "./delivery-ui.module.css";
import { HybridLessonAssignments } from "./HybridLessonAssignments";

export function HybridRouteEditor({ draft, change, config, lessons, readOnly = false }: AgendaEditorProps) {
  const { agenda, route } = draft;
  const editorId = useId();
  const assignmentsId = `${editorId}-asignaciones`;
  const routeId = `${editorId}-recorrido`;
  const [added, setAdded] = useState<string[]>([]);
  const list = useRef<HTMLFieldSetElement>(null);
  const lastAdded = added.find((id) =>
    route.some((item) => (item.kind === "SYNCHRONOUS" ? item.sessionId : item.id) === id),
  );
  const totals = routeTotals(route, agenda);
  const academyCount = route.filter((item) => item.kind === "ASYNCHRONOUS").length;
  const setAgenda = (update: (current: AgendaSession[]) => AgendaSession[]) => change({ agenda: update(agenda), route });
  const setRoute = (update: (current: HybridRoute) => HybridRoute) => change({ agenda, route: update(route) });
  const updateSession = (id: string, value: Partial<AgendaSession>) =>
    setAgenda((current) => current.map((session) => (session.id === id ? { ...session, ...value } : session)));
  const move = (index: number, offset: number) =>
    setRoute((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  const setAsync = (index: number, patch: Partial<Extract<HybridRoute[number], { kind: "ASYNCHRONOUS" }>>) =>
    setRoute((current) =>
      current.map((item, position) => (position === index && item.kind === "ASYNCHRONOUS" ? { ...item, ...patch } : item)),
    );
  function add(kind: HybridRoute[number]["kind"]) {
    const id = crypto.randomUUID();
    change(addSegment(draft, kind, config, id));
    setAdded((current) => [id, ...current]);
    requestAnimationFrame(() => {
      const details = list.current?.querySelector<HTMLDetailsElement>('[data-segment="' + id + '"]');
      if (details) details.open = true;
    });
  }
  function remove(id: string) {
    change({
      agenda: agenda.filter((session) => session.id !== id),
      route: route.filter((item) => (item.kind === "SYNCHRONOUS" ? item.sessionId : item.id) !== id),
    });
    setAdded((current) => current.filter((addedId) => addedId !== id));
  }
  return (
    <>
      <nav className={styles.segmented} aria-label="Secciones de la agenda híbrida">
        <a href={`#${assignmentsId}`}>Asignar lecciones</a>
        <a href={`#${routeId}`}>Ver recorrido</a>
      </nav>
      <HybridLessonAssignments id={assignmentsId} agenda={agenda} route={route} lessons={lessons} config={config} onChange={change} readOnly={readOnly} />
      <section className={styles.planner} aria-labelledby={routeId}>
        <header className={styles.plannerHeader}>
          <span className={styles.plannerIcon}><MapIcon size={20} aria-hidden="true" /></span>
          <div>
            <h3 id={routeId} tabIndex={-1} className={styles.plannerTitle}>Recorrido resultante</h3>
            <p className={styles.hint}>El orden en que el participante vive el curso entre Hub y Academy.</p>
          </div>
        </header>
        <div className={styles.statGrid} role="status" aria-label="Duración del recorrido">
          <div className={styles.stat} data-tone="hub"><span className={styles.statDot} aria-hidden="true" /><strong>{totals.synchronous} min</strong>
            <span>Hub · {agenda.length} {agenda.length === 1 ? "sesión" : "sesiones"}</span></div>
          <div className={styles.stat} data-tone="academy"><span className={styles.statDot} aria-hidden="true" /><strong>{totals.asynchronous} min</strong>
            <span>Academy · {academyCount} {academyCount === 1 ? "tramo" : "tramos"}</span></div>
          <div className={styles.stat} data-tone="total"><span className={styles.statDot} aria-hidden="true" /><strong>{totals.synchronous + totals.asynchronous} min</strong>
            <span>Total del recorrido</span></div>
        </div>
        <div className={styles.toolbar}>
          <button type="button" className={styles.button} disabled={readOnly || agenda.length >= 24 || route.length >= 324} onClick={() => add("SYNCHRONOUS")}>
            <Plus size={16} aria-hidden="true" />Añadir sesión en Hub
          </button>
          <button type="button" className={styles.button} disabled={readOnly || route.length >= 324} onClick={() => add("ASYNCHRONOUS")}>
            <Plus size={16} aria-hidden="true" />Añadir tramo en Academy
          </button>
          {lastAdded && (
            <button type="button" className={styles.button} data-variant="ghost" disabled={readOnly} onClick={() => remove(lastAdded)}>
              <Undo2 size={16} aria-hidden="true" />Deshacer último tramo añadido
            </button>
          )}
        </div>
        <fieldset ref={list} className={styles.sessionList} disabled={readOnly}>
          <legend className="sr-only">Tramos del recorrido</legend>
          {route.map((item, index) => {
            const session = item.kind === "SYNCHRONOUS" ? agenda.find((value) => value.id === item.sessionId) : undefined;
            const id = item.kind === "SYNCHRONOUS" ? item.sessionId : item.id;
            const live = item.kind === "SYNCHRONOUS";
            const selected = session
              ? session.coverage.map((coverage) => coverage.lessonId)
              : item.kind === "ASYNCHRONOUS"
                ? item.lessonIds
                : [];
            const minutes = session?.minutes ?? (item.kind === "ASYNCHRONOUS" ? item.minutes : 0);
            return (
              <details key={`${item.kind}-${id}`} className={styles.sessionCard} data-segment={id}>
                <summary className={styles.sessionSummary}>
                  <span className={styles.sessionIcon} data-tone={live ? "hub" : "academy"}>
                    {live ? <Radio size={18} aria-hidden="true" /> : <GraduationCap size={18} aria-hidden="true" />}
                  </span>
                  <span className={styles.sessionHeading}>
                    <strong>{session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "Sesión no encontrada")}</strong>
                    <span className={styles.sessionMeta}>
                      Tramo {index + 1} · {live ? "Hub en vivo" : "Academy a tu ritmo"} · {minutes} min · {selected.length} {selected.length === 1 ? "lección" : "lecciones"}
                    </span>
                  </span>
                  <span className={styles.sessionAside}><ChevronDown size={20} className={styles.chevron} aria-hidden="true" /></span>
                </summary>
                <div className={styles.sessionContent}>
                  <div className={styles.fieldRow}>
                    <label className={styles.formField}>
                      <span>Título del tramo {index + 1}</span>
                      <input
                        className={styles.control}
                        value={session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "")}
                        maxLength={8000}
                        onChange={(event) =>
                          session
                            ? updateSession(id, { title: event.target.value })
                            : setAsync(index, { title: event.target.value })
                        }
                      />
                    </label>
                    <label className={styles.formField}>
                      <span>Minutos del tramo {index + 1}</span>
                      <input
                        className={styles.control}
                        type="number"
                        min={session ? 15 : 1}
                        max={session ? 480 : 4800}
                        value={minutes}
                        onChange={(event) =>
                          session
                            ? updateSession(id, { minutes: Number(event.target.value) })
                            : setAsync(index, { minutes: Number(event.target.value) })
                        }
                      />
                    </label>
                  </div>
                  {session && (
                    <>
                      <label className={styles.formField}>
                        <span>Objetivos de la sesión {index + 1}, uno por línea</span>
                        <textarea
                          className={styles.control}
                          value={session.objectives.join("\n")}
                          onChange={(event) => updateSession(id, { objectives: event.target.value.split("\n") })}
                        />
                      </label>
                      <label className={styles.formField}>
                        <span>Evidencia de la sesión {index + 1}</span>
                        <textarea
                          className={styles.control}
                          value={session.evidence}
                          onChange={(event) => updateSession(id, { evidence: event.target.value })}
                        />
                      </label>
                    </>
                  )}
                  <p className={styles.hint}>
                    {session ? "Temas que se trabajarán en vivo" : "Lecciones que se estudiarán en Academy"}: <strong>{selected.length}</strong>
                    {" · "}<a className={styles.textLink} href={`#${assignmentsId}`}>Editar asignaciones por módulo</a>
                  </p>
                  <div className={styles.toolbar}>
                    <ReorderControls label={`tramo ${index + 1}`} canMoveUp={index > 0} canMoveDown={index < route.length - 1}
                      onMoveUp={() => move(index, -1)} onMoveDown={() => move(index, 1)} />
                    <button type="button" className={styles.button} data-variant="danger" aria-label={`Quitar tramo ${index + 1}`} onClick={() => remove(id)}>
                      <Trash2 size={15} aria-hidden="true" />Quitar del borrador
                    </button>
                  </div>
                </div>
              </details>
            );
          })}
        </fieldset>
        <details className={styles.disclosure}>
          <summary><CalendarClock size={16} aria-hidden="true" /><span>Programación y acceso al aula</span><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
          <div className={styles.disclosureBody}>
            <p className={styles.hint}>Indica el correo del instructor en <strong>Publicar</strong>. Tras la activación, programa fecha, hora y zona horaria en <strong>Academy → Talleres híbridos</strong>. En <strong>In Live</strong> se consultan participantes y se abre el aula de Hub.</p>
          </div>
        </details>
      </section>
    </>
  );
}
