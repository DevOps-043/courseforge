import { z } from "zod";

export const SESSION_QUIZ_LIMITS = { count: 20, question: 300, option: 120, options: 6 } as const;
const text = (max: number) => z.string().trim().min(1).max(max);

export const sessionQuizSchema = z.object({
  id: text(200),
  blockId: text(200),
  question: text(SESSION_QUIZ_LIMITS.question),
  options: z.array(text(SESSION_QUIZ_LIMITS.option)).min(2).max(SESSION_QUIZ_LIMITS.options),
  correct: z.number().int().min(0).max(SESSION_QUIZ_LIMITS.options - 1),
  explanation: text(2400),
  sourceRefs: z.array(text(200)).min(1).max(20),
}).strict().superRefine((quiz, context) => {
  if (quiz.correct >= quiz.options.length) context.addIssue({ code: "custom", path: ["correct"], message: "Elige una opción existente como respuesta correcta." });
  if (new Set(quiz.options).size !== quiz.options.length) context.addIssue({ code: "custom", path: ["options"], message: "Las opciones de una pregunta deben ser distintas." });
});

export const sessionQuizzesSchema = z.array(sessionQuizSchema).max(SESSION_QUIZ_LIMITS.count).superRefine((quizzes, context) => {
  if (new Set(quizzes.map(quiz => quiz.id)).size !== quizzes.length) context.addIssue({ code: "custom", message: "Las preguntas repiten identificadores." });
});
export type SessionQuiz = z.infer<typeof sessionQuizSchema>;
