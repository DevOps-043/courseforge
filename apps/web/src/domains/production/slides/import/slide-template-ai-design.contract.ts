import { z } from "zod";

/** Límites del diseño de plantillas con IA; el HTML resultante pasa además por los límites de importación. */
export const SLIDE_TEMPLATE_AI_DESIGN_LIMITS = Object.freeze({
  instructionCharacters: 12_000,
  htmlCharacters: 200_000,
  responseBytes: 400_000,
  outputTokens: 32_000,
  timeoutMs: 240_000,
  /** Presupuesto global con margen para confirmar el estado antes de los 15 minutos. */
  workerTimeoutMs: 12 * 60_000,
  attempts: 3,
  minLayouts: 5,
  maxLayouts: 12,
  /** Un trabajo sin respuesta en este plazo se considera interrumpido. */
  staleMs: 15 * 60 * 1000,
});

export const SLIDE_TEMPLATE_AI_DESIGN_MODES = ["create", "rewrite"] as const;
export type SlideTemplateAiDesignMode = (typeof SLIDE_TEMPLATE_AI_DESIGN_MODES)[number];

/** Procedencia de una plantilla diseñada con IA. No guarda la instrucción: solo su huella. */
export const generatedSlideTemplateDesignSchema = z.object({
  model: z.string().trim().min(1).max(120),
  promptDigest: z.string().regex(/^[a-f0-9]{64}$/),
  revision: z.number().int().min(1).max(1000),
  summary: z.string().trim().max(1000),
}).strict();
export type GeneratedSlideTemplateDesign = z.infer<typeof generatedSlideTemplateDesignSchema>;

export const slideTemplateAiDesignResponseSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  html: z.string().min(1).max(SLIDE_TEMPLATE_AI_DESIGN_LIMITS.htmlCharacters),
}).passthrough();

/**
 * Tipografías disponibles sin descargar recursos: la CSP de los previews y del
 * deck de sesión no admite fuentes externas.
 */
export const SLIDE_TEMPLATE_FONT_STACKS = Object.freeze([
  "Georgia, 'Times New Roman', serif",
  "'Palatino Linotype', Palatino, 'Book Antiqua', serif",
  "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  "'Helvetica Neue', Helvetica, Arial, sans-serif",
  "'Trebuchet MS', 'Lucida Sans Unicode', sans-serif",
  "Verdana, Geneva, sans-serif",
  "'Gill Sans', 'Gill Sans MT', Calibri, sans-serif",
  "'Courier New', Courier, monospace",
  "ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace",
]);

/** Estado de un trabajo de diseño, registrado en los mensajes TOOL de la conversación. */
export const slideTemplateAiDesignJobSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["PENDING", "DONE", "FAILED"]),
  mode: z.enum(SLIDE_TEMPLATE_AI_DESIGN_MODES),
  requestedAt: z.string().datetime(),
}).strict();
export type SlideTemplateAiDesignJob = z.infer<typeof slideTemplateAiDesignJobSchema>;
