import { buildCourseDeckSpecFromComponent } from "../planning/course-deck-from-component.service";
import { buildCourseDeckSpecFromSession, type SessionCourseDeckSpec, type SessionDeckSource } from "../planning/course-deck-from-session.service";
import { compileCourseDeck } from "./compile-course-deck.service";
import { APP_CONFIG } from "../../../../config/app";
import { buildDeckBrief } from "../agents/deck-brief-agent.service";
import { buildEvidencePack } from "../agents/lesson-evidence-agent.service";
import {
  SLIDE_AGENT_PROMPT_CODES,
  SLIDE_AGENT_PROMPT_SCOPE,
  type SlideAgentModelConfig,
  type SlideAgentPromptConfig,
  type SlideAgentPromptKey,
} from "../agents/slide-agent-prompt-codes";
import { buildSlidePlan } from "../agents/slide-strategy-agent.service";
import { buildVisualAssignmentMap } from "../agents/visual-template-selection-agent.service";
import { synthesizeDeckVisibleCopy } from "../agents/visible-copy-synthesis-agent.service";
import type {
  CourseChartSpec,
  CourseDeckSpec,
  SlideDeckGenerateInput,
  RenderableCourseDeck,
} from "../specs/course-deck.schema";
import { slideDeckGenerateInputSchema } from "../specs/course-deck.schema";
import type { SlideSourcePack } from "../content/slide-source-pack.service";
import type { VideoDurationContract } from "@/domains/video-duration/video-duration-policy";
import { summarizeCourseDeckQaErrors, type CourseDeckQaReport } from "../validation/course-deck-qa.service";

export type CourseDeckGenerationStageId =
  | "deck_brief"
  | "evidence_pack"
  | "slide_plan"
  | "visual_direction"
  | "chart_data"
  | "visible_copy_synthesis"
  | "html_render"
  | "quality_gate";

export interface CourseDeckGenerationStage {
  durationMs: number;
  id: CourseDeckGenerationStageId;
  output: Record<string, unknown>;
  status: "SUCCEEDED";
}

interface CourseDeckGenerationResult<TDeck, TStage = CourseDeckGenerationStage> {
  deckSpec: TDeck;
  html: string;
  qaReport: CourseDeckQaReport;
  stages: TStage[];
}

interface GenerateCourseDeckParams {
  deadlineAt?: number;
  importedDesign?: CourseDeckSpec["importedDesign"];
  agentModels?: SlideAgentModelConfig;
  agentPrompts?: SlideAgentPromptConfig;
  artifactId: string;
  component: {
    content?: unknown;
    id: string;
    source_refs?: unknown;
    sourcePack?: SlideSourcePack;
    type?: string | null;
    durationContract?: VideoDurationContract;
  };
  input: SlideDeckGenerateInput;
}

type SessionSource = SessionDeckSource & {
  kind: "session";
  /** Solo el worker editorial entrega contexto público; Producción recibe copy aprobado. */
  copyContext?: {
    sourcePack: SlideSourcePack;
    narratives: string[];
    agentModels?: SlideAgentModelConfig;
    deadlineAt?: number;
    iterationInstructions?: string;
  };
};
type ComponentSource = GenerateCourseDeckParams & { kind: "component"; synthesizeCopy?: boolean };
type PreparedSource = { kind: "prepared"; deckSpec: CourseDeckSpec; copyContext?: GenerateCourseDeckParams };

interface PreparedStage {
  durationMs: number;
  name: CourseDeckGenerationStageId;
  status: "success";
  summary: string;
}

interface VisualJob {
  generatedCount: number;
  jobId: string | null;
}

interface AcademyVisuals {
  deckSpec: CourseDeckSpec;
  backgroundVisuals: VisualJob;
  supportingVisuals: VisualJob;
}

interface AcademyDeckPreparation {
  prepareSpec: (deckSpec: CourseDeckSpec) => Promise<CourseDeckSpec>;
  addVisuals: (deckSpec: CourseDeckSpec) => Promise<AcademyVisuals>;
  onQa: (report: CourseDeckQaReport, stages: AcademyResult["stages"]) => void;
}

type AcademyResult = CourseDeckGenerationResult<CourseDeckSpec, CourseDeckGenerationStage | PreparedStage> & {
  visuals: AcademyVisuals;
};

function promptStageOutput(
  agentPrompts: SlideAgentPromptConfig | undefined,
  key: SlideAgentPromptKey,
) {
  const prompt = agentPrompts?.[key];
  return {
    promptCode: SLIDE_AGENT_PROMPT_CODES[key],
    promptConfigured: Boolean(prompt),
    promptScope: prompt?.scope || SLIDE_AGENT_PROMPT_SCOPE,
    promptSource: prompt?.source || null,
    promptVersion: prompt?.version || null,
  };
}

function modelStageOutput(
  agentModels: SlideAgentModelConfig | undefined,
  key: SlideAgentPromptKey,
) {
  const model = agentModels?.[key];
  return {
    modelConfigured: Boolean(model),
    modelFallback: model?.fallbackModel || null,
    modelName: model?.modelName || null,
    modelSettingType: SLIDE_AGENT_PROMPT_CODES[key],
    modelTemperature: model?.temperature ?? null,
    modelThinkingLevel: model?.thinkingLevel || null,
  };
}

function agentStageOutput(
  params: GenerateCourseDeckParams,
  key: SlideAgentPromptKey,
) {
  const canExecuteConfiguredModel = key === "visibleCopy";
  return {
    ...promptStageOutput(params.agentPrompts, key),
    ...modelStageOutput(params.agentModels, key),
    executionMode: canExecuteConfiguredModel ? "MODEL_OR_FALLBACK" : "DETERMINISTIC",
    modelExecuted: false,
  };
}

function summarizeCharts(deckSpec: CourseDeckSpec) {
  const charts = deckSpec.slides
    .map((slide) => slide.chart)
    .filter(Boolean) as CourseChartSpec[];
  const byType = charts.reduce<Record<CourseChartSpec["type"], number>>(
    (totals, chart) => {
      totals[chart.type] += 1;
      return totals;
    },
    {
      area: 0,
      bar: 0,
      line: 0,
      proportion: 0,
    },
  );

  return {
    byType,
    chartCount: charts.length,
    sourcedChartCount: charts.filter((chart) => chart.sourceRefs.length > 0).length,
  };
}

function runStage<T>(
  stages: CourseDeckGenerationStage[],
  id: CourseDeckGenerationStageId,
  work: () => { output: Record<string, unknown>; value: T },
) {
  const startedAt = Date.now();
  const result = work();

  stages.push({
    durationMs: Date.now() - startedAt,
    id,
    output: result.output,
    status: "SUCCEEDED",
  });

  return result.value;
}

function compilationStages(
  params: GenerateCourseDeckParams,
  { html, qaReport, renderDurationMs, qaDurationMs }: ReturnType<typeof compileCourseDeck>,
): CourseDeckGenerationStage[] {
  return [{
    durationMs: renderDurationMs,
    id: "html_render",
    output: {
      htmlBytes: new TextEncoder().encode(html).length,
      renderer: "soflia-engine-slides-v1",
    },
    status: "SUCCEEDED",
  }, {
    durationMs: qaDurationMs,
    id: "quality_gate",
    output: {
      findingCount: qaReport.findings.length,
      ...agentStageOutput(params, "qa"),
      status: qaReport.status,
    },
    status: "SUCCEEDED",
  }];
}

function planCourseDeckFromComponent(params: GenerateCourseDeckParams) {
  const stages: CourseDeckGenerationStage[] = [];

  const brief = runStage(stages, "deck_brief", () => {
    const deckBrief = buildDeckBrief({
      component: params.component,
      input: params.input,
    });

    return {
      output: {
        componentId: deckBrief.componentId,
        componentType: deckBrief.componentType,
        hasCustomSlides: deckBrief.hasCustomSlides,
        ...agentStageOutput(params, "deckBrief"),
        scriptSectionCount: deckBrief.scriptSectionCount,
        sourceMode: deckBrief.sourceMode,
        sourcePackCount: params.component.sourcePack?.items.length || 0,
        storyboardItemCount: deckBrief.storyboardItemCount,
        targetSlideCount: deckBrief.targetSlideCount,
      },
      value: deckBrief,
    };
  });

  const evidence = runStage(stages, "evidence_pack", () => {
    const evidencePack = buildEvidencePack({
      component: params.component,
    });

    return {
      output: {
        claimCount: evidencePack.claimCount,
        hasSourceRefs: evidencePack.hasSourceRefs,
        ...agentStageOutput(params, "evidence"),
        sourceInsightCounts: evidencePack.sourceInsightCounts,
        sourceRefCount: evidencePack.sourceRefs.length,
      },
      value: evidencePack,
    };
  });

  const slidePlan = runStage(stages, "slide_plan", () => {
    const plannedSlides = buildSlidePlan({
      brief,
      component: params.component,
      evidence,
      input: params.input,
    });

    return {
      output: {
        evidenceSourceCount: plannedSlides.evidenceSourceCount,
        plannedSlideCount: plannedSlides.slides.length,
        ...agentStageOutput(params, "slideStrategy"),
        slideTypes: plannedSlides.slides.reduce<Record<string, number>>((totals, slide) => {
          totals[slide.type] = (totals[slide.type] || 0) + 1;
          return totals;
        }, {}),
        sourceMode: plannedSlides.sourceMode,
        template: plannedSlides.template,
      },
      value: plannedSlides,
    };
  });

  const visualAssignments = runStage(stages, "visual_direction", () => {
    const assignments = buildVisualAssignmentMap(slidePlan);

    return {
      output: {
        assignmentCount: assignments.assignments.length,
        layoutCounts: assignments.layoutCounts,
        ...agentStageOutput(params, "visualTemplate"),
      },
      value: assignments,
    };
  });

  const deckSpec = runStage(stages, "chart_data", () => {
    const plannedDeck = buildCourseDeckSpecFromComponent({
      ...params,
      planning: {
        evidence,
        slidePlan,
        visualAssignments,
      },
    });
    const chartSummary = summarizeCharts(plannedDeck);

    return {
      output: {
        ...chartSummary,
        slideCount: plannedDeck.slides.length,
        source: plannedDeck.sourceSnapshot.source,
        sourceMode: brief.sourceMode,
        template: plannedDeck.template,
        visibleCopyAgent: agentStageOutput(params, "visibleCopy"),
      },
      value: plannedDeck,
    };
  });

  return { deckSpec, stages };
}

/** Síntesis editorial común; conserva la identidad del origen y su trazabilidad. */
async function synthesizeCourseDeckCopy<TDeck extends RenderableCourseDeck>(
  params: GenerateCourseDeckParams,
  draft: { deckSpec: TDeck; stages: CourseDeckGenerationStage[] },
) {
  const startedAt = Date.now();
  const synthesis = params.input.customSlides?.length
    ? {
        deckSpec: draft.deckSpec,
        trace: {
          appliedSlideCount: 0,
          batches: [{
            applied: false,
            attempts: 0,
            batchNumber: 1,
            model: "manual-input",
            provider: "deterministic_fallback" as const,
            slides: draft.deckSpec.slides.map((slide) => ({
              slideId: slide.id,
              sourceRefs: slide.validationHints.sourceRefs,
            })),
            warning: "El copy manual se conserva sin reescritura automatica.",
          }],
          model: "manual-input",
          provider: "deterministic_fallback" as const,
          warning: "El copy manual se conserva sin reescritura automatica.",
        },
      }
    : await synthesizeDeckVisibleCopy({
        importedDesign: params.importedDesign,
        deckSpec: draft.deckSpec,
        model: params.agentModels?.visibleCopy,
        prompt: params.agentPrompts?.visibleCopy,
        sourcePack: params.component.sourcePack,
        deadlineAt: params.deadlineAt,
        iterationInstructions: params.input.iterationInstructions,
      });
  const manualCopy = synthesis.trace.model === "manual-input";
  const modelExecuted = synthesis.trace.batches.some((batch) => batch.attempts > 0);
  const deterministicFallback = synthesis.trace.provider === "deterministic_fallback" && !manualCopy;
  console.info("[SlideGenerator] Visible copy synthesis completed", {
    appliedSlideCount: synthesis.trace.appliedSlideCount,
    componentId: params.component.id,
    event: "slide_visible_copy_synthesized",
    model: synthesis.trace.model,
    modelExecuted,
    provider: synthesis.trace.provider,
    usedFallback: deterministicFallback,
    warningPresent: Boolean(synthesis.trace.warning),
  });
  draft.stages.push({
    durationMs: Date.now() - startedAt,
    id: "visible_copy_synthesis",
    output: {
      ...agentStageOutput(params, "visibleCopy"),
      appliedSlideCount: synthesis.trace.appliedSlideCount,
      batches: synthesis.trace.batches,
      executionMode: manualCopy ? "MANUAL" : deterministicFallback ? "DETERMINISTIC_FALLBACK" : "MODEL",
      model: synthesis.trace.model,
      modelExecuted,
      provider: synthesis.trace.provider,
      warning: synthesis.trace.warning,
    },
    status: "SUCCEEDED",
  });
  if (params.input.iterationInstructions && synthesis.trace.appliedSlideCount !== draft.deckSpec.slides.length) {
    throw new Error("No se pudo completar la iteración con IA. Se conserva la presentación anterior. Revisa el diagnóstico del proveedor antes de reintentar.");
  }
  return { deckSpec: synthesis.deckSpec, stages: draft.stages };
}

function preparedStages(deckSpec: CourseDeckSpec, qaReport: CourseDeckQaReport): PreparedStage[] {
  const stages: Array<[CourseDeckGenerationStageId, string]> = [
    ["deck_brief", "Spec preparado desde storyboard de produccion."],
    ["slide_plan", `Se reutilizaron ${deckSpec.slides.length} slides preparadas.`],
    ["chart_data", "Graficas resueltas desde el spec preparado."],
    ["visual_direction", `Template ${deckSpec.template}.`],
    ["html_render", "HTML renderizado desde spec preparado."],
    ["quality_gate", `QA ${qaReport.status}.`],
  ];
  return stages.map(([name, summary]) => ({ durationMs: 0, name, status: "success", summary }));
}

async function planCourseDeck(source: SessionSource | ComponentSource | PreparedSource) {
  switch (source.kind) {
    case "session": {
      const deckSpec = buildCourseDeckSpecFromSession(source, !source.copyContext);
      if (!source.copyContext) return { deckSpec, stages: [] };
      // Se usa el mismo sintetizador y QA que Academy antes de aprobar Materiales.
      const copyContext = source.copyContext;
      const synthesized = await synthesizeCourseDeckCopy({
        artifactId: source.artifactId,
        agentModels: copyContext.agentModels,
        deadlineAt: copyContext.deadlineAt,
        component: { id: source.sessionId, sourcePack: copyContext.sourcePack },
        input: slideDeckGenerateInputSchema.parse({ iterationInstructions: copyContext.iterationInstructions }),
      }, { stages: [], deckSpec: { ...deckSpec,
        slides: deckSpec.slides.map((slide, index) => ({ ...slide, speakerNotes: copyContext.narratives[index] })),
      } });
      return { deckSpec: { ...synthesized.deckSpec,
        slides: synthesized.deckSpec.slides.map(slide => ({ ...slide, speakerNotes: undefined })),
      }, stages: synthesized.stages };
    }
    case "prepared":
      if (source.copyContext && (source.copyContext.artifactId !== source.deckSpec.artifactId ||
        source.copyContext.component.id !== source.deckSpec.materialComponentId)) {
        throw new Error("El deck de la iteración no corresponde al componente autorizado.");
      }
      return source.copyContext
        ? synthesizeCourseDeckCopy(source.copyContext, { deckSpec: source.deckSpec, stages: [] })
        : { deckSpec: source.deckSpec, stages: [] };
    case "component": {
      const draft = planCourseDeckFromComponent(source);
      return source.synthesizeCopy === false ? draft : synthesizeCourseDeckCopy(source, draft);
    }
  }
}

/** Crea el deck desde el origen autorizado que entrega cada consumidor. */
export function generateCourseDeck(source: SessionSource): Promise<CourseDeckGenerationResult<SessionCourseDeckSpec>>;
export function generateCourseDeck(source: ComponentSource): Promise<CourseDeckGenerationResult<CourseDeckSpec>>;
export function generateCourseDeck(source: ComponentSource | PreparedSource, academy: AcademyDeckPreparation): Promise<AcademyResult>;
export async function generateCourseDeck(
  source: SessionSource | ComponentSource | PreparedSource,
  academy?: AcademyDeckPreparation,
): Promise<CourseDeckGenerationResult<SessionCourseDeckSpec | CourseDeckSpec, CourseDeckGenerationStage | PreparedStage> & {
  visuals?: AcademyVisuals;
}> {
  const { deckSpec, stages: planningStages } = await planCourseDeck(source);
  const initial = compileCourseDeck(deckSpec);
  const stages = source.kind === "component"
    ? [...planningStages, ...compilationStages(source, initial)]
    : source.kind === "prepared" ? [...planningStages, ...preparedStages(source.deckSpec, initial.qaReport)] : planningStages;
  if (!academy || !("materialComponentId" in deckSpec)) {
    return { deckSpec, html: initial.html, qaReport: initial.qaReport, stages };
  }

  academy.onQa(initial.qaReport, stages);
  const prepared = await academy.prepareSpec(deckSpec);
  const structural = compileCourseDeck(prepared);
  academy.onQa(structural.qaReport, stages);
  if (structural.qaReport.status === "FAIL") {
    throw new Error(`Deck ${APP_CONFIG.name} no paso QA estructural: ${summarizeCourseDeckQaErrors(structural.qaReport)}`);
  }
  const visuals = await academy.addVisuals(prepared);
  const result = compileCourseDeck(visuals.deckSpec);
  if (result.qaReport.status === "FAIL") {
    academy.onQa(result.qaReport, stages);
    throw new Error(`Deck ${APP_CONFIG.name} no paso QA: ${summarizeCourseDeckQaErrors(result.qaReport)}`);
  }
  return {
    deckSpec: visuals.deckSpec,
    html: result.html,
    qaReport: result.qaReport,
    stages,
    visuals,
  };
}
