import { z } from "zod";
import { hasInternalText } from "../lib/session-quality";
import { deliveryHash } from "../lib/delivery-hash";
import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { courseDeckSpecSchema, courseSlideSpecSchema } from "../../production/slides/specs/course-deck.schema";
import { renderCourseDeckHtml } from "../../production/slides/render/html-deck-renderer.service";
import { validateCourseDeckQuality } from "../../production/slides/validation/course-deck-qa.service";
import { copyBudgetForSlideType, normalizedVisibleText, MIN_SLIDE_EXPLANATION_CHARACTERS } from "../../production/slides/content/slide-copy-policy.service";

export const SESSION_DECK_VERSION = "session-deck-v3";
const sessionDeckSchema = courseDeckSpecSchema.omit({ materialComponentId: true }).extend({
  sessionId: z.uuid(), slides: z.array(courseSlideSpecSchema).min(1).max(400),
});

export function sessionDeckIdentity(workspace: DeliveryWorkspace, sessionId: string) {
  const session = workspace.document.agenda.find(item => item.id === sessionId);
  const material = workspace.document.materials[sessionId];
  if (!session || !material) throw new Error("La sesión no tiene materiales disponibles.");
  if ([session.title, ...material.slides.flatMap(slide => [slide.title, ...slide.points])]
    .some(hasInternalText)) {
    throw new Error("Revisa los avisos internos o identificadores en la presentación antes de producirla.");
  }
  const hash = deliveryHash({ version: SESSION_DECK_VERSION, artifactId: workspace.artifact_id,
    organizationId: workspace.organization_id, session, slides: material.slides,
    approval: workspace.document.materialsApproval });
  // UUID determinista: repetir la producción no duplica el asset ni pisa otra revisión.
  const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  return { id, hash, session, material };
}

function splitPoint(point: string, limit: number) {
  const chunks: string[] = [];
  let chunk = "";
  for (const word of point.trim().split(/\s+/)) {
    if (chunk && chunk.length + word.length + 1 > limit) {
      chunks.push(chunk);
      chunk = "";
    }
    chunk = chunk ? chunk + " " + word : word;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

/** Primero intenta preservar oraciones completas. Si no caben, reparte las palabras sin truncar. */
function paginatePoints(points: string[]) {
  const budget = copyBudgetForSlideType("concepto");
  const chunks = points.flatMap(point => splitPoint(point, budget.maxBodyItemCharacters));
  function partition(groups: string[][]) {
    const next = new Map<number, number>([[groups.length, groups.length]]);
    for (let start = groups.length - 1; start >= 0; start--) {
      const items: string[] = [];
      for (let end = start; end < groups.length; end++) {
        items.push(...groups[end]);
        const text = items.join(" ");
        if (items.length > budget.maxBodyItems || text.length > budget.maxBodyCharacters) break;
        if (next.has(end + 1) && normalizedVisibleText(text).length >= MIN_SLIDE_EXPLANATION_CHARACTERS &&
            items.every(item => item.length <= budget.maxBodyItemCharacters)) next.set(start, end + 1);
      }
    }
    if (!next.has(0)) return null;
    const pages: string[][] = [];
    for (let start = 0; start < groups.length;) {
      const end = next.get(start)!;
      pages.push(groups.slice(start, end).flat());
      start = end;
    }
    return pages;
  }
  const sentences = points.flatMap(point => point.length <= budget.maxBodyItemCharacters ? [point] : point.split(/(?<=[.!?])\s+(?=[¿¡A-ZÁÉÍÓÚÑ])/u));
  const whole = partition(sentences.map(sentence => splitPoint(sentence, budget.maxBodyItemCharacters)));
  if (whole) return whole;
  const balanced = partition(chunks.map(chunk => [chunk]));
  if (balanced) return balanced;
  // Sin partición válida, conservar el contenido para que QA identifique el incumplimiento.
  const pages: string[][] = [];
  for (const chunk of chunks) {
    const page = pages.at(-1);
    if (!page || page.length >= budget.maxBodyItems || page.join(" ").length + 1 + chunk.length > budget.maxBodyCharacters) {
      pages.push([chunk]);
    } else page.push(chunk);
  }
  return pages;
}

export function buildSessionDeck(workspace: DeliveryWorkspace, sessionId: string) {
  const identity = sessionDeckIdentity(workspace, sessionId);
  const slides = identity.material.slides.flatMap((slide, index) =>
    paginatePoints(slide.points).map((items, page) => ({
      id: `session_slide_${index + 1}_${page + 1}`, title: slide.title,
      order: 0, type: "concepto", bodyBlocks: [{ kind: "bullets", items }],
      validationHints: { sourceRefs: slide.sourceRefs },
      // Notas, soluciones y preparación nunca se serializan en el deck proyectable.
    }))).map((slide, index) => ({ ...slide, order: index + 1,
      renderHints: { layout: index % 2 === 0 ? "split" : "split_reverse" } }));
  const deck = sessionDeckSchema.parse({
    schemaVersion: "course-deck-v1", artifactId: workspace.artifact_id, sessionId,
    designSystem: {}, appearance: "light", format: "16:9", width: 1920, height: 1080,
    locale: "es", template: "course-module", slides,
    sourceSnapshot: { componentType: "SYNCHRONOUS_SESSION", source: "custom_request", title: identity.session.title },
  });
  const html = renderCourseDeckHtml(deck);
  const qa = validateCourseDeckQuality({ deckSpec: deck, html });
  return { version: SESSION_DECK_VERSION, sourceHash: identity.hash, deck, html, qa };
}

export type SessionDeckResult = {
  id: string;
  status: "READY" | "QA_FAILED";
  sourceHash: string;
  qa: ReturnType<typeof validateCourseDeckQuality>;
};
