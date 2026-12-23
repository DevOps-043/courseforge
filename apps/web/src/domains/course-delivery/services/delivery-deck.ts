import { z } from "zod";
import { hasInternalText } from "../lib/session-quality";
import { deliveryHash } from "../lib/delivery-hash";
import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { generateCourseDeck } from "../../production/slides/generation/course-deck-generation-orchestrator.service";
import { compileCourseDeck } from "../../production/slides/generation/compile-course-deck.service";
import { sessionDeckSchema, type SessionCourseDeckSpec } from "../../production/slides/planning/course-deck-from-session.service";
import { planDeckVisualAssets } from "../../production/slides/visuals/slide-visual-asset-planning.service";
import { applySlideTemplateToDeck, type SlideTemplateDesignSystem } from "../../production/slides/templates/slide-template-design-system.server";
import { importedDeckMisfits, paginateForImportedDesign } from "../../production/slides/import/imported-slide-layout-selection.service";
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
  // Una plantilla importada pagina primero el contenido que excede sus campos.
  const paginated = local.importedDesign ? paginateForImportedDesign(local, local.importedDesign) : local;
  return options.planVisuals ? planDeckVisualAssets({ deckSpec: paginated }) : paginated;
}

type SessionDeckBuildOptions = { template?: SlideTemplateDesignSystem | null; planVisuals?: boolean };

/**
 * Compone el deck y lo compila si cabe. Con una plantilla importada, las
 * diapositivas que no caben ni paginadas se devuelven para ajustarlas con IA.
 */
export async function prepareSessionDeck(workspace: DeliveryWorkspace, sessionId: string, options: SessionDeckBuildOptions = {}) {
  const identity = sessionDeckIdentity(workspace, sessionId);
  const generated = await generateCourseDeck({
    kind: "session",
    artifactId: workspace.artifact_id,
    sessionId,
    title: identity.session.title,
    slides: identity.material.slides,
  });
  const base = { version: SESSION_DECK_VERSION, sourceHash: identity.hash };
  if (!options.template && !options.planVisuals) {
    return { ...base, deck: generated.deckSpec, html: generated.html, qa: generated.qaReport, pendingFit: null };
  }
  const composed = sessionDeckSchema.parse(composeSessionDeck(generated.deckSpec, options));
  const misfits = composed.importedDesign ? importedDeckMisfits(composed, composed.importedDesign) : [];
  if (misfits.length) return { ...base, deck: composed, html: "", qa: null, pendingFit: misfits.map(misfit => misfit.message) };
  return { ...base, ...compileSessionDeck(composed), pendingFit: null };
}

/** Deck compilado; falla si el contenido no cabe en la plantilla elegida. */
export async function buildSessionDeck(workspace: DeliveryWorkspace, sessionId: string, options: SessionDeckBuildOptions = {}) {
  const prepared = await prepareSessionDeck(workspace, sessionId, options);
  if (!prepared.qa) throw new Error(prepared.pendingFit?.join(" ") || "El contenido no cabe en la plantilla seleccionada.");
  return { version: prepared.version, sourceHash: prepared.sourceHash, deck: prepared.deck, html: prepared.html, qa: prepared.qa };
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

/** Ajuste del texto a una plantilla importada, hecho en segundo plano con IA. */
export interface SessionDeckFit {
  status: "PENDING" | "DONE" | "FAILED";
  slides: number;
  rewritten?: number;
  messages?: string[];
}

export type SessionDeckResult = {
  id: string;
  status: "READY" | "QA_FAILED" | "PREPARING";
  sourceHash: string;
  qa: CourseDeckQaReport | null;
  fit: SessionDeckFit | null;
  options: SessionDeckOptions;
  templateTitle: string | null;
  visuals: SessionDeckVisuals;
};
