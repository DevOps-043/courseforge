"use client";

import type { AgendaSession } from "../types/delivery.schemas";
import type { AgendaEditorProps } from "./agenda-editor.types";
import { lessonGroups } from "../lib/agenda-proposal";
import styles from "./delivery-ui.module.css";

export function DeliveryAgendaEditor({ draft, lessons, change }: AgendaEditorProps) {
  const { agenda } = draft;
  const setAgenda = (update: (items: AgendaSession[]) => AgendaSession[]) => change({ ...draft, agenda: update(agenda) });
  const update = (id: string, patch: Partial<AgendaSession>) =>
    setAgenda((current) => current.map((session) => (session.id === id ? { ...session, ...patch } : session)));

  return (
    <div className={styles.editor}>
      <h3>Reparto de lecciones</h3>
      {lessonGroups(lessons).map((group) => (
        <section key={group[0].id} className={styles.moduleGroup}>
          <h4>{group[0].module}</h4>
          <label className={styles.field}>
            Mover todo el módulo a una sesión
            <select
              value=""
              onChange={(event) => {
                const target = event.target.value;
                const ids = new Set(group.map((lesson) => lesson.id));
                setAgenda((current) =>
                  current.map((session) => ({
                    ...session,
                    coverage: [
                      ...session.coverage.filter((item) => !ids.has(item.lessonId)),
                      ...(session.id === target
                        ? group.map((lesson) => ({
                            lessonId: lesson.id,
                            review: false,
                            scope:
                              session.coverage.find((item) => item.lessonId === lesson.id)?.scope ||
                              lesson.objective ||
                              lesson.title,
                          }))
                        : []),
                    ],
                  })),
                );
              }}
            >
              <option disabled value="">
                Elegir sesión
              </option>
              {agenda.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.title}
                </option>
              ))}
            </select>
          </label>
          {group.map((lesson) => (
            <details className={styles.session} key={lesson.id}>
              <summary>
                <span className={styles.sessionTitle}>{lesson.title}</span>
                <small>
                  {agenda
                    .filter((s) => s.coverage.some((c) => c.lessonId === lesson.id))
                    .map((s) => s.title)
                    .join(", ") || "Sin sesión"}
                </small>
              </summary>
              <div className={styles.sessionBody}>
                {agenda.map((session) => (
                  <label key={session.id}>
                    <input
                      type="checkbox"
                      checked={session.coverage.some((c) => c.lessonId === lesson.id)}
                      onChange={(event) =>
                        update(session.id, {
                          coverage: event.target.checked
                            ? [
                                ...session.coverage,
                                { lessonId: lesson.id, scope: lesson.objective || lesson.title, review: false },
                              ]
                            : session.coverage.filter((c) => c.lessonId !== lesson.id),
                        })
                      }
                    />{" "}
                    {session.title}
                  </label>
                ))}
              </div>
            </details>
          ))}
        </section>
      ))}
      <h3>Sesiones resultantes</h3>
      {agenda.map((session, index) => (
        <details key={session.id} className="rounded-lg border p-3">
          <summary className="cursor-pointer font-semibold">
            {index + 1}. {session.title} · {session.minutes} min
          </summary>
          <label className="mt-3 block">
            Título
            <input
              className="block w-full rounded border bg-transparent p-2"
              value={session.title}
              onChange={(event) => update(session.id, { title: event.target.value })}
            />
          </label>
          <label className="block">
            Duración en minutos
            <input
              type="number"
              min="15"
              max="480"
              className="block rounded border bg-transparent p-2"
              value={session.minutes}
              onChange={(event) => update(session.id, { minutes: Number(event.target.value) })}
            />
          </label>
          <label className="block">
            Objetivos, uno por línea
            <textarea
              className="block w-full rounded border bg-transparent p-2"
              value={session.objectives.join("\n")}
              onChange={(event) => update(session.id, { objectives: event.target.value.split("\n") })}
            />
          </label>
          <label className="block">
            Evidencia principal
            <textarea
              className="block w-full rounded border bg-transparent p-2"
              value={session.evidence}
              onChange={(event) => update(session.id, { evidence: event.target.value })}
            />
          </label>
          <fieldset className="my-3 space-y-2">
            <legend className="font-medium">Cobertura del temario</legend>
            {lessons.map((lesson) => {
              const coverage = session.coverage.find((item) => item.lessonId === lesson.id);
              if (!coverage) return null;
              return (
                <div key={lesson.id} className="rounded border p-2">
                  <strong>{lesson.title}</strong>
                  <label className="block text-sm">
                    Alcance
                    <textarea
                      className="block w-full rounded border bg-transparent p-2"
                      value={coverage.scope}
                      onChange={(event) =>
                        update(session.id, {
                          coverage: session.coverage.map((item) =>
                            item.lessonId === lesson.id ? { ...item, scope: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={coverage.review}
                      onChange={(event) =>
                        update(session.id, {
                          coverage: session.coverage.map((item) =>
                            item.lessonId === lesson.id ? { ...item, review: event.target.checked } : item,
                          ),
                        })
                      }
                    />{" "}
                    Repaso de contenido cubierto en otra sesión
                  </label>
                </div>
              );
            })}
          </fieldset>
          <button
            disabled={index === 0}
            className="rounded border px-3 py-1"
            onClick={() =>
              setAgenda((current) => {
                const next = [...current];
                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                return next;
              })
            }
          >
            Subir sesión
          </button>
        </details>
      ))}
    </div>
  );
}
