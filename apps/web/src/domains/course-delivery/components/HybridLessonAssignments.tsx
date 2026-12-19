"use client";

import { useState } from "react";
import type { AgendaSession, CurriculumLesson, DeliveryConfig, HybridRoute } from "../types/delivery.schemas";
import { assignGroup, lessonGroups, type Destination } from "../lib/agenda-proposal";
import { lessonAssignment, type LessonAssignmentTargets, type LessonDestination } from "../lib/hybrid-lesson-assignment";
import styles from "./delivery-ui.module.css";

export function HybridLessonAssignments({
  agenda,
  route,
  lessons,
  config,
  onChange,
  id,
}: {
  agenda: AgendaSession[];
  route: HybridRoute;
  lessons: CurriculumLesson[];
  config: DeliveryConfig;
  onChange: (value: { agenda: AgendaSession[]; route: HybridRoute }) => void;
  id: string;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LessonDestination | "ALL">("ALL");
  const filtering = Boolean(search.trim()) || filter !== "ALL";
  const counts = lessons.map((lesson) => lessonAssignment(agenda, route, lesson.id).destination);
  const visible = new Set(
    lessons.filter(
      (lesson) =>
        `${lesson.module} ${lesson.title}`.toLocaleLowerCase("es").includes(search.trim().toLocaleLowerCase("es")) &&
        (filter === "ALL" || lessonAssignment(agenda, route, lesson.id).destination === filter),
    ),
  );
  const [error, setError] = useState<{ id: string; message: string }>();
  function assign(
    group: CurriculumLesson[],
    moduleLessons: CurriculumLesson[],
    destination: Destination,
    id: string,
    targets?: LessonAssignmentTargets,
  ) {
    try {
      onChange(assignGroup({ agenda, route }, group, destination, config, [crypto.randomUUID(), crypto.randomUUID()], targets, moduleLessons));
      setError(undefined);
    } catch (failure) {
      setError({ id, message: failure instanceof Error ? failure.message : "No se pudo cambiar la asignación." });
    }
  }
  const options = (
    <>
      <option value="SYNCHRONOUS">Solo Hub</option>
      <option value="ASYNCHRONOUS">Solo Academy</option>
      <option value="SHARED">Compartida</option>
    </>
  );
  return (
    <fieldset className={styles.assignmentList} id={id} tabIndex={-1}>
      <legend>Asignar lecciones por módulo</legend>
      <p>Abre un módulo, aplica un destino a todas sus lecciones y ajusta las excepciones en cada fila.</p>
      <details className={styles.fieldGroup}>
        <summary>Qué significa cada destino</summary>
        <div className={styles.destinationHelp}>
          <p><strong>Solo Hub.</strong> Solo en vivo, como un debate facilitado.</p>
          <p><strong>Solo Academy.</strong> Solo a ritmo propio, como una lectura introductoria.</p>
          <p><strong>Compartida.</strong> La misma lección en ambos destinos, como un video en Academy y su práctica en Hub.</p>
        </div>
      </details>
      <p role="status">
        Solo Hub: {counts.filter((item) => item === "SYNCHRONOUS").length} · Solo Academy:{" "}
        {counts.filter((item) => item === "ASYNCHRONOUS").length} · Compartidas:{" "}
        {counts.filter((item) => item === "SHARED").length} · Sin asignar: {counts.filter((item) => item === "PENDING").length}
      </p>
      <div className={styles.agendaFilters}>
        <label className={styles.field}>
          Buscar lección
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className={styles.field}>
          Filtrar por destino
          <select value={filter} onChange={(event) => setFilter(event.target.value as LessonDestination | "ALL")}>
            <option value="ALL">Todos los destinos</option>
            <option value="SYNCHRONOUS">Solo Hub</option>
            <option value="ASYNCHRONOUS">Solo Academy</option>
            <option value="SHARED">Compartidas</option>
            <option value="PENDING">Sin asignar</option>
          </select>
        </label>
      </div>
      {!visible.size && <p role="status">No hay lecciones que coincidan con estos filtros.</p>}
      {lessonGroups(lessons).map((group) => {
        const moduleTitle = group[0].module;
        const key = "module-" + (group[0].moduleIndex ?? moduleTitle);
        const matches = group.filter((lesson) => visible.has(lesson));
        if (!matches.length) return null;
        return (
          <details className={styles.moduleGroup} key={key} open={filtering || undefined}>
            <summary>
              <strong>{moduleTitle}</strong>{" "}
              <small>{filtering ? `${matches.length} de ${group.length}` : group.length} {group.length === 1 ? "lección" : "lecciones"}</small>
            </summary>
            <label className={styles.field}>
              Aplicar a todo el módulo ({group.length} lecciones)
              <select
                aria-label={"Destino de todo el módulo " + moduleTitle}
                value=""
                onChange={(event) => assign(group, group, event.target.value as Destination, key)}
              >
                <option value="" disabled>
                  Elegir destino para todas
                </option>
                {options}
              </select>
            </label>
            {error?.id === key && <p role="alert">{error.message}</p>}
            {matches.map((lesson) => {
              const assignment = lessonAssignment(agenda, route, lesson.id);
              const singleSession = assignment.sessionIds.length === 1
                ? agenda.find((session) => session.id === assignment.sessionIds[0]) : undefined;
              return (
                <div key={lesson.id} className={styles.assignmentRow}>
                  <strong>{lesson.title}</strong>
                  <label className={styles.field}>
                    Destino
                    <select
                      aria-label={"Destino de " + lesson.title}
                      value={assignment.destination}
                      onChange={(event) => assign([lesson], group, event.target.value as Destination, lesson.id)}
                    >
                      <option value="PENDING" disabled>
                        Sin asignar
                      </option>
                      {options}
                    </select>
                  </label>
                  {error?.id === lesson.id && <p role="alert">{error.message}</p>}
                  {assignment.sessionIds.length > 0 && (
                    <details>
                      <summary>
                        Hub · {singleSession?.title ?? `${assignment.sessionIds.length} sesiones`}
                      </summary>
                      <fieldset>
                        <legend className="sr-only">Sesiones de Hub · {lesson.title}</legend>
                        {agenda.map((session) => (
                          <label key={session.id} className={styles.field}>
                            <span>
                              <input
                                type="checkbox"
                                checked={assignment.sessionIds.includes(session.id)}
                                onChange={(event) =>
                                  assign([lesson], group, assignment.destination as Destination, lesson.id, {
                                    sessionIds: event.target.checked
                                      ? [...assignment.sessionIds, session.id]
                                      : assignment.sessionIds.filter((id) => id !== session.id),
                                  })
                                }
                              />{" "}
                              {session.title}
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    </details>
                  )}
                  {assignment.blockIds.length > 0 && (
                    <label className={styles.field}>
                      Tramo de Academy
                      <select
                        aria-label={"Tramo de Academy de " + lesson.title}
                        value={assignment.blockIds[0]}
                        onChange={(event) =>
                          assign([lesson], group, assignment.destination as Destination, lesson.id, { blockId: event.target.value })
                        }
                      >
                        {route.flatMap((item) =>
                          item.kind === "ASYNCHRONOUS"
                            ? [
                                <option key={item.id} value={item.id}>
                                  {item.title}
                                </option>,
                              ]
                            : [],
                        )}
                      </select>
                    </label>
                  )}
                </div>
              );
            })}
          </details>
        );
      })}
    </fieldset>
  );
}
