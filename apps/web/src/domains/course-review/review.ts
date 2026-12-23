import { z } from "zod";

export const scopes = { syllabus: "Temario", agenda: "Agendas", both: "Temario y agendas" };
export type Scope = keyof typeof scopes;
const position = z.number().int().positive().optional();
const text = z.string().trim().min(1);
const lesson = z.object({
  position,
  title: text,
  objective_specific: z.string().nullish(),
  estimated_minutes: z.number().positive().nullish(),
  topics: z.array(z.string()).nullish(),
});
const modules = z.array(z.object({ position, title: text, lessons: z.array(lesson).min(1) })).min(1);
const agenda = z.array(z.object({
  position,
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

export const selectionSchema = z.object({
  version: z.string().regex(/^[a-f0-9]{64}$/),
  keys: z.array(z.string().max(40)).min(1).max(5000),
}).strict();
export type Selection = z.infer<typeof selectionSchema>;

export function reviewChoices(view: Snapshot) {
  const groups = (view.modules ?? []).map((module, i) => ({
    title: "Módulo " + (i + 1) + " · " + module.title,
    items: module.lessons.map((lesson, j) => ({
      key: "lesson-" + i + "-" + j, title: (i + 1) + "." + (j + 1) + " · " + lesson.title,
    })),
  }));
  if (view.agenda) groups.push({
    title: "Sesiones",
    items: view.agenda.map((session, i) => ({ key: "session-" + i, title: (i + 1) + " · " + session.title })),
  });
  return groups;
}

export function selectedReview(view: Snapshot, scope: Scope, keys: string[]): Snapshot | null {
  const selected = new Set(keys);
  const allowed = new Set(reviewChoices(view).flatMap(group => group.items.map(item => item.key)));
  if (!keys.length || selected.size !== keys.length || keys.some(key => !allowed.has(key))) return null;
  const modules = view.modules?.flatMap((module, i) => {
    const lessons = module.lessons.flatMap((lesson, j) =>
      selected.has("lesson-" + i + "-" + j) ? [{ ...lesson, position: j + 1 }] : []);
    return lessons.length ? [{ title: module.title, position: i + 1, lessons }] : [];
  });
  const agenda = view.agenda?.flatMap((session, i) =>
    selected.has("session-" + i) ? [{ ...session, position: i + 1 }] : []);
  if (scope !== "agenda" && !modules?.length || scope !== "syllabus" && !agenda?.length) return null;
  return { title: view.title, modules, agenda };
}
