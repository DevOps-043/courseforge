import type { SessionMaterials } from "../types/delivery.schemas";
import type { SlideAgentModelConfig } from "../../production/slides/agents/slide-agent-prompt-codes";
import { generateCourseDeck } from "../../production/slides/generation/course-deck-generation-orchestrator.service";
import type { SlideSourcePack } from "../../production/slides/content/slide-source-pack.service";

export class SessionSlideCopyError extends Error {}

/** Convierte el borrador en copy público antes del respaldo documental y la aprobación. */
export async function synthesizeSessionSlideCopy(params: {
  artifactId: string;
  sessionId: string;
  title: string;
  material: SessionMaterials;
  agentModels: SlideAgentModelConfig;
  deadlineAt: number;
  iterationInstructions?: string;
  sourceEvidence?: ReadonlyArray<{ id: string; title: string; text: string }>;
}) {
  const { material } = params;
  // Solo evidencia aprobada y conceptos públicos. Nunca respuestas ni notas del facilitador.
  const sourcePack: SlideSourcePack = {
    items: [],
    sourceRefs: [...new Set([...(params.sourceEvidence || []).map(source => source.id), ...material.concepts.flatMap(concept => concept.sourceRefs)])],
    // Si hay extractos autorizados, son la evidencia; los conceptos siguen como narrativa.
    insights: params.sourceEvidence?.length ? params.sourceEvidence.map(source => ({
      sourceRef: source.id, title: source.title, type: "concept" as const, bodyItems: [source.text],
    })) : material.concepts.flatMap(concept => concept.sourceRefs.map(sourceRef => ({
      sourceRef, title: concept.title, type: "concept" as const,
      bodyItems: [concept.explanation, concept.example].filter(Boolean),
    }))),
  };
  const result = await generateCourseDeck({
    kind: "session", artifactId: params.artifactId, sessionId: params.sessionId, title: params.title,
    slides: material.slides.map(({ title, points, sourceRefs }) => ({ title, points, sourceRefs })),
    copyContext: {
      sourcePack, agentModels: params.agentModels, deadlineAt: params.deadlineAt,
      iterationInstructions: params.iterationInstructions,
      narratives: material.slides.map(slide => material.concepts
        .filter(concept => slide.blockId && concept.blockId
          ? slide.blockId === concept.blockId
          : concept.sourceRefs.some(ref => slide.sourceRefs.includes(ref)))
        .map(concept => `${concept.title}: ${concept.explanation} ${concept.example}`).join("\n")),
    },
  });
  if (result.qaReport.status === "FAIL") {
    throw new SessionSlideCopyError("No se pudo desarrollar el contenido educativo de las diapositivas. Revisa los conceptos y las fuentes de la sesión.");
  }
  return material.slides.map((original, index) => {
    const slide = result.deckSpec.slides[index];
    return { ...original, title: slide.title,
      points: [slide.subtitle || "", ...slide.bodyBlocks.flatMap(block => block.items || (block.text ? [block.text] : []))].filter(Boolean),
    };
  });
}
