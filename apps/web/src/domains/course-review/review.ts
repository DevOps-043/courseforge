import { z } from "zod";

export const scopes = { syllabus: "Temario", agenda: "Agendas", both: "Temario y agendas" };
export type Scope = keyof typeof scopes;
const text = z.string().trim().min(1);
const lesson = z.object({
  title: text,
  objective_specific: z.string().nullish(),
  estimated_minutes: z.number().positive().nullish(),
  topics: z.array(z.string()).nullish(),
});
const modules = z.array(z.object({ title: text, lessons: z.array(lesson).min(1) })).min(1);
const agenda = z.array(z.object({
  title: text, minutes: z.number().positive(), objectives: z.array(text),
  coverage: z.array(z.object({ scope: text, review: z.boolean() })), evidence: text,
})).min(1);

// Lista explícita de campos públicos. También se aplica al leer la copia.
export const snapshotSchema = z.object({
  title: text, modules: modules.optional(), agenda: agenda.optional(),
}).refine(data => data.modules || data.agenda);
export type Snapshot = z.infer<typeof snapshotSchema>;
export function projectReview(scope: Scope, title: string, syllabus: unknown, sessions: unknown) {
  return snapshotSchema.safeParse({
    title,
    modules: scope === "agenda" ? undefined : syllabus,
    agenda: scope === "syllabus" ? undefined : sessions,
  });
}
