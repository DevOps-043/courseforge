import type { CurriculumLesson } from "../types/delivery.schemas";

/**
 * Convierte referencias internas (UUID, `lesson-1-1`, slugs `s1-…`) en nombres legibles.
 * Las citas entre corchetes formadas solo por identificadores se retiran: la trazabilidad
 * vive en `sourceRefs`, no en el texto que leen el facilitador o el participante.
 */
export interface DeliveryTextReferences {
  lessons?: Pick<CurriculumLesson, "id" | "title" | "moduleIndex">[];
  sources?: { id: string; title?: string | null }[];
}
export type DeliveryReadableNames = ReadonlyMap<string, { kind: "lesson" | "source"; title: string }>;

const ID = String.raw`(?:[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|lesson-\d+-\d+|s\d+-[\p{L}\d_-]+)`;
const TOKEN = new RegExp(String.raw`\b${ID}\b`, "giu");
const HAS_TOKEN = new RegExp(String.raw`\b${ID}\b`, "iu");
const EMPTY_CITATION = /\[\s*[;,]?\s*\]|\(\s*[;,]?\s*\)/;
const CITATION = new RegExp(String.raw`\s*(?:\[(?:\s|[;,]|${ID})*\]|\((?:\s|[;,]|${ID})*\))`, "giu");
const STRUCTURAL_KEYS = new Set(["id", "blockId", "lessonId", "lessonIds", "quizLessonId", "activityId", "sourceRefs", "sessionId", "userId"]);

export function deliveryReadableNames(references: DeliveryTextReferences = {}): DeliveryReadableNames {
  const names = new Map<string, { kind: "lesson" | "source"; title: string }>();
  const positions = new Map<number, number>();
  for (const lesson of references.lessons ?? []) {
    const entry = { kind: "lesson" as const, title: lesson.title.trim() };
    if (!entry.title) continue;
    names.set(lesson.id.toLowerCase(), entry);
    if (lesson.moduleIndex === undefined) continue;
    const position = (positions.get(lesson.moduleIndex) ?? 0) + 1;
    positions.set(lesson.moduleIndex, position);
    names.set(`lesson-${lesson.moduleIndex + 1}-${position}`, entry);
  }
  for (const source of references.sources ?? []) {
    const key = source.id.toLowerCase();
    const title = source.title?.trim();
    if (title && !names.has(key)) names.set(key, { kind: "source", title });
  }
  return names;
}

/** Título de una lección referida por ID; sin contexto conserva la numeración visible. */
export function readableLessonTitle(lessonId: string, names?: DeliveryReadableNames) {
  const known = names?.get(lessonId.toLowerCase());
  if (known) return known.title;
  const numbered = /^lesson-(\d+)-(\d+)$/i.exec(lessonId);
  return numbered ? `Lección ${numbered[1]}.${numbered[2]}` : HAS_TOKEN.test(lessonId) ? "" : lessonId;
}

export function readableDeliveryText(text: string, names?: DeliveryReadableNames) {
  if (!text || (!HAS_TOKEN.test(text) && !EMPTY_CITATION.test(text))) return text;
  return text
    .replace(CITATION, "")
    .replace(TOKEN, token => {
      const known = names?.get(token.toLowerCase());
      if (known) return known.kind === "lesson" ? `la lección «${known.title}»` : `«${known.title}»`;
      const numbered = /^lesson-(\d+)-(\d+)$/i.exec(token);
      return numbered ? `Lección ${numbered[1]}.${numbered[2]}` : "";
    })
    .split("\n").map(line => line
      .replace(/[ \t]{2,}/g, " ")
      .replace(/(?:\s*,|\s+(?:y|e|o|junto con|con))+(?=\s*(?:[.;]|$))/giu, "")
      .replace(/\s+([.,;:])/g, "$1")
      .replace(/([,;:])(?=[.;:])/g, "")
      .replace(/(^|[.!?]\s+)la lección «/g, "$1La lección «")
      .trim())
    .join("\n");
}

/** Recorre contenido editable o generado sin tocar identificadores estructurales. */
export function readableDeliveryValue<T>(value: T, names?: DeliveryReadableNames): T {
  if (typeof value === "string") return readableDeliveryText(value, names) as T;
  if (Array.isArray(value)) return value.map(item => readableDeliveryValue(item, names)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) =>
      [key, STRUCTURAL_KEYS.has(key) ? entry : readableDeliveryValue(entry, names)])) as T;
  }
  return value;
}
