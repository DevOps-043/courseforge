import { hasInternalText } from "../lib/session-quality";
import { deliveryHash } from "../lib/delivery-hash";
import type { DeliveryWorkspace } from "../types/delivery.schemas";
import { generateCourseDeck } from "../../production/slides/generation/course-deck-generation-orchestrator.service";
import type { CourseDeckQaReport } from "../../production/slides/validation/course-deck-qa.service";

export const SESSION_DECK_VERSION = "session-deck-v4";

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

export async function buildSessionDeck(workspace: DeliveryWorkspace, sessionId: string) {
  const identity = sessionDeckIdentity(workspace, sessionId);
  const { deckSpec: deck, html, qaReport: qa } = await generateCourseDeck({
    kind: "session",
    artifactId: workspace.artifact_id,
    sessionId,
    title: identity.session.title,
    slides: identity.material.slides,
  });
  return { version: SESSION_DECK_VERSION, sourceHash: identity.hash, deck, html, qa };
}

export type SessionDeckResult = {
  id: string;
  status: "READY" | "QA_FAILED";
  sourceHash: string;
  qa: CourseDeckQaReport;
};
