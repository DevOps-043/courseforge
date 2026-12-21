"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { ReorderControls } from "@/components/ui/ReorderControls";
import { Check, ChevronDown, ListChecks, Radio } from "lucide-react";
import type { AgendaSession, CurriculumLesson } from "../types/delivery.schemas";
import type { AgendaEditorProps } from "./agenda-editor.types";
import { lessonGroups } from "../lib/agenda-proposal";
import styles from "./delivery-ui.module.css";

function swap<T>(items: T[], from: number, to: number) {
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function DeliveryAgendaEditor({ draft, lessons, change, readOnly = false }: AgendaEditorProps) {
  const { agenda } = draft;
  const setAgenda = (update: (items: AgendaSession[]) => AgendaSession[]) => change({ ...draft, agenda: update(agenda) });
  const update = (id: string, patch: Partial<AgendaSession>) =>
    setAgenda((current) => current.map((session) => (session.id === id ? { ...session, ...patch } : session)));
  const moveModule = (group: CurriculumLesson[], target: string) => {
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
                scope: session.coverage.find((item) => item.lessonId === lesson.id)?.scope || lesson.objective || lesson.title,
              }))
            : []),
        ],
      })),
    );
  };
  const sessionOptions = agenda.map((session) => ({ value: session.id, label: session.title }));

  return (
    <>
      <section className={styles.planner} aria-labelledby="reparto-lecciones">
        <header className={styles.plannerHeader}>
          <span className={styles.plannerIcon}><ListChecks size={20} aria-hidden="true" /></span>
          <div>
            <h3 id="reparto-lecciones" className={styles.plannerTitle}>Reparto de lecciones</h3>
            <p className={styles.hint}>Mueve un módulo completo a una sesión o elige, lección por lección, en qué sesiones se trabaja.</p>
          </div>
        </header>
        <div className={styles.moduleList}>
          {lessonGroups(lessons).map((group) => (
            <details key={group[0].id} className={styles.moduleCard}>
              <summary>
                <span className={styles.moduleIndex} aria-hidden="true">{(group[0].moduleIndex ?? 0) + 1}</span>
                <span className={styles.moduleName}>{group[0].module}</span>
                <span className={styles.pill}>{group.length} {group.length === 1 ? "lección" : "lecciones"}</span>
                <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
              </summary>
              <fieldset className={styles.moduleBody} disabled={readOnly}>
                <div className={styles.moduleBulk}>
                  <span>Mover todo el módulo a una sesión</span>
                  <EngineSelect aria-label={"Sesión para todo el módulo " + group[0].module} placeholder="Elegir sesión" value=""
                    disabled={readOnly} options={sessionOptions} onValueChange={(target) => moveModule(group, target)} />
                </div>
                {group.map((lesson) => {
                  const assigned = agenda.filter((session) => session.coverage.some((item) => item.lessonId === lesson.id));
                  return (
                    <div key={lesson.id} className={styles.lessonRow}>
                      <div className={styles.lessonMain}>
                        <strong>{lesson.title}</strong>
                        <span className={styles.pill} data-tone={assigned.length ? "ready" : "warning"}>
                          {assigned.length ? `${assigned.length} ${assigned.length === 1 ? "sesión" : "sesiones"}` : "Sin sesión"}
                        </span>
                      </div>
                      <fieldset className={styles.chips}>
                        <legend className="sr-only">Sesiones de {lesson.title}</legend>
                        {agenda.map((session) => {
                          const checked = session.coverage.some((item) => item.lessonId === lesson.id);
                          return (
                            <label key={session.id} className={styles.chip}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(event) =>
                                  update(session.id, {
                                    coverage: event.target.checked
                                      ? [...session.coverage, { lessonId: lesson.id, scope: lesson.objective || lesson.title, review: false }]
                                      : session.coverage.filter((item) => item.lessonId !== lesson.id),
                                  })
                                }
                              />
                              {checked && <Check size={13} aria-hidden="true" />}<span>{session.title}</span>
                            </label>
                          );
                        })}
                      </fieldset>
                    </div>
                  );
                })}
              </fieldset>
            </details>
          ))}
        </div>
      </section>
      <section className={styles.planner} aria-labelledby="sesiones-resultantes">
        <header className={styles.plannerHeader}>
          <span className={styles.plannerIcon}><Radio size={20} aria-hidden="true" /></span>
          <div>
            <h3 id="sesiones-resultantes" className={styles.plannerTitle}>Sesiones resultantes</h3>
            <p className={styles.hint}>Ajusta título, duración, objetivos, evidencia y alcance de cada sesión.</p>
          </div>
        </header>
        <fieldset className={styles.sessionList} disabled={readOnly}>
          <legend className="sr-only">Sesiones</legend>
          {agenda.map((session, index) => (
            <details key={session.id} className={styles.sessionCard}>
              <summary className={styles.sessionSummary}>
                <span className={styles.sessionIcon} data-tone="hub"><Radio size={18} aria-hidden="true" /></span>
                <span className={styles.sessionHeading}>
                  <strong>{session.title}</strong>
                  <span className={styles.sessionMeta}>
                    Sesión {index + 1} · {session.minutes} min · {session.coverage.length} {session.coverage.length === 1 ? "lección" : "lecciones"}
                  </span>
                </span>
                <span className={styles.sessionAside}><ChevronDown size={20} className={styles.chevron} aria-hidden="true" /></span>
              </summary>
              <div className={styles.sessionContent}>
                <div className={styles.fieldRow}>
                  <label className={styles.formField}>
                    <span>Título</span>
                    <input className={styles.control} value={session.title} onChange={(event) => update(session.id, { title: event.target.value })} />
                  </label>
                  <label className={styles.formField}>
                    <span>Duración en minutos</span>
                    <input className={styles.control} type="number" min="15" max="480" value={session.minutes}
                      onChange={(event) => update(session.id, { minutes: Number(event.target.value) })} />
                  </label>
                </div>
                <label className={styles.formField}>
                  <span>Objetivos, uno por línea</span>
                  <textarea className={styles.control} value={session.objectives.join("\n")}
                    onChange={(event) => update(session.id, { objectives: event.target.value.split("\n") })} />
                </label>
                <label className={styles.formField}>
                  <span>Evidencia principal</span>
                  <textarea className={styles.control} value={session.evidence} onChange={(event) => update(session.id, { evidence: event.target.value })} />
                </label>
                <div className={styles.fieldSet}>
                  <p className={styles.sectionLabel}>Cobertura del temario</p>
                  {lessons.map((lesson) => {
                    const coverage = session.coverage.find((item) => item.lessonId === lesson.id);
                    if (!coverage) return null;
                    return (
                      <div key={lesson.id} className={styles.coverageItem}>
                        <strong>{lesson.title}</strong>
                        <label className={styles.formField}>
                          <span>Alcance</span>
                          <textarea
                            className={styles.control}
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
                        <label className={styles.toggleField}>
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
                          />
                          Repaso de contenido cubierto en otra sesión
                        </label>
                      </div>
                    );
                  })}
                </div>
                <div className={styles.toolbar}>
                  <ReorderControls label={`sesión ${index + 1}`} canMoveUp={index > 0} canMoveDown={index < agenda.length - 1}
                    onMoveUp={() => setAgenda((current) => swap(current, index, index - 1))}
                    onMoveDown={() => setAgenda((current) => swap(current, index, index + 1))} />
                </div>
              </div>
            </details>
          ))}
        </fieldset>
      </section>
    </>
  );
}
