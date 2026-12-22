import { renderCourseDeckHtml } from "../render/html-deck-renderer.service";
import type { RenderableCourseDeck } from "../specs/course-deck.schema";
import { validateCourseDeckQuality } from "../validation/course-deck-qa.service";

export function compileCourseDeck(deckSpec: RenderableCourseDeck) {
  const startedAt = Date.now();
  const html = renderCourseDeckHtml(deckSpec);
  const renderedAt = Date.now();
  const qaReport = validateCourseDeckQuality({ deckSpec, html });

  return {
    html,
    qaReport,
    renderDurationMs: renderedAt - startedAt,
    qaDurationMs: Date.now() - renderedAt,
  };
}
