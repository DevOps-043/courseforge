import { z } from "zod";
import { hasInternalText } from "../lib/session-quality";
import { deliveryHash } from "../lib/delivery-hash";
import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { generateCourseDeck } from "../../production/slides/generation/course-deck-generation-orchestrator.service";
import { compileCourseDeck } from "../../production/slides/generation/compile-course-deck.service";
import { sessionDeckSchema, type SessionCourseDeckSpec } from "../../production/slides/planning/course-deck-from-session.service";
import { planDeckVisualAssets } from "../../production/slides/visuals/slide-visual-asset-planning.service";
import { applySlideTemplateToDeck, type SlideTemplateDesignSystem } from "../../production/slides/templates/slide-template-design-system.server";
import type { CourseDeckQaReport } from "../../production/slides/validation/course-deck-qa.service";

export const SESSION_DECK_VERSION = "session-deck-v5";

export const sessionDeckOptionsSchema = z.object({
  slideTemplateRunId: z.uuid().nullable().default(null),
  generateVisuals: z.boolean().default(true),
}).strict();
export type SessionDeckOptions = z.infer<typeof sessionDeckOptionsSchema>;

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

/** Compila un deck de sesión ya compuesto; se usa también al incorporar imágenes. */
export function compileSessionDeck(deck: SessionCourseDeckSpec) {
  const parsed = sessionDeckSchema.parse(deck);
  const { html, qaReport } = compileCourseDeck(parsed);
  return { deck: parsed, html, qa: qaReport };
}

/**
 * Aplica la plantilla elegida y, si se piden, planifica las imágenes. La CSP del
 * deck síncrono no admite hojas de estilo ni fuentes externas: la familia se
 * conserva y el navegador usa su respaldo.
 */
export function composeSessionDeck(deck: SessionCourseDeckSpec, options: {
  template?: SlideTemplateDesignSystem | null; planVisuals?: boolean;
}) {
  const templated = applySlideTemplateToDeck(deck, options.template ?? null);
  const font = templated.designSystem.font;
  const local = font?.cssUrl ? { ...templated, designSystem: { ...templated.designSystem, font: { ...font, cssUrl: undefined } } } : templated;
  return options.planVisuals ? planDeckVisualAssets({ deckSpec: local }) : local;
}

export async function buildSessionDeck(workspace: DeliveryWorkspace, sessionId: string, options: {
  template?: SlideTemplateDesignSystem | null; planVisuals?: boolean;
} = {}) {
  const identity = sessionDeckIdentity(workspace, sessionId);
  const generated = await generateCourseDeck({
    kind: "session",
    artifactId: workspace.artifact_id,
    sessionId,
    title: identity.session.title,
    slides: identity.material.slides,
  });
  if (!options.template && !options.planVisuals) {
    return { version: SESSION_DECK_VERSION, sourceHash: identity.hash, deck: generated.deckSpec, html: generated.html, qa: generated.qaReport };
  }
  const compiled = compileSessionDeck(composeSessionDeck(generated.deckSpec, options));
  return { version: SESSION_DECK_VERSION, sourceHash: identity.hash, ...compiled };
}

export type SessionDeckVisualStatus = "NONE" | "PENDING" | "READY" | "PARTIAL" | "FAILED" | "SKIPPED";

export interface SessionDeckVisuals {
  status: SessionDeckVisualStatus;
  planned: number;
  ready: number;
  failed: number;
  requestedAt?: string;
  message?: string;
}

export type SessionDeckResult = {
  id: string;
  status: "READY" | "QA_FAILED";
  sourceHash: string;
  qa: CourseDeckQaReport;
  options: SessionDeckOptions;
  templateTitle: string | null;
  visuals: SessionDeckVisuals;
};
