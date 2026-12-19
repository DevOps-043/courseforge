import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { sessionGuide, type SessionPreviewSection } from "./session-guide";
import { academyQuizzes, displayText as baseDisplayText } from "./session-quality";
import { participantMaterials } from "./delivery-policy";
import { deliveryReadableNames, type DeliveryTextReferences } from "./delivery-readable-text";

export type { SessionPreviewSection };
export type DeliveryAudience = "participant" | "facilitator" | "presentation";

export function deliverySessionPreview(workspace: DeliveryWorkspace, sessionId: string, audience: DeliveryAudience, references?: DeliveryTextReferences): SessionPreviewSection[] {
  const names = deliveryReadableNames(references);
  const displayText = (text: string) => baseDisplayText(text, names);
  const document = workspace.document;
  const session = document.agenda.find(item => item.id === sessionId);
  const material = document.materials[sessionId];
  const plan = document.plans[sessionId];
  if (!session || !material || !plan) return [];
  if (audience === "facilitator") return sessionGuide(session, plan, material, academyQuizzes(workspace.document.config), names).map(section => ({ ...section, reserved: true }));
  const content = participantMaterials(material);
  const sections: SessionPreviewSection[] = [];
  function add(title: string, body: string, points: string[] = []) {
    const section = { title: displayText(title), body: displayText(body), points: points.map(displayText).filter(Boolean) };
    if (section.title && (section.body || section.points.length)) sections.push(section);
  }
  if (audience === "presentation") {
    for (const slide of content.slides) add(slide.title, "", slide.points);
    return sections;
  }
  add("Objetivos de la sesión", "", session.objectives);
  if (plan.simulatedCase) add("Caso simulado", plan.simulatedCase);
  for (const item of content.concepts) add(item.title, [item.explanation, item.example].join("\n"));
  const docs = content.documents;
  for (const item of content.activities) {
    const rubric = docs?.instruments.find(entry => entry.activityId === item.id);
    const body = new Set([item.instructions, item.template, rubric?.instructions || ""].map(displayText));
    add(item.title, [...body].join("\n"), rubric?.participantCriteria);
  }
  if (!academyQuizzes(document.config)) content.quizzes?.forEach((quiz, index) => add("Quiz " + (index + 1) + " · " + quiz.question, "", quiz.options));

  if (docs?.jobAid) add("Ayuda de trabajo", docs.jobAid);
  if (docs?.followUp) add("Refuerzo posterior", docs.followUp);
  if (docs?.absence) add("Alternativa por ausencia", docs.absence);
  return sections;
}
