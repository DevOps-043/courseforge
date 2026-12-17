import { TEXT_MODEL_OPTIONS } from "./text-model-options";

export type TextModelProvider = "openai";

export const COURSE_TEXT_MODELS = { model: "gpt-6.1-terra", fallbackModel: "gpt-6.2-sol" } as const;

const GPT_TEXT_MODEL_UPGRADES = new Map([
  ["gpt-5.6-luna", "gpt-6-luna"],
  ["gpt-5.6-terra", COURSE_TEXT_MODELS.model],
  ["gpt-5.6-sol", COURSE_TEXT_MODELS.fallbackModel],
  ["gpt-6.2-astra", "gpt-6.3-astra"],
]);

export function isOpenAiReasoningModel(model: string) {
  return /^(?:gpt-[5-9](?:[.\-]|$)|o[134](?:-|$))/i.test(model.trim());
}

export function normalizeOpenAiReasoningEffort(value: string) {
  switch (value.trim().toLowerCase()) {
    case "none":
    case "minimal":
    case "low": return "low";
    case "high": return "high";
    case "max":
    case "xhigh": return "xhigh";
    default: return "medium";
  }
}

export async function withTextModelFallback<T>(model: string, fallback: string, request: (model: string) => Promise<T>) {
  try {
    return await request(model);
  } catch (error) {
    if (!fallback || fallback === model) throw error;
    return request(fallback);
  }
}

export function getTextModelProvider(modelName: string): TextModelProvider | null {
  return TEXT_MODEL_OPTIONS.some(({ value }) => value === modelName.trim()) ? "openai" : null;
}

function findCurrentTextModel(model?: string | null) {
  const id = model?.trim().toLowerCase();
  if (!id) return undefined;
  return getTextModelProvider(id) ? id : GPT_TEXT_MODEL_UPGRADES.get(id);
}

export function resolveOpenAiTextModel(model?: string | null, fallback: string = COURSE_TEXT_MODELS.model) {
  return findCurrentTextModel(model) ?? findCurrentTextModel(fallback) ?? COURSE_TEXT_MODELS.model;
}

export function resolveOpenAiTextModels(model?: string | null, fallback?: string | null, defaults: { model: string; fallbackModel: string } = COURSE_TEXT_MODELS) {
  const primary = resolveOpenAiTextModel(model, defaults.model);
  const secondary = resolveOpenAiTextModel(fallback, defaults.fallbackModel);
  return {
    model: primary,
    fallbackModel: primary !== secondary ? secondary : primary === COURSE_TEXT_MODELS.fallbackModel ? COURSE_TEXT_MODELS.model : COURSE_TEXT_MODELS.fallbackModel,
  };
}
