import type { CourseSlideSpec, RenderableCourseDeck } from "../specs/course-deck.schema";
import {
  HtmlSlideImportError, type ImportedLayoutPurpose, type ImportedSlideDesign, type ImportedSlideField, type ImportedSlideLayout,
} from "./imported-slide-design.contract";

/** Diseños aptos para contenido general, en orden de preferencia. «any» es siempre el último recurso. */
const GENERIC_PURPOSES: ImportedLayoutPurpose[] = ["explanation", "concepts", "statement", "case", "content"];

function purposesFor(...preferred: ImportedLayoutPurpose[]): ImportedLayoutPurpose[] {
  return [...new Set([...preferred, "any"] as ImportedLayoutPurpose[])];
}

/**
 * Propósitos aceptables para una diapositiva, del más al menos adecuado. Los
 * diseños semánticos (agenda, comparación, pregunta…) solo se usan cuando la
 * diapositiva los pide; el contenido general nunca cae en ellos.
 */
export function importedSlidePurposes(slide: Pick<CourseSlideSpec, "type" | "chart">): ImportedLayoutPurpose[] {
  const type = slide.type;
  const is = (...names: string[]) => names.includes(type);
  if (is("cover", "portada", "title")) return purposesFor("cover");
  if (is("summary", "closing", "conclusion", "cierre", "resumen")) return purposesFor("closing", "summary");
  if (slide.chart || is("data_explainer", "data", "dato")) return purposesFor("data");
  if (is("transition", "section", "seccion")) return purposesFor("section", "statement");
  if (is("objectives", "agenda", "outline", "objetivos")) return purposesFor("agenda", ...GENERIC_PURPOSES);
  if (is("comparison", "comparacion", "contrast")) return purposesFor("comparison", ...GENERIC_PURPOSES);
  if (is("process", "steps", "procedure", "proceso", "pasos")) return purposesFor("process", ...GENERIC_PURPOSES);
  if (is("knowledge_check", "question", "quiz", "reflection", "discussion", "pregunta")) return purposesFor("question", ...GENERIC_PURPOSES);
  if (is("exercise", "activity", "practice", "actividad", "ejercicio")) return purposesFor("activity", "case", ...GENERIC_PURPOSES);
  if (is("worked_example", "case", "case_study", "example", "ejemplo", "caso")) return purposesFor("case", ...GENERIC_PURPOSES);
  if (is("quote", "key_idea", "statement", "idea")) return purposesFor("statement", ...GENERIC_PURPOSES);
  return purposesFor(...GENERIC_PURPOSES);
}

const SAMPLE_TYPE_BY_PURPOSE: Partial<Record<ImportedLayoutPurpose, string>> = {
  cover: "cover", closing: "summary", summary: "summary", data: "data_explainer", section: "transition",
  agenda: "objectives", comparison: "comparison", process: "process", question: "knowledge_check",
  activity: "exercise", case: "worked_example", statement: "key_idea",
};

/**
 * Diapositiva mínima que el diseño acepta: un tipo acorde a su propósito y un
 * texto breve por campo. Sirve para comprobar el editor y para el ejemplo del paquete.
 */
export function importedSampleSlide(layout: Pick<ImportedSlideLayout, "purpose" | "fields">, text = "A") {
  return {
    type: SAMPLE_TYPE_BY_PURPOSE[layout.purpose] ?? "concept",
    title: text,
    subtitle: layout.fields.some(field => field.role === "subtitle") ? text : undefined,
    bodyBlocks: layout.fields.filter(field => field.role === "body").map(() => ({ kind: "paragraph" as const, text })),
  };
}

export function importedSlideBodyItems(slide: Pick<CourseSlideSpec, "bodyBlocks">) {
  return slide.bodyBlocks.flatMap(block => block.kind === "bullets" ? block.items || [] : block.text ? [block.text] : []);
}

/**
 * Propósitos cuyos campos de subtítulo y contenido pueden quedar vacíos: una portada
 * con solo título es válida en el origen. Nunca admiten más textos que campos; los
 * campos vacíos se eliminan al renderizar.
 */
const SPARSE_PURPOSES: ImportedLayoutPurpose[] = ["cover"];

export interface ImportedFieldOverflow { fieldId: string; role: ImportedSlideField["role"]; length: number; maxCharacters: number }

/**
 * Asigna el contenido a los campos de un diseño. Cabe solo si cada campo de
 * contenido recibe exactamente un texto (sin huecos ni sobrantes) dentro de su límite;
 * en los propósitos de SPARSE_PURPOSES se admiten huecos, pero no sobrantes.
 */
export function importedLayoutValues(slide: Pick<CourseSlideSpec, "bodyBlocks" | "chart" | "subtitle" | "title">, layout: Pick<ImportedSlideLayout, "fields" | "purpose">) {
  const body = importedSlideBodyItems(slide);
  const subtitleField = layout.fields.some(field => field.role === "subtitle");
  let subtitle = slide.subtitle?.trim() || "";
  if (subtitle && !subtitleField) { body.unshift(subtitle); subtitle = ""; }
  else if (!subtitle && subtitleField && body.length) subtitle = body.shift()!;
  const bodyFields = layout.fields.filter(field => field.role === "body").length;
  let bodyIndex = 0;
  const values = layout.fields.map(field => ({ field, value: field.role === "title" ? slide.title
    : field.role === "subtitle" ? subtitle : field.role === "body" ? body[bodyIndex++] || "" : field.sample }));
  const overflow: ImportedFieldOverflow[] = values
    .filter(({ field, value }) => field.role !== "decoration" && Array.from(value).length > field.maxCharacters)
    .map(({ field, value }) => ({ fieldId: field.id, role: field.role, length: Array.from(value).length, maxCharacters: field.maxCharacters }));
  const sparse = SPARSE_PURPOSES.includes(layout.purpose);
  const countMatches = sparse
    ? body.length <= bodyFields
    : bodyFields === body.length && (!subtitleField || Boolean(subtitle));
  const emptyFields = values.filter(({ field, value }) => (field.role === "subtitle" || field.role === "body") && !value.trim()).length;
  return { values, fits: !slide.chart && countMatches && overflow.length === 0, countMatches, bodyCount: body.length, bodyFields, emptyFields, overflow };
}

export function importedLayoutCandidates(design: ImportedSlideDesign, slide: CourseSlideSpec) {
  const purposes = importedSlidePurposes(slide);
  return design.layouts
    .map(layout => ({ layout, rank: purposes.indexOf(layout.purpose), fit: importedLayoutValues(slide, layout) }))
    .filter(candidate => candidate.rank >= 0)
    .sort((left, right) => left.rank - right.rank);
}

export class ImportedLayoutFitError extends HtmlSlideImportError {
  constructor(readonly slideIds: string[], message: string) { super(message); this.name = "ImportedLayoutFitError"; }
}

function misfitMessage(design: ImportedSlideDesign, slide: CourseSlideSpec) {
  if (slide.chart) return `La diapositiva ${slide.order} contiene una gráfica; las plantillas importadas no admiten gráficas dinámicas.`;
  const candidates = importedLayoutCandidates(design, slide);
  if (!candidates.length) return `La diapositiva ${slide.order} («${slide.title}») no tiene un diseño con un uso compatible en la plantilla. Asigna un uso en la importación.`;
  const closest = [...candidates].sort((left, right) =>
    Math.abs(left.fit.bodyFields - left.fit.bodyCount) - Math.abs(right.fit.bodyFields - right.fit.bodyCount) || left.rank - right.rank)[0];
  const detail = !closest.fit.countMatches
    ? `tiene ${closest.fit.bodyCount} textos de contenido y el diseño más cercano («${closest.layout.label}») admite ${closest.fit.bodyFields}`
    : closest.fit.overflow.map(item => `${item.fieldId} de «${closest.layout.label}» admite ${item.maxCharacters} caracteres y recibe ${item.length}`).join("; ");
  return `La diapositiva ${slide.order} («${slide.title}») no cabe en la plantilla: ${detail}.`;
}

/** Diseño determinista: el propósito más adecuado donde el contenido cabe exactamente. */
export function selectImportedLayout(design: ImportedSlideDesign, slide: CourseSlideSpec): ImportedSlideLayout {
  const fitting = importedLayoutCandidates(design, slide).filter(candidate => candidate.fit.fits);
  if (!fitting.length) throw new ImportedLayoutFitError([slide.id], misfitMessage(design, slide));
  const sameRank = fitting.filter(candidate => candidate.rank === fitting[0].rank);
  // Entre diseños igual de adecuados, el que deja menos campos vacíos.
  const fewestEmpty = Math.min(...sameRank.map(candidate => candidate.fit.emptyFields));
  const best = sameRank.filter(candidate => candidate.fit.emptyFields === fewestEmpty);
  // Entre diseños igual de adecuados se alterna para dar variedad visual.
  return best[(slide.order - 1) % best.length].layout;
}

export function importedDeckMisfits(deck: Pick<RenderableCourseDeck, "slides">, design: ImportedSlideDesign) {
  return deck.slides.filter(slide => !importedLayoutCandidates(design, slide).some(candidate => candidate.fit.fits))
    .map(slide => ({ slide, message: misfitMessage(design, slide) }));
}

function splitSentences(text: string, limit: number): string[] | null {
  const sentences = text.split(/(?<=[.!?;:])\s+/u).filter(Boolean);
  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (Array.from(sentence).length > limit) return null;
    const last = chunks.at(-1);
    if (last && Array.from(`${last} ${sentence}`).length <= limit) chunks[chunks.length - 1] = `${last} ${sentence}`;
    else chunks.push(sentence);
  }
  return chunks;
}

/** Bloques válidos para el schema del deck: viñetas hasta 240 caracteres u 8 textos; si no, párrafos (hasta 5). */
export function importedBodyBlocks(items: string[]): CourseSlideSpec["bodyBlocks"] | null {
  if (items.length <= 8 && items.every(item => item.length <= 240)) return [{ kind: "bullets", items }];
  if (items.length <= 5 && items.every(item => item.length <= 900)) return items.map(text => ({ kind: "paragraph" as const, text }));
  return null;
}

/** Particiones de n elementos en tamaños admitidos, con el menor número de páginas. */
function partitionSizes(total: number, sizes: number[]): number[] | null {
  const best: Array<number[] | null> = [[]];
  for (let count = 1; count <= total; count++) {
    best[count] = null;
    for (const size of sizes) {
      const previous = size <= count ? best[count - size] : null;
      if (previous && (!best[count] || previous.length + 1 < best[count]!.length)) best[count] = [...previous, size];
    }
  }
  return best[total];
}

/**
 * Pagina de forma determinista el contenido general que excede la plantilla:
 * divide textos largos por oraciones y reparte los textos en diseños que cubran
 * todos sus campos. Solo se aplica si todas las páginas resultantes caben; si no,
 * la diapositiva queda para la reescritura con IA.
 */
export function paginateForImportedDesign<T extends Pick<RenderableCourseDeck, "slides">>(deck: T, design: ImportedSlideDesign): T {
  const slides = deck.slides.flatMap(slide => {
    const candidates = importedLayoutCandidates(design, slide);
    if (slide.chart || !candidates.length || candidates.some(candidate => candidate.fit.fits)) return [slide];
    if (["cover", "closing", "summary"].includes(candidates[0].layout.purpose)) return [slide];
    const bodyLimit = Math.max(...candidates.flatMap(candidate => candidate.layout.fields.filter(field => field.role === "body").map(field => field.maxCharacters)));
    const items: string[] = [];
    for (const item of [slide.subtitle?.trim(), ...importedSlideBodyItems(slide)].filter((value): value is string => Boolean(value))) {
      const parts = Array.from(item).length <= bodyLimit ? [item] : splitSentences(item, bodyLimit);
      if (!parts) return [slide];
      items.push(...parts);
    }
    const sizes = [...new Set(candidates.filter(candidate => !candidate.layout.fields.some(field => field.role === "subtitle"))
      .map(candidate => candidate.fit.bodyFields).filter(size => size > 0))].sort((left, right) => right - left);
    const partition = partitionSizes(items.length, sizes);
    if (!partition || partition.length < 2 && items.length === importedSlideBodyItems(slide).length) return [slide];
    let offset = 0;
    const pages = partition.map((size, page) => {
      const bodyBlocks = importedBodyBlocks(items.slice(offset, offset += size));
      const suffix = `_p${page + 1}`;
      return bodyBlocks && { ...slide, id: `${slide.id.slice(0, 80 - suffix.length)}${suffix}`, subtitle: undefined, bodyBlocks };
    });
    return pages.every(page => page && importedLayoutCandidates(design, page).some(candidate => candidate.fit.fits))
      ? pages as CourseSlideSpec[] : [slide];
  });
  return { ...deck, slides: slides.map((slide, index) => ({ ...slide, order: index + 1 })) };
}
