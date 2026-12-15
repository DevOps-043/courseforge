import type { AgendaSession, CurriculumLesson, DeliveryDocument, HybridRoute } from "../types/delivery.schemas";
import { DELIVERY_LIMITS } from "../config/delivery.config";

/** Propuesta local. La revisión del servidor sigue siendo la única versión guardada. */
export function initialAgenda(document: DeliveryDocument, lessons: CurriculumLesson[], approved: boolean) {
  const { config } = document;
  const hybrid = config.mode === "HYBRID";
  const route: HybridRoute = document.hybridRoute ?? document.agenda.map(session => ({ kind: "SYNCHRONOUS", sessionId: session.id }));
  if (!approved || !lessons.length || document.hybridRoute || config.mode === "NEXUS") {
    return { agenda: document.agenda, route, proposed: false };
  }
  const groups = new Map<string, CurriculumLesson[]>();
  for (const lesson of lessons) {
    const group = groups.get(lesson.module) ?? [];
    group.push(lesson);
    groups.set(lesson.module, group);
  }
  const count = config.sessionCount ?? Math.min(groups.size, DELIVERY_LIMITS.sessions);
  const agenda: AgendaSession[] = [...document.agenda];
  const focus = { PRACTICE: "Práctica", BALANCED: "Explicación y práctica", EXPLANATION: "Explicación" }[config.balance];
  if (!agenda.length) {
    const byModule = Array.from(groups.values());
    for (let index = 0; index < count; index++) {
      const start = Math.floor(index * lessons.length / count);
      const end = Math.floor((index + 1) * lessons.length / count);
      const part = count === groups.size ? byModule[index] : lessons.slice(start, Math.max(start + 1, end));
      const live = hybrid && config.approach === "COMPLEMENTARY" && part.length > 1
        ? part.slice(1) : part;
      const first = live[0];
      const id = crypto.randomUUID();
      agenda.push({
        id, title: `${focus} · ${first.module || first.title} (${index + 1})`, minutes: config.sessionMinutes,
        objectives: Array.from(new Set(live.map(lesson => lesson.objective || lesson.title))).slice(0, 20),
        evidence: `Demostración de lo aprendido en «${first.title}»`,
        coverage: live.map(lesson => ({ lessonId: lesson.id, scope: lesson.objective || lesson.title, review: false })),
      });
      route.push({ kind: "SYNCHRONOUS", sessionId: id });
    }
  }
  if (hybrid) {
    const liveIds = new Set(agenda.flatMap(session => session.coverage.filter(item => !item.review).map(item => item.lessonId)));
    const study = config.approach === "CLASS_VERSION" ? lessons : lessons.filter(lesson => !liveIds.has(lesson.id));
    // Si todos los temas ya están en vivo, el primero sirve como preparación compartida.
    const selected = study.length ? study : lessons.slice(0, 1);
    route.unshift({
      kind: "ASYNCHRONOUS", id: crypto.randomUUID(), title: "Estudio en Academy",
      minutes: Math.min(4800, selected.reduce((total, lesson) => total + (lesson.minutes || 10), 0)),
      lessonIds: selected.map(lesson => lesson.id),
    });
  }
  return { agenda, route, proposed: hybrid || !document.agenda.length };
}
