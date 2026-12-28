import type { AgendaSession, CurriculumLesson, DeliveryDocument } from "../types/delivery.schemas";

/** Proyecta solo el contexto pedagógico que usa la sesión, sin alterar el curso. */
export function deliverySessionContext(
  operation: "PLAN" | "MATERIALS",
  document: DeliveryDocument,
  lessons: CurriculumLesson[],
  session: AgendaSession,
  allowedLessonIds: string[],
): {
  curriculum: CurriculumLesson[];
  agendaOutline: { id: string; title: string; minutes: number }[];
  adjacentSessions: { previous?: { title: string; objectives: string[] }; next?: { title: string; objectives: string[] } };
} {
  const relevant = new Set(session.coverage.map(item => item.lessonId));
  if (operation === "PLAN") {
    for (const id of allowedLessonIds) relevant.add(id);
  } else {
    const plan = document.plans[session.id];
    for (const link of plan?.nexusLinks ?? []) relevant.add(link.lessonId);
    if (plan?.quizLessonId) relevant.add(plan.quizLessonId);
  }
  const position = document.agenda.findIndex(item => item.id === session.id);
  const previous = position > 0 ? document.agenda[position - 1] : undefined;
  const next = position >= 0 ? document.agenda[position + 1] : undefined;
  return {
    curriculum: lessons.filter(lesson => relevant.has(lesson.id)),
    agendaOutline: document.agenda.map(({ id, title, minutes }) => ({ id, title, minutes })),
    adjacentSessions: {
      ...(previous ? { previous: { title: previous.title, objectives: [...previous.objectives] } } : {}),
      ...(next ? { next: { title: next.title, objectives: [...next.objectives] } } : {}),
    },
  };
}
