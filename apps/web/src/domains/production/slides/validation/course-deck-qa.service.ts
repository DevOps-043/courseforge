import { importedDeckMisfits } from "../import/imported-slide-layout-selection.service";
import type {
  RenderableCourseDeck as CourseDeckSpec,
  CourseSlideSpec,
} from "../specs/course-deck.schema";
import { isInstructionalChart } from "../charts/chart-eligibility.service";
import {
  containsProductionMetadataLeak,
  isLikelyNarrationLeak,
} from "../content/slide-visible-content.service";
import {
  copyBudgetForSlideType,
  hasUnexpectedVisibleLanguage,
  textLengthForVisibleSlide,
  normalizedVisibleText,
  MIN_SLIDE_EXPLANATION_CHARACTERS,
  hasSlideScaffolding,
} from "../content/slide-copy-policy.service";

export type CourseDeckQaSeverity = "error" | "warning";
export type CourseDeckQaStatus = "PASS" | "WARN" | "FAIL";

export interface CourseDeckQaFinding {
  code: string;
  message: string;
  severity: CourseDeckQaSeverity;
  slideId?: string;
}

export interface CourseDeckQaReport {
  checks: {
    chartContracts: boolean;
    htmlSafety: boolean;
    narrationLeakage: boolean;
    productionMetadataLeakage: boolean;
    renderContract: boolean;
    slideOrder: boolean;
    textDensity: boolean;
    visibleLanguage: boolean;
    visualAssets: boolean;
    visualDiversity: boolean;
  };
  findings: CourseDeckQaFinding[];
  generatedAt: string;
  status: CourseDeckQaStatus;
  summary: {
    chartCount: number;
    htmlBytes: number;
    maxTextCharactersOnSlide: number;
    slideCount: number;
    source: CourseDeckSpec["sourceSnapshot"]["source"];
    template: CourseDeckSpec["template"];
  };
}

const MAX_RECOMMENDED_SLIDE_TEXT_CHARS = 260;
const MAX_BLOCKING_SLIDE_TEXT_CHARS = 340;
const MIN_CONTENT_EXPLANATION_CHARS = MIN_SLIDE_EXPLANATION_CHARACTERS;

// Internal recovery messages must never become learner-facing content. This is
// intentionally narrow so concise but valid educational copy remains allowed.
const VISIBLE_PLACEHOLDER_PATTERNS = [
  /^\s*(?:idea|escena)\s+\d+\s*$/i,
  /\btexto de resumen claro\b/i,
  /\bmensaje final motivador\b/i,
  /\bcontenido pendiente de sintetizar\b/i,
  /\bcontenido personalizado pendiente de ampliar\b/i,
  /^\s*idea clave de la lecci[oó]n\s*$/i,
  /^\s*apoyo visual de la lecci[oó]n\s*$/i,
  /^\s*presentaci[oó]n del objetivo de aprendizaje\.?\s*$/i,
  /^\s*explicaci[oó]n breve de los puntos clave\.?\s*$/i,
  /^\s*cierre con una acci[oó]n o reflexi[oó]n para el estudiante\.?\s*$/i,
];

function textLengthForSlide(slide: CourseSlideSpec) {
  return textLengthForVisibleSlide(slide);
}

function visibleTextForBlock(block: CourseSlideSpec["bodyBlocks"][number]) {
  if (block.kind === "bullets") {
    return (block.items || []).join(" ");
  }

  return block.text || "";
}

function visibleTextForSlide(slide: CourseSlideSpec) {
  return [
    slide.title,
    slide.subtitle || "",
    ...slide.bodyBlocks.map(visibleTextForBlock),
  ].join(" ");
}

function pushFinding(
  findings: CourseDeckQaFinding[],
  finding: CourseDeckQaFinding,
) {
  findings.push(finding);
}

function validateSlideOrder(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  const orders = deckSpec.slides.map((slide) => slide.order);
  const ids = deckSpec.slides.map((slide) => slide.id);
  if (new Set(ids).size !== ids.length) {
    pushFinding(findings, {
      code: "duplicate_slide_id",
      message: "El deck contiene identificadores de diapositiva duplicados.",
      severity: "error",
    });
  }
  const uniqueOrders = new Set(orders);
  const expectedOrders = Array.from(
    { length: deckSpec.slides.length },
    (_, index) => index + 1,
  );

  if (uniqueOrders.size !== orders.length) {
    pushFinding(findings, {
      code: "duplicate_slide_order",
      message: "El deck contiene ordenes de slide duplicados.",
      severity: "error",
    });
  }

  const isContiguous = expectedOrders.every((order) => uniqueOrders.has(order));
  if (!isContiguous) {
    pushFinding(findings, {
      code: "non_contiguous_slide_order",
      message: "El deck debe tener ordenes de slide consecutivos desde 1.",
      severity: "error",
    });
  }
}

function validateVisualDiversity(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  const flexibleSlides = deckSpec.slides.filter((slide) => (
    slide.renderHints?.layout
    && !["center", "closing", "data"].includes(slide.renderHints.layout)
  ));
  let repeatedLayoutCount = 1;
  for (let index = 1; index < flexibleSlides.length; index += 1) {
    const current = flexibleSlides[index];
    const previous = flexibleSlides[index - 1];
    repeatedLayoutCount = current?.renderHints?.layout === previous?.renderHints?.layout
      ? repeatedLayoutCount + 1
      : 1;
    if (repeatedLayoutCount === 3 && current) {
      pushFinding(findings, {
        code: "repeated_slide_layout",
        message: "Tres diapositivas de contenido consecutivas reutilizan la misma estructura visual.",
        severity: "warning",
        slideId: current.id,
      });
    }
  }

  const uniqueLayouts = new Set(flexibleSlides.map((slide) => slide.renderHints?.layout));
  if (flexibleSlides.length >= 4 && uniqueLayouts.size < 2) {
    pushFinding(findings, {
      code: "low_layout_diversity",
      message: "El deck utiliza una sola estructura para todas sus diapositivas de contenido.",
      severity: "warning",
    });
  }
}

function validateVisibleProductionMetadata(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  for (const slide of deckSpec.slides) {
    if (!containsProductionMetadataLeak(visibleTextForSlide(slide))) continue;
    pushFinding(findings, {
      code: "visible_production_metadata",
      message: "La slide expone instrucciones o metadatos internos de producción.",
      severity: "error",
      slideId: slide.id,
    });
  }
}

function validateTextDensity(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  // Con una plantilla importada, la capacidad la definen sus campos y no los presupuestos de la base.
  if (deckSpec.importedDesign) {
    for (const { slide, message } of importedDeckMisfits(deckSpec, deckSpec.importedDesign)) {
      pushFinding(findings, { code: "imported_layout_overflow", message, severity: "error", slideId: slide.id });
    }
    return;
  }
  for (const slide of deckSpec.slides) {
    const slideTextLength = textLengthForSlide(slide);
    const budget = copyBudgetForSlideType(slide.type);

    if (slide.title.length > budget.maxTitleCharacters) {
      pushFinding(findings, {
        code: "long_slide_title",
        message: "El titulo excede el presupuesto de apoyo visual breve.",
        severity: "error",
        slideId: slide.id,
      });
    }

    if ((slide.subtitle?.length || 0) > budget.maxSubtitleCharacters) {
      pushFinding(findings, {
        code: "long_slide_subtitle",
        message: "El subtitulo excede el presupuesto de apoyo visual breve.",
        severity: "error",
        slideId: slide.id,
      });
    }

    const bodyItems = slide.bodyBlocks.flatMap((block) =>
      block.kind === "bullets" ? block.items || [] : block.text ? [block.text] : [],
    );
    if (bodyItems.length > budget.maxBodyItems) {
      pushFinding(findings, {
        code: "too_many_slide_points",
        message: "La slide tiene mas puntos de los permitidos para apoyo visual.",
        severity: "error",
        slideId: slide.id,
      });
    }
    const session = Boolean(deckSpec.sessionId);
    const longBodyItem = slide.bodyBlocks.some((block) => {
      if (block.kind === "bullets") return block.items?.some(item => item.length > budget.maxBodyItemCharacters);
      const limit = session && block.kind === "paragraph" ? budget.maxBodyCharacters : budget.maxBodyItemCharacters;
      return (block.text?.length ?? 0) > limit;
    });
    if (longBodyItem) {
      pushFinding(findings, {
        code: "long_slide_point",
        message: "Un punto visible excede el presupuesto de lectura rapida.",
        severity: "error",
        slideId: slide.id,
      });
    }

    if (slideTextLength > MAX_BLOCKING_SLIDE_TEXT_CHARS ||
        (session && bodyItems.join(" ").length > budget.maxBodyCharacters)) {
      pushFinding(findings, {
        code: "excessive_slide_text",
        message: "La slide concentra demasiado texto para una presentacion visual.",
        severity: "error",
        slideId: slide.id,
      });
      continue;
    }

    if (slideTextLength > MAX_RECOMMENDED_SLIDE_TEXT_CHARS) {
      pushFinding(findings, {
        code: "dense_slide_text",
        message: "La slide es legible, pero conviene reducir texto antes de produccion final.",
        severity: "warning",
        slideId: slide.id,
      });
    }
  }
}

function isVisiblePlaceholder(value: string) {
  return hasSlideScaffolding(value) || VISIBLE_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value.trim()));
}

/** Prevent internal recovery copy from being published as a completed deck. */
function validateSubstantiveVisibleCopy(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  for (const slide of deckSpec.slides) {
    const bodyItems = slide.bodyBlocks.flatMap((block) =>
      block.kind === "bullets" ? block.items || [] : block.text ? [block.text] : [],
    ).filter((item) => item.trim().length > 0);
    const candidateText = [slide.title, slide.subtitle || "", ...bodyItems];

    if (candidateText.some(isVisiblePlaceholder)) {
      pushFinding(findings, {
        code: "placeholder_visible_copy",
        message: "La diapositiva contiene texto interno pendiente de completar.",
        severity: "error",
        slideId: slide.id,
      });
    }

    // Covers may intentionally be title-only, but every content slide needs
    // at least one learner-facing statement.
    if (slide.type !== "cover" && !slide.chart && !slide.subtitle?.trim() && bodyItems.length === 0) {
      pushFinding(findings, {
        code: "empty_slide_body",
        message: "La diapositiva no contiene copy visible para el estudiante.",
        severity: "error",
        slideId: slide.id,
      });
    }
    // Measure the explanation, not the heading: a long title cannot compensate
    // for a body consisting only of a label. Covers, transitions and charts
    // have different instructional contracts and intentionally remain exempt.
    const explanation = normalizedVisibleText([slide.subtitle || "", ...bodyItems].join(" "));
    if (!["cover", "transition"].includes(slide.type) && !slide.chart
      && explanation.length > 0 && explanation.length < MIN_CONTENT_EXPLANATION_CHARS) {
      pushFinding(findings, {
        code: "insufficient_slide_explanation",
        message: "Desarrolla la idea con 2 o 3 puntos concretos respaldados por el contexto; no basta una etiqueta o reformular el titulo (minimo 60 caracteres de explicacion).",
        severity: "error",
        slideId: slide.id,
      });
    }
  }
}

function validateChartContracts(
  deckSpec: CourseDeckSpec,
  html: string,
  findings: CourseDeckQaFinding[],
) {
  const chartSlides = deckSpec.slides.filter((slide) => slide.chart);
  const renderedChartCount = (html.match(/class="cf-chart"/g) || []).length;

  if (renderedChartCount !== chartSlides.length) {
    pushFinding(findings, {
      code: "chart_render_mismatch",
      message: "La cantidad de graficas declaradas no coincide con las graficas SVG renderizadas.",
      severity: "error",
    });
  }

  for (const slide of deckSpec.slides) {
    if (slide.type === "data_explainer" && !slide.chart) {
      pushFinding(findings, {
        code: "data_slide_without_chart",
        message: "Una slide de datos debe incluir una grafica renderizable.",
        severity: "error",
        slideId: slide.id,
      });
    }

    if (!slide.chart) {
      continue;
    }

    if (!isInstructionalChart(slide.chart)) {
      pushFinding(findings, {
        code: "non_instructional_chart",
        message: "La grafica describe ritmo/duracion de video en lugar de informacion pedagogica de la leccion.",
        severity: "error",
        slideId: slide.id,
      });
    }

    if (slide.chart.sourceRefs.length === 0) {
      pushFinding(findings, {
        code: "chart_without_source_refs",
        message: "La grafica no declara referencias de origen para auditoria.",
        severity: "warning",
        slideId: slide.id,
      });
    }

    if (
      slide.chart.type === "proportion" &&
      slide.chart.value > slide.chart.total
    ) {
      pushFinding(findings, {
        code: "invalid_proportion_chart",
        message: "La grafica proporcional tiene un valor mayor que el total.",
        severity: "error",
        slideId: slide.id,
      });
    }
  }
}

function validateCoverage(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  const requiredSlideCount = Math.max(
    0,
    ...deckSpec.slides.map((slide) => slide.validationHints.targetSlideCount || 0),
  );

  if (requiredSlideCount > deckSpec.slides.length) {
    pushFinding(findings, {
      code: "insufficient_slide_coverage",
      message: `El video requiere al menos ${requiredSlideCount} slides por su duracion, pero el deck solo tiene ${deckSpec.slides.length}.`,
      severity: "error",
    });
  }
}

function validateContentUniqueness(deckSpec: CourseDeckSpec, findings: CourseDeckQaFinding[]) {
  const seenSlides = new Map<string, string>();
  for (const slide of deckSpec.slides) {
    const title = normalizedVisibleText(slide.title);
    const bodyItems = slide.bodyBlocks.flatMap((block) =>
      block.kind === "bullets" ? block.items || [] : block.text ? [block.text] : [],
    );
    if (title && bodyItems.some((item) => normalizedVisibleText(item) === title)) {
      pushFinding(findings, {
        code: "repeated_card_copy",
        message: "La slide repite su titulo como contenido visible.",
        severity: "error",
        slideId: slide.id,
      });
    }

    const signature = normalizedVisibleText([slide.title, slide.subtitle || "", ...bodyItems].join(" "));
    if (!signature) continue;
    const firstSlideId = seenSlides.get(signature);
    if (firstSlideId) {
      pushFinding(findings, {
        code: "duplicate_slide_copy",
        message: `La slide repite el contenido visible de ${firstSlideId}.`,
        severity: "error",
        slideId: slide.id,
      });
    } else {
      seenSlides.set(signature, slide.id);
    }
  }
}

function validateVisibleLanguage(deckSpec: CourseDeckSpec, findings: CourseDeckQaFinding[]) {
  for (const slide of deckSpec.slides) {
    if (hasUnexpectedVisibleLanguage(visibleTextForSlide(slide), deckSpec.locale)) {
      pushFinding(findings, {
        code: "visible_copy_wrong_language",
        message: `El texto visible no cumple el idioma solicitado (${deckSpec.locale}).`,
        severity: "error",
        slideId: slide.id,
      });
    }
  }
}

function validateVisualAssetContracts(
  deckSpec: CourseDeckSpec,
  html: string,
  findings: CourseDeckQaFinding[],
) {
  for (const slide of deckSpec.slides) {
    for (const asset of [slide.visualAssets?.background, slide.visualAssets?.supporting]) {
      if (!asset || asset.status !== "READY") continue;

      if (!asset.url || !asset.storagePath || !asset.checksum) {
        pushFinding(findings, {
          code: "incomplete_visual_asset",
          message: "Una imagen lista debe declarar URL, ruta de storage y checksum.",
          severity: "error",
          slideId: slide.id,
        });
        continue;
      }

      if (asset.purpose === "supporting" && asset.sourceRefs.length === 0) {
        pushFinding(findings, {
          code: "supporting_visual_without_sources",
          message: "Una imagen de apoyo debe conservar referencias de la fuente que la justifico.",
          severity: "error",
          slideId: slide.id,
        });
      }

      if (!html.includes(`data-visual-asset="${asset.id}"`)) {
        pushFinding(findings, {
          code: "visual_asset_render_mismatch",
          message: "Una imagen lista no fue insertada en el HTML del deck.",
          severity: "error",
          slideId: slide.id,
        });
      }
    }
  }
}

function validateNarrationLeakage(
  deckSpec: CourseDeckSpec,
  findings: CourseDeckQaFinding[],
) {
  for (const slide of deckSpec.slides) {
    if (!slide.speakerNotes) {
      continue;
    }

    if (
      isLikelyNarrationLeak({
        narration: slide.speakerNotes,
        visibleText: visibleTextForSlide(slide),
      })
    ) {
      pushFinding(findings, {
        code: "visible_avatar_narration",
        message: "La slide parece incluir narracion del avatar como contenido visible.",
        severity: "error",
        slideId: slide.id,
      });
    }
  }
}

function stripTrustedTemplateRuntime(html: string) {
  return html.replace(
    /<script\b(?=[^>]*\bdata-soflia-template-runtime=(["'])soflia-deck\1)[^>]*>[\s\S]*?<\/script>/gi,
    "",
  );
}

function validateHtmlSafety(html: string, findings: CourseDeckQaFinding[]) {
  const htmlForSafetyScan = stripTrustedTemplateRuntime(html);
  const disallowedPatterns = [
    { code: "script_tag", pattern: /<script\b/i },
    { code: "iframe_tag", pattern: /<iframe\b/i },
    { code: "object_tag", pattern: /<object\b/i },
    { code: "embed_tag", pattern: /<embed\b/i },
    { code: "javascript_url", pattern: /javascript:/i },
    { code: "inline_event_handler", pattern: /\son[a-z]+\s*=/i },
  ];

  for (const pattern of disallowedPatterns) {
    if (pattern.pattern.test(htmlForSafetyScan)) {
      pushFinding(findings, {
        code: pattern.code,
        message: "El HTML renderizado contiene una construccion no permitida.",
        severity: "error",
      });
    }
  }
}

function validateRenderContract(
  deckSpec: CourseDeckSpec,
  html: string,
  findings: CourseDeckQaFinding[],
) {
  const renderedSlideCount = (html.match(/<section class="slide/g) || []).length;

  if (renderedSlideCount !== deckSpec.slides.length) {
    pushFinding(findings, {
      code: "slide_render_mismatch",
      message: "La cantidad de slides declaradas no coincide con las slides HTML renderizadas.",
      severity: "error",
    });
  }

  if (!html.includes(`width=${deckSpec.width}`)) {
    pushFinding(findings, {
      code: "missing_viewport_contract",
      message: "El HTML no declara el viewport fijo esperado para exportacion.",
      severity: "error",
    });
  }
}

function buildChecks(findings: CourseDeckQaFinding[]) {
  return {
    chartContracts: !findings.some((finding) =>
      finding.severity === "error" &&
      [
        "chart_render_mismatch",
        "data_slide_without_chart",
        "invalid_proportion_chart",
        "non_instructional_chart",
        "long_slide_point",
        "long_slide_subtitle",
        "long_slide_title",
        "placeholder_visible_copy",
        "empty_slide_body",
        "too_many_slide_points",
      ].includes(finding.code),
    ),
    htmlSafety: !findings.some((finding) =>
      finding.severity === "error" &&
      [
        "embed_tag",
        "iframe_tag",
        "inline_event_handler",
        "javascript_url",
        "object_tag",
        "script_tag",
      ].includes(finding.code),
    ),
    narrationLeakage: !findings.some((finding) =>
      finding.severity === "error" && finding.code === "visible_avatar_narration",
    ),
    productionMetadataLeakage: !findings.some((finding) =>
      finding.severity === "error" && finding.code === "visible_production_metadata",
    ),
    renderContract: !findings.some((finding) =>
      finding.severity === "error" &&
      ["missing_viewport_contract", "slide_render_mismatch"].includes(finding.code),
    ),
    slideOrder: !findings.some((finding) =>
      finding.severity === "error" &&
      ["duplicate_slide_id", "duplicate_slide_order", "non_contiguous_slide_order"].includes(finding.code),
    ),
    textDensity: !findings.some((finding) =>
      finding.severity === "error" && [
        "excessive_slide_text",
        "duplicate_slide_copy",
        "long_slide_point",
        "long_slide_subtitle",
        "long_slide_title",
        "repeated_card_copy",
        "insufficient_slide_explanation",
        "placeholder_visible_copy",
        "empty_slide_body",
        "too_many_slide_points",
      ].includes(finding.code),
    ),
    visibleLanguage: !findings.some((finding) =>
      finding.severity === "error" && finding.code === "visible_copy_wrong_language",
    ),
    visualAssets: !findings.some((finding) =>
      finding.severity === "error" && [
        "incomplete_visual_asset",
        "supporting_visual_without_sources",
        "visual_asset_render_mismatch",
      ].includes(finding.code),
    ),
    visualDiversity: !findings.some((finding) =>
      ["low_layout_diversity", "repeated_slide_layout"].includes(finding.code),
    ),
  };
}

function resolveStatus(findings: CourseDeckQaFinding[]): CourseDeckQaStatus {
  if (findings.some((finding) => finding.severity === "error")) {
    return "FAIL";
  }

  if (findings.some((finding) => finding.severity === "warning")) {
    return "WARN";
  }

  return "PASS";
}

/** Shared by synthesis repair and final QA so invalid copy cannot bypass the quality gate. */
export function validateCourseDeckVisibleCopy(deckSpec: CourseDeckSpec): CourseDeckQaFinding[] {
  const findings: CourseDeckQaFinding[] = [];
  validateTextDensity(deckSpec, findings);
  validateSubstantiveVisibleCopy(deckSpec, findings);
  validateContentUniqueness(deckSpec, findings);
  validateVisibleLanguage(deckSpec, findings);
  validateNarrationLeakage(deckSpec, findings);
  validateVisibleProductionMetadata(deckSpec, findings);
  return findings;
}

export function summarizeCourseDeckQaErrors(report: CourseDeckQaReport): string {
  const groups = new Map<string, { message: string; count: number }>();
  for (const finding of report.findings.filter((item) => item.severity === "error")) {
    const group = groups.get(finding.code);
    if (group) group.count += 1;
    else groups.set(finding.code, {
      message: finding.code === "duplicate_slide_copy" ? "Contenido repetido entre diapositivas" : finding.message,
      count: 1,
    });
  }
  return Array.from(groups.values()).map(({ message, count }) => `${message}${count > 1 ? ` (${count} incidencias)` : ""}`).join("; ");
}

export function validateCourseDeckQuality(params: {
  deckSpec: CourseDeckSpec;
  html: string;
}): CourseDeckQaReport {
  const findings: CourseDeckQaFinding[] = [];

  validateSlideOrder(params.deckSpec, findings);
  validateVisualDiversity(params.deckSpec, findings);
  findings.push(...validateCourseDeckVisibleCopy(params.deckSpec));
  validateCoverage(params.deckSpec, findings);
  validateChartContracts(params.deckSpec, params.html, findings);
  validateVisualAssetContracts(params.deckSpec, params.html, findings);
  validateHtmlSafety(params.html, findings);
  validateRenderContract(params.deckSpec, params.html, findings);

  const maxTextCharactersOnSlide = params.deckSpec.slides.reduce(
    (max, slide) => Math.max(max, textLengthForSlide(slide)),
    0,
  );
  const chartCount = params.deckSpec.slides.filter((slide) => slide.chart).length;

  return {
    checks: buildChecks(findings),
    findings,
    generatedAt: new Date().toISOString(),
    status: resolveStatus(findings),
    summary: {
      chartCount,
      htmlBytes: Buffer.byteLength(params.html, "utf8"),
      maxTextCharactersOnSlide,
      slideCount: params.deckSpec.slides.length,
      source: params.deckSpec.sourceSnapshot.source,
      template: params.deckSpec.template,
    },
  };
}
