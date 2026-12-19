"use client";

import { useId, useRef, useState } from "react";
import type { AgendaSession, HybridRoute } from "../types/delivery.schemas";
import { addSegment } from "../lib/agenda-proposal";
import { routeTotals } from "../lib/hybrid-route";
import type { AgendaEditorProps } from "./agenda-editor.types";
import styles from "./delivery-ui.module.css";
import { HybridLessonAssignments } from "./HybridLessonAssignments";

export function HybridRouteEditor({ draft, change, config, lessons }: AgendaEditorProps) {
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
      <nav className={styles.agendaNavigation} aria-label="Secciones de la agenda híbrida">
        <a href={`#${assignmentsId}`}>Asignar lecciones</a>
        <a href={`#${routeId}`}>Ver recorrido</a>
      </nav>
      <HybridLessonAssignments id={assignmentsId} agenda={agenda} route={route} lessons={lessons} config={config} onChange={change} />
      <section className={styles.routeResult} aria-labelledby={routeId}>
        <div>
          <h3 id={routeId} tabIndex={-1}>Recorrido resultante</h3>
          <p role="status">
            Hub · {agenda.length} {agenda.length === 1 ? "sesión" : "sesiones"} · {totals.synchronous} min
            {" | "}Academy · {academyCount} {academyCount === 1 ? "tramo" : "tramos"} · {totals.asynchronous} min
            {" | "}Total · {totals.synchronous + totals.asynchronous} min
          </p>
        </div>
        <div className={styles.actions}>
          <button type="button" disabled={agenda.length >= 24 || route.length >= 324} onClick={() => add("SYNCHRONOUS")}>
            Añadir sesión en Hub
          </button>
          <button type="button" disabled={route.length >= 324} onClick={() => add("ASYNCHRONOUS")}>
            Añadir tramo en Academy
          </button>
          {lastAdded && (
            <button type="button" onClick={() => remove(lastAdded)}>
              Deshacer último tramo añadido
            </button>
          )}
        </div>
        <fieldset ref={list} className={styles.routeList}>
          {route.map((item, index) => {
            const session = item.kind === "SYNCHRONOUS" ? agenda.find((value) => value.id === item.sessionId) : undefined;
            const id = item.kind === "SYNCHRONOUS" ? item.sessionId : item.id;
            const selected = session
              ? session.coverage.map((coverage) => coverage.lessonId)
              : item.kind === "ASYNCHRONOUS"
                ? item.lessonIds
                : [];
            return (
              <details key={`${item.kind}-${id}`} className={styles.session} data-segment={id}>
                <summary>
                  <span className={styles.sessionTitle}>
                    {session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "Sesión no encontrada")}
                  </span>
                  <small>{index + 1} · {item.kind === "SYNCHRONOUS" ? "Hub en vivo" : "Academy a tu ritmo"} · {selected.length} {selected.length === 1 ? "lección" : "lecciones"}</small>
                </summary>
                <div className={styles.sessionBody}>
                  <label className={styles.field}>
                    Título del tramo {index + 1}
                    <input
                      value={session?.title || (item.kind === "ASYNCHRONOUS" ? item.title : "")}
                      maxLength={8000}
                      onChange={(event) =>
                        session
                          ? updateSession(id, { title: event.target.value })
                          : setAsync(index, { title: event.target.value })
                      }
                    />
                  </label>
                  <label className={styles.field}>
                    Minutos del tramo {index + 1}
                    <input
                      type="number"
                      min={session ? 15 : 1}
                      max={session ? 480 : 4800}
                      value={session?.minutes ?? (item.kind === "ASYNCHRONOUS" ? item.minutes : 0)}
                      onChange={(event) =>
                        session
                          ? updateSession(id, { minutes: Number(event.target.value) })
                          : setAsync(index, { minutes: Number(event.target.value) })
                      }
                    />
                  </label>
                  {session && (
                    <>
                      <label className={styles.field}>
                        Objetivos de la sesión {index + 1}, uno por línea
                        <textarea
                          value={session.objectives.join("\n")}
                          onChange={(event) => updateSession(id, { objectives: event.target.value.split("\n") })}
                        />
                      </label>
                      <label className={styles.field}>
                        Evidencia de la sesión {index + 1}
                        <textarea
                          value={session.evidence}
                          onChange={(event) => updateSession(id, { evidence: event.target.value })}
                        />
                      </label>
                    </>
                  )}
                  <div>
                    <p>
                      {session ? "Temas que se trabajarán en vivo" : "Lecciones que se estudiarán en Academy"}: {selected.length}
                    </p>

                    <a href={`#${assignmentsId}`}>Editar asignaciones por módulo</a>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      aria-label={`Subir tramo ${index + 1}`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      aria-label={`Bajar tramo ${index + 1}`}
                      disabled={index === route.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Bajar
                    </button>
                    <button type="button" aria-label={`Quitar tramo ${index + 1}`} onClick={() => remove(id)}>
                      Quitar del borrador
                    </button>
                  </div>
                </div>
              </details>
            );
          })}
        </fieldset>
        <details className={styles.fieldGroup}>
          <summary>Programación y acceso al aula</summary>
          <p>Indica el correo del instructor en <strong>Publicar</strong>. Tras la activación, programa fecha, hora y zona horaria en <strong>Academy → Talleres híbridos</strong>. En <strong>In Live</strong> se consultan participantes y se abre el aula de Hub.</p>
        </details>
      </section>
    </>
  );
}
