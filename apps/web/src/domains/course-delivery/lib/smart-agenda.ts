import { agendaSchema, generatedAgendaSchema, hybridRouteSchema, type DeliveryDocument, type CurriculumLesson, type HybridRoute } from "../types/delivery.schemas";
import { agendaIssues } from "./delivery-policy";
import { hybridRouteIssues } from "./hybrid-route";

export function buildSmartAgenda(document: DeliveryDocument, lessons: CurriculumLesson[], count: number,
  output: unknown, locked: string[], newId: () => string) {
  const generated = generatedAgendaSchema.parse(output).sessions;
  const agenda = agendaSchema.parse(generated.map((session, index) => {
    const previous = document.agenda[index];
    if (previous && locked.includes(previous.id)) return previous;
    return { ...session, minutes: document.config.sessionMinutes, id: previous?.id ?? newId() };
  }));
  const issues = agendaIssues(agenda, lessons, count);
  if (locked.some(id => !agenda.some(item => item.id === id))) issues.push("Falta una sesión protegida.");
  if (agenda.some(item => item.title.length > 160)) issues.push("El título de cada sesión admite hasta 160 caracteres.");
  if (issues.length) throw new Error(issues.join(" "));
  if (document.config.mode !== "HYBRID") return { agenda };

  // Los tramos existentes conservan el orden y las decisiones de autoría de Academy.
  const route: HybridRoute = [];
  const studied = new Set<string>();
  for (const session of agenda) {
    const ids = session.coverage.filter(item => !item.review && !studied.has(item.lessonId)).map(item => item.lessonId);
    const lessonIds = document.config.approach === "COMPLEMENTARY" ? ids : studied.size ? [] : ids.slice(0, 1);
    if (lessonIds.length) {
      route.push({ kind: "ASYNCHRONOUS", id: newId(), title: "Preparación · " + session.title, minutes: 60, lessonIds });
      lessonIds.forEach(id => studied.add(id));
    }
    route.push({ kind: "SYNCHRONOUS", sessionId: session.id });
  }
  const hybridRoute = hybridRouteSchema.parse(document.hybridRoute ?? route);
  const problems = hybridRouteIssues(hybridRoute, agenda, lessons);
  if (problems.length) throw new Error(problems.join(" "));
  return { agenda, hybridRoute };
}
