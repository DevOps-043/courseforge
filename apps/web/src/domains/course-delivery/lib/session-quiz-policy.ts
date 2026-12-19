import type { SessionMaterials, SessionPlan } from "../types/delivery.schemas";
import { sessionQuizzesSchema } from "../types/session-quiz.schemas";

/** Leer y editar un borrador histórico no equivale a aprobarlo o entregarlo. */
export function sessionQuizIssues(plan: SessionPlan, material: SessionMaterials, sourceIds?: string[], required = true): string[] {
  if (!material.quizzes?.length) return required ? ["Faltan quizzes de la sesión. Agrega preguntas o regenera sus materiales antes de aprobar y entregar."] : [];
  const result = sessionQuizzesSchema.safeParse(material.quizzes);
  if (!result.success) return ["Revisa los quizzes: preguntas de hasta 300 caracteres, 2–6 opciones distintas de hasta 120, respuesta correcta e identificadores únicos; máximo 20 preguntas."];
  const issues: string[] = [];
  if (required && result.data.some(quiz => quiz.options.length !== 4)) issues.push("Cada quiz necesita exactamente cuatro opciones distintas.");
  if (result.data.some(quiz => !plan.blocks.some(block => block.id === quiz.blockId))) issues.push("Cada pregunta debe pertenecer a un bloque de esta sesión.");
  if (sourceIds && result.data.some(quiz => quiz.sourceRefs.some(ref => !sourceIds.includes(ref)))) issues.push("Los quizzes citan fuentes no aprobadas o ajenas.");
  return issues;
}
