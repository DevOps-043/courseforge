import { isOpenAiReasoningModel } from "../../../shared/ai/text-model-provider";

import { TEXT_MODEL_OPTIONS } from "../../../shared/ai/text-model-options";

export type VideoStudioModelProvider = "openai";

export interface VideoStudioModelOption {
  description: string;
  label: string;
  provider: VideoStudioModelProvider;
  value: string;
}

/**
 * Catálogo compartido con Configuración por fase, limitado a modelos de texto.
 * Los modelos de imagen no se exponen porque el asistente devuelve propuestas JSON.
 */
export const VIDEO_STUDIO_MODEL_OPTIONS: readonly VideoStudioModelOption[] = TEXT_MODEL_OPTIONS.map((option) => ({
  ...option,
  provider: "openai",
}));

export const VIDEO_STUDIO_MODEL_IDS = VIDEO_STUDIO_MODEL_OPTIONS.map((option) => option.value) as [string, ...string[]];

export function getVideoStudioModelProvider(model: string): VideoStudioModelProvider | null {
  return VIDEO_STUDIO_MODEL_OPTIONS.find((option) => option.value === model)?.provider || null;
}

export function isVideoStudioReasoningModel(model: string) {
  return isOpenAiReasoningModel(model);
}
