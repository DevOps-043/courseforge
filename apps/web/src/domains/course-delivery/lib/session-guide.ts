import type { AgendaSession, SessionMaterials, SessionPlan } from "../types/delivery.schemas";
import { displayText as baseDisplayText } from "./session-quality";
import { readableLessonTitle, type DeliveryReadableNames } from "./delivery-readable-text";

export const phases = ["Pre-sesión", "Consola en vivo", "Post-sesión"] as const;
export interface SessionPreviewSection {
  title: string;
  reserved?: boolean;
  body?: string;
  points?: string[];
  phase?: typeof phases[number];
  details?: { title: string; body: string }[];
}

function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function sessionGuide(session: AgendaSession, plan: SessionPlan, material: SessionMaterials, asyncQuiz: boolean, names?: DeliveryReadableNames) {
  const displayText = (text: string) => baseDisplayText(text, names);
  const lines = (items: string[]) => [...new Set(items.map(displayText).filter(Boolean))].join("\n");
  const sections: SessionPreviewSection[] = [];
  const docs = material.documents;
  const prep = material.preparation;
  function add(phase: typeof phases[number], title: string, items: string[]) {
    const body = lines(items);
    if (body) sections.push({ phase, title: displayText(title), body });
  }
  const [before, live, after] = phases;
  add(before, "Objetivos", session.objectives);
  const objectives = new Set(session.objectives.map(displayText));
  add(before, "Qué comprender", [prep.understand, prep.explain].filter(value => !objectives.has(displayText(value))));
  for (const item of material.concepts) add(before, item.title, [item.explanation, item.example]);
  add(before, "Estudio en Academy", plan.nexusLinks.map(link =>
    [link.timing === "BEFORE" ? "Antes" : "Después", readableLessonTitle(link.lessonId, names), link.purpose].filter(Boolean).join(" · ")));
  if (!/\b\d+\s*min|\d{1,2}:\d{2}/i.test(prep.conduct)) add(before, "Orientaciones de conducción", [prep.conduct]);
  const followUp = docs?.followUp.applicable ? displayText(docs.followUp.content) : "";
  add(before, "Dónde profundizar", [prep.deepen, prep.expand].filter(value => displayText(value) !== followUp));
  add(before, "Verificación de recursos", plan.blocks.flatMap(block => block.resources));
  if (plan.simulatedCase) add(before, "Caso simulado", [plan.simulatedCase]);
  if (docs?.jobAid.applicable) add(before, "Ayuda de trabajo", [docs.jobAid.content]);
  let elapsed = 0;
  for (const block of plan.blocks) {
    const start = clock(elapsed);
    elapsed += block.minutes;
    const details: NonNullable<SessionPreviewSection["details"]> = [];
    function detail(title: string, values: string[]) {
      const body = lines(values);
      if (body) details.push({ title: displayText(title), body });
    }
    const activities = material.activities.filter(a => a.id === block.id);
    const linked = (item: { blockId?: string }) => item.blockId === block.id || (!item.blockId && plan.blocks.length === 1);
    detail("Notas de diapositiva", material.slides.filter(linked).filter(s => s.notes.trim()).map(s => s.title + " · " + s.notes));
    detail("Errores comunes a vigilar", material.concepts.filter(linked).flatMap(c => c.misconceptions));
    for (const a of activities) {
      const rubric = docs?.instruments.find(item => item.activityId === a.id);
      const criteria = new Set(rubric?.participantCriteria.map(displayText));
      detail("Respuesta modelo · " + a.title, [a.answer, ...a.criteria.filter(value => !criteria.has(displayText(value)))]);
    }
    for (const quiz of asyncQuiz ? [] : material.quizzes || []) {
      if (linked(quiz)) detail("Quiz · " + quiz.question, [...quiz.options, "Respuesta correcta · " + quiz.options[quiz.correct], quiz.explanation]);
    }
    for (const c of docs?.contingencies.filter(linked) || []) {
      detail("Contingencia · " + c.situation, [c.trigger, c.action, c.timeImpact, c.evidenceImpact, c.objectiveLimit]);
    }
    sections.push({ phase: live, title: start + "–" + clock(elapsed) + " · " + displayText(block.purpose),
      body: lines([block.explanation, block.activity, ...activities.flatMap(a => [a.instructions, a.template]),
        ...(block.quizMinutes ? ["Quiz · " + block.quizMinutes + " min"] : [])]), details });
  }
  if (plan.blocks.length > 1) {
    add(before, "Notas generales", material.slides.filter(s => !s.blockId).map(s => s.notes));
    add(before, "Errores comunes a vigilar", material.concepts.filter(c => !c.blockId).flatMap(c => c.misconceptions));
  }
  for (const a of material.activities.filter(a => !plan.blocks.some(b => b.id === a.id))) {
    add(live, a.title, [a.instructions, a.template, a.answer, ...a.criteria]);
  }
  const assessed = new Set(docs?.instruments.flatMap(item => item.participantCriteria.map(displayText)));
  add(after, "Evidencia y criterios", [session.evidence, ...plan.blocks.flatMap(b => b.criteria).filter(value => !assessed.has(displayText(value)))]);
  for (const item of docs?.instruments || []) {
    const activity = material.activities.find(a => a.id === item.activityId);
    const solution = activity && displayText(activity.answer) === displayText(item.expectedAnswer) ? [] : [item.expectedAnswer];
    add(after, "Rúbrica · " + (activity?.title || "Entrega"),
      [item.instructions, ...item.participantCriteria, ...solution, item.feedback, ...item.criticalErrors, item.retry]);
  }
  if (docs) {
    add(after, "Registro de sesión", [...docs.recordTemplate.sessionFields, docs.recordTemplate.instructions]);
    add(after, "Registro por participante", docs.recordTemplate.participantFields);
    if (docs.absence.applicable) add(after, "Protocolo de ausencias", [docs.absence.content]);
    if (followUp && !material.activities.some(a => displayText(a.answer) === followUp)) add(after, "Refuerzo posterior", [followUp]);
  }
  return sections;
}
