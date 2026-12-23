import { z } from "zod";
import { courseDeckSpecSchema, courseSlideSpecSchema, slideBodyBlockSchema, type CourseSlideSpec } from "../specs/course-deck.schema";
import { compactSlideCopy, copyBudgetForSlideType, normalizedVisibleText, MIN_SLIDE_EXPLANATION_CHARACTERS } from "../content/slide-copy-policy.service";

export interface SessionDeckSource {
  artifactId: string;
  sessionId: string;
  title: string;
  slides: ReadonlyArray<{ title: string; points: string[]; sourceRefs: string[] }>;
}

export const sessionDeckSchema = courseDeckSpecSchema.omit({ materialComponentId: true }).extend({
  sessionId: z.uuid(), slides: z.array(courseSlideSpecSchema).min(1).max(400),
});

// Los insumos conservan los seis puntos de hasta 8000 caracteres de Materiales.
// Solo el copy desarrollado se evalúa contra el contrato visual de publicación.
const sessionDraftSchema = sessionDeckSchema.extend({
  slides: courseSlideSpecSchema.extend({
    bodyBlocks: slideBodyBlockSchema.extend({ text: z.string().max(8000).optional() }).array().min(1).max(6),
  }).array().min(1).max(40),
});

type SessionPoint = { text: string; kind: "bullet" | "paragraph" };
const budget = copyBudgetForSlideType("concepto");

function splitLongSentence(sentence: string, limit: number) {
  const chunks: string[][] = [[]];
  let length = 0;
  for (const word of sentence.split(" ")) {
    if (length && length + word.length + 1 > limit) {
      chunks.push([]);
      length = 0;
    }
    chunks.at(-1)!.push(word);
    length += word.length + (length ? 1 : 0);
  }
  if (chunks.length > 1) {
    const tail = chunks.at(-1)!;
    const previous = chunks.at(-2)!;
    while (normalizedVisibleText(tail.join(" ")).length < MIN_SLIDE_EXPLANATION_CHARACTERS) {
      const word = previous.at(-1)!;
      if ([word, ...tail].join(" ").length > limit ||
          normalizedVisibleText(previous.slice(0, -1).join(" ")).length < MIN_SLIDE_EXPLANATION_CHARACTERS) break;
      tail.unshift(previous.pop()!);
    }
  }
  return chunks.map(words => words.join(" "));
}

function sessionPoints(point: string, paragraphLimit: number): SessionPoint[] {
  const text = compactSlideCopy(point);
  if (text.length <= budget.maxBodyItemCharacters) return [{ text, kind: "bullet" }];
  if (text.length <= paragraphLimit) return [{ text, kind: "paragraph" }];
  // Una continuación de una idea larga se mantiene como prosa aunque sea breve.
  return text.split(/(?<=[.!?])\s+(?=[¿¡A-ZÁÉÍÓÚÑ])/u)
    .flatMap(sentence => splitLongSentence(sentence, paragraphLimit))
    .map(text => ({ text, kind: "paragraph" }));
}

function partition(items: SessionPoint[]) {
  const next = new Map<number, number>([[items.length, items.length]]);
  const fallback = new Map<number, number>();
  for (let start = items.length - 1; start >= 0; start--) {
    let text = "";
    for (let end = start; end < Math.min(items.length, start + budget.maxBodyItems); end++) {
      text = text ? `${text} ${items[end].text}` : items[end].text;
      if (text.length > budget.maxBodyCharacters) break;
      fallback.set(start, end + 1);
      if (next.has(end + 1) && normalizedVisibleText(text).length >= MIN_SLIDE_EXPLANATION_CHARACTERS) next.set(start, end + 1);
    }
  }
  return { next, fallback };
}

function collectPages(items: SessionPoint[], partitions: Map<number, number>) {
  const pages: SessionPoint[][] = [];
  for (let start = 0; start < items.length;) {
    const end = partitions.get(start) ?? start + 1;
    pages.push(items.slice(start, end));
    start = end;
  }
  return pages;
}

function paginatePoints(points: string[]) {
  const items = points.flatMap(point => sessionPoints(point, budget.maxBodyCharacters));
  const { next, fallback } = partition(items);
  if (next.has(0)) return collectPages(items, next);

  // Si queda una página demasiado breve, redistribuye como prosa con espacio para el resto.
  const paragraphLimit = budget.maxBodyCharacters - MIN_SLIDE_EXPLANATION_CHARACTERS;
  const balanced = points.flatMap(point => sessionPoints(point, paragraphLimit));
  const rebalanced = partition(balanced).next;
  if (rebalanced.has(0)) return collectPages(balanced, rebalanced);

  // Conserva el texto fuera de presupuesto para que el QA lo pueda diagnosticar.
  return collectPages(items, fallback);
}

function bodyBlocks(points: SessionPoint[]): CourseSlideSpec["bodyBlocks"] {
  const blocks: CourseSlideSpec["bodyBlocks"] = [];
  for (const point of points) {
    const previous = blocks.at(-1);
    if (point.kind === "paragraph") blocks.push({ kind: "paragraph", text: point.text });
    else if (previous?.kind === "bullets") previous.items!.push(point.text);
    else blocks.push({ kind: "bullets", items: [point.text] });
  }
  return blocks;
}

export function buildCourseDeckSpecFromSession(source: SessionDeckSource, paginate = true) {
  const slides = source.slides.flatMap((slide, index) =>
    (paginate ? paginatePoints(slide.points) : [slide.points.map(text => ({ text, kind: "paragraph" as const }))]).map((items, page) => ({
      id: `session_slide_${index + 1}_${page + 1}`, title: slide.title,
      order: 0, type: "concepto", bodyBlocks: bodyBlocks(items),
      validationHints: { sourceRefs: slide.sourceRefs },
      // Notas, soluciones y preparación nunca se serializan en el deck proyectable.
    }))).map((slide, index) => ({ ...slide, order: index + 1,
      renderHints: { layout: index % 2 === 0 ? "split" : "split_reverse" } }));
  return (paginate ? sessionDeckSchema : sessionDraftSchema).parse({
    schemaVersion: "course-deck-v1", artifactId: source.artifactId, sessionId: source.sessionId,
    designSystem: {}, appearance: "light", format: "16:9", width: 1920, height: 1080,
    locale: "es", template: "course-module", slides,
    sourceSnapshot: { componentType: "SYNCHRONOUS_SESSION", source: "custom_request", title: source.title },
  });
}

export type SessionCourseDeckSpec = z.infer<typeof sessionDeckSchema>;
