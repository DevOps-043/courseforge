import { DELIVERY_LIMITS as limits } from "../config/delivery.config";
import type { AgendaSession, CurriculumLesson, DeliveryConfig, HybridRoute } from "../types/delivery.schemas";
import { assignLessonDestination, type LessonAssignmentTargets, type LessonDestination } from "./hybrid-lesson-assignment";

export type AgendaDraft = { agenda: AgendaSession[]; route: HybridRoute };
export type Destination = Exclude<LessonDestination, "PENDING">;

export function lessonGroups(lessons: CurriculumLesson[]) {
  const modules = new Map<string | number, CurriculumLesson[]>();
  for (const lesson of lessons) {
    const key = lesson.moduleIndex ?? lesson.module;
    const group = modules.get(key) ?? [];
    group.push(lesson);
    modules.set(key, group);
  }
  return [...modules.values()];
}

function sessionFor(group: CurriculumLesson[], minutes: number, id: string, index: number, review = false): AgendaSession {
  const first = group[0];
  const subject = first?.title || "Sesión en vivo";
  return {
    id,
    minutes,
    title: ((review ? "Repaso " : "Sesión ") + (index + 1) + " · " + subject).slice(0, limits.text),
    objectives: first ? [...new Set(group.map((l) => l.objective || l.title))].slice(0, 20) : [""],
    evidence: first ? ("Resolución de un caso práctico sobre " + subject).slice(0, limits.text) : "",
    coverage: group.map((l) => ({ lessonId: l.id, scope: l.objective || l.title, review })),
  };
}

function studyFor(group: CurriculumLesson[], id: string, index: number) {
  return {
    kind: "ASYNCHRONOUS" as const,
    id,
    minutes: 60,
    title: ("Estudio " + (index + 1) + " · " + (group[0]?.module || "Academy")).slice(0, limits.text),
    lessonIds: group.map((l) => l.id),
  };
}

/** Los UUID vienen del editor para poder reproducir la propuesta sin efectos externos. */
export function proposeAgenda(config: DeliveryConfig, lessons: CurriculumLesson[], ids: string[]): AgendaDraft {
  if (!lessons.length) throw new Error("Añade lecciones al temario antes de proponer la agenda.");
  const modules = lessonGroups(lessons);
  const count = config.sessionCount ?? modules.length;
  if (count > limits.sessions) throw new Error("Define hasta 24 sesiones en Base para agrupar los módulos.");
  const primary = Math.min(count, lessons.length);
  const agenda: AgendaSession[] = [];
  const route: HybridRoute = [];
  for (let i = 0; i < count; i++) {
    const review = i >= primary;
    const group = review
      ? [lessons[(i - primary) % lessons.length]]
      : count === modules.length
        ? modules[i]
        : lessons.slice(Math.floor((i * lessons.length) / primary), Math.floor(((i + 1) * lessons.length) / primary));
    const session = sessionFor(group, config.sessionMinutes, ids[i], i, review);
    agenda.push(session);
    if (config.mode !== "HYBRID") continue;
    const study = config.approach === "COMPLEMENTARY" ? group : i === 0 ? [group[0]] : [];
    if (!review && study.length) route.push(studyFor(study, ids[count + i], i));
    route.push({ kind: "SYNCHRONOUS", sessionId: session.id });
  }
  return { agenda, route };
}

export function addSegment(
  draft: AgendaDraft,
  kind: HybridRoute[number]["kind"],
  config: DeliveryConfig,
  id: string,
  group: CurriculumLesson[] = [],
): AgendaDraft {
  const { agenda, route } = draft;
  if (route.length >= limits.sessions + limits.lessons) throw new Error("El recorrido alcanzó el máximo de tramos.");
  if (kind === "ASYNCHRONOUS") {
    return { agenda, route: [...route, studyFor(group, id, route.filter((r) => r.kind === kind).length)] };
  }
  if (agenda.length >= limits.sessions) throw new Error("Ya hay 24 sesiones. Reutiliza una existente.");
  return {
    agenda: [...agenda, sessionFor(group, config.sessionMinutes, id, agenda.length)],
    route: [...route, { kind, sessionId: id }],
  };
}

export function assignGroup(
  draft: AgendaDraft,
  group: CurriculumLesson[],
  destination: Destination,
  config: DeliveryConfig,
  ids: string[],
  targets?: LessonAssignmentTargets,
  moduleLessons = group,
) {
  let next = draft;
  if (destination !== "SYNCHRONOUS" && !targets?.blockId && !next.route.some((item) => item.kind === "ASYNCHRONOUS")) {
    next = addSegment(next, "ASYNCHRONOUS", config, ids[0], group);
  }
  if (destination !== "ASYNCHRONOUS" && !targets?.sessionIds && !next.agenda.length) {
    next = addSegment(next, "SYNCHRONOUS", config, ids[1], group);
  }
  const assignmentTargets = { ...targets, moduleLessonIds: new Set(moduleLessons.map(lesson => lesson.id)) };
  for (const lesson of group) {
    next = assignLessonDestination(next.agenda, next.route, lesson, destination, assignmentTargets);
  }
  return next;
}
