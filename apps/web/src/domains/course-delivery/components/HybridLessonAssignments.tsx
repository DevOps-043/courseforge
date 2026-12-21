"use client";

import { EngineSelect, type EngineSelectOption } from "@/components/ui/EngineSelect";
import { AlertTriangle, ChevronDown, Filter, HelpCircle, ListChecks, Search } from "lucide-react";
import { useState } from "react";
import type { AgendaSession, CurriculumLesson, DeliveryConfig, HybridRoute } from "../types/delivery.schemas";
import { assignGroup, lessonGroups, type Destination } from "../lib/agenda-proposal";
import { lessonAssignment, type LessonAssignmentTargets, type LessonDestination } from "../lib/hybrid-lesson-assignment";
import styles from "./delivery-ui.module.css";

const DESTINATIONS: EngineSelectOption[] = [
  { value: "SYNCHRONOUS", label: "Solo Hub", description: "En vivo con el facilitador" },
  { value: "ASYNCHRONOUS", label: "Solo Academy", description: "A ritmo propio" },
  { value: "SHARED", label: "Compartida", description: "Academy prepara y Hub practica" },
];
const FILTERS: EngineSelectOption[] = [
  { value: "ALL", label: "Todos los destinos" },
  { value: "SYNCHRONOUS", label: "Solo Hub" },
  { value: "ASYNCHRONOUS", label: "Solo Academy" },
  { value: "SHARED", label: "Compartidas" },
  { value: "PENDING", label: "Sin asignar" },
];

export function HybridLessonAssignments({
  agenda,
  route,
  lessons,
  config,
  onChange,
  id,
  readOnly = false,
}: {
  agenda: AgendaSession[];
  route: HybridRoute;
  lessons: CurriculumLesson[];
  config: DeliveryConfig;
  onChange: (value: { agenda: AgendaSession[]; route: HybridRoute }) => void;
  id: string;
  readOnly?: boolean;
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
  const academyBlocks = route.flatMap((item) => (item.kind === "ASYNCHRONOUS" ? [{ value: item.id, label: item.title }] : []));
  const stats = [
    { tone: "hub", label: "Solo Hub", value: counts.filter((item) => item === "SYNCHRONOUS").length },
    { tone: "academy", label: "Solo Academy", value: counts.filter((item) => item === "ASYNCHRONOUS").length },
    { tone: "shared", label: "Compartidas", value: counts.filter((item) => item === "SHARED").length },
    { tone: "pending", label: "Sin asignar", value: counts.filter((item) => item === "PENDING").length },
  ];
  return (
    <section className={styles.planner} id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <header className={styles.plannerHeader}>
        <span className={styles.plannerIcon}><ListChecks size={20} aria-hidden="true" /></span>
        <div>
          <h3 id={`${id}-title`} className={styles.plannerTitle}>Asignar lecciones por módulo</h3>
          <p className={styles.hint}>Abre un módulo, aplica un destino a todas sus lecciones y ajusta las excepciones en cada fila.</p>
        </div>
      </header>
      <div className={styles.statGrid} role="status" aria-label="Resumen de destinos">
        {stats.map((stat) => (
          <div key={stat.tone} className={styles.stat} data-tone={stat.tone}>
            <span className={styles.statDot} aria-hidden="true" />
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </div>
        ))}
      </div>
      <details className={styles.disclosure}>
        <summary><HelpCircle size={16} aria-hidden="true" /><span>Qué significa cada destino</span><ChevronDown size={16} className={styles.chevron} aria-hidden="true" /></summary>
        <div className={`${styles.disclosureBody} ${styles.destinationHelp}`}>
          <p><strong>Solo Hub.</strong> Solo en vivo, como un debate facilitado.</p>
          <p><strong>Solo Academy.</strong> Solo a ritmo propio, como una lectura introductoria.</p>
          <p><strong>Compartida.</strong> La misma lección en ambos destinos, como un video en Academy y su práctica en Hub.</p>
        </div>
      </details>
      <div className={styles.filterBar}>
        <label className={styles.searchField}>
          <Search size={16} aria-hidden="true" />
          <input type="search" className={styles.searchInput} placeholder="Buscar lección o módulo" aria-label="Buscar lección"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <EngineSelect aria-label="Filtrar por destino" icon={<Filter size={15} aria-hidden="true" />} value={filter} options={FILTERS}
          onValueChange={(value) => setFilter(value as LessonDestination | "ALL")} />
      </div>
      {!visible.size && <p role="status" className={styles.hint}>No hay lecciones que coincidan con estos filtros.</p>}
      <div className={styles.moduleList}>
        {lessonGroups(lessons).map((group) => {
          const moduleTitle = group[0].module;
          const key = "module-" + (group[0].moduleIndex ?? moduleTitle);
          const matches = group.filter((lesson) => visible.has(lesson));
          if (!matches.length) return null;
          return (
            <details className={styles.moduleCard} key={`${key}-${filtering}`} open={filtering || undefined}>
              <summary>
                <span className={styles.moduleIndex} aria-hidden="true">{(group[0].moduleIndex ?? 0) + 1}</span>
                <span className={styles.moduleName}>{moduleTitle}</span>
                <span className={styles.pill}>{filtering ? `${matches.length} de ${group.length}` : group.length} {group.length === 1 ? "lección" : "lecciones"}</span>
                <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
              </summary>
              <fieldset className={styles.moduleBody} disabled={readOnly}>
                <div className={styles.moduleBulk}>
                  <span>Aplicar a todo el módulo</span>
                  <EngineSelect aria-label={"Destino de todo el módulo " + moduleTitle} placeholder="Elegir destino para todas" value=""
                    disabled={readOnly} options={DESTINATIONS} onValueChange={(value) => assign(group, group, value as Destination, key)} />
                </div>
                {error?.id === key && <p role="alert" data-tone="warning" className={styles.inlineStatus}><AlertTriangle size={14} aria-hidden="true" />{error.message}</p>}
                {matches.map((lesson) => {
                  const assignment = lessonAssignment(agenda, route, lesson.id);
                  const singleSession = assignment.sessionIds.length === 1
                    ? agenda.find((session) => session.id === assignment.sessionIds[0]) : undefined;
                  return (
                    <div key={lesson.id} className={styles.lessonRow}>
                      <div className={styles.lessonMain}>
                        <strong>{lesson.title}</strong>
                        <EngineSelect aria-label={"Destino de " + lesson.title} value={assignment.destination} disabled={readOnly} size="compact"
                          options={[{ value: "PENDING", label: "Sin asignar", disabled: true }, ...DESTINATIONS]}
                          onValueChange={(value) => assign([lesson], group, value as Destination, lesson.id)} />
                      </div>
                      {error?.id === lesson.id && <p role="alert" data-tone="warning" className={styles.inlineStatus}><AlertTriangle size={14} aria-hidden="true" />{error.message}</p>}
                      {(assignment.sessionIds.length > 0 || assignment.blockIds.length > 0) && <div className={styles.lessonTargets}>
                        {assignment.sessionIds.length > 0 && (
                          <details className={styles.targetPicker}>
                            <summary>Hub · {singleSession?.title ?? `${assignment.sessionIds.length} sesiones`}<ChevronDown size={14} className={styles.chevron} aria-hidden="true" /></summary>
                            <fieldset className={styles.chips}>
                              <legend className="sr-only">Sesiones de Hub · {lesson.title}</legend>
                              {agenda.map((session) => (
                                <label key={session.id} className={styles.chip}>
                                  <input type="checkbox" checked={assignment.sessionIds.includes(session.id)}
                                    onChange={(event) =>
                                      assign([lesson], group, assignment.destination as Destination, lesson.id, {
                                        sessionIds: event.target.checked
                                          ? [...assignment.sessionIds, session.id]
                                          : assignment.sessionIds.filter((id) => id !== session.id),
                                      })} />
                                  <span>{session.title}</span>
                                </label>
                              ))}
                            </fieldset>
                          </details>
                        )}
                        {assignment.blockIds.length > 0 && (
                          <div className={styles.targetField}>
                            <span>Tramo de Academy</span>
                            <EngineSelect aria-label={"Tramo de Academy de " + lesson.title} value={assignment.blockIds[0]} options={academyBlocks}
                              disabled={readOnly} size="compact"
                              onValueChange={(value) => assign([lesson], group, assignment.destination as Destination, lesson.id, { blockId: value })} />
                          </div>
                        )}
                      </div>}
                    </div>
                  );
                })}
              </fieldset>
            </details>
          );
        })}
      </div>
    </section>
  );
}
