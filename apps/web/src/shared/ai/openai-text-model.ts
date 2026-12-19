import { createOpenAI } from "@ai-sdk/openai";
import { resolveOpenAiTextModel } from "./text-model-provider";

/**
 * Modelo de texto OpenAI para servicios de dominio y jobs. Vive en src/ para que los dominios
 * no dependan de la capa de Netlify Functions; bootstrap lo reexporta para sus consumidores.
 */
export function resolveAiModel(modelName: string) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Missing environment variable: OPENAI_API_KEY");
  return createOpenAI({ apiKey }).responses(resolveOpenAiTextModel(modelName));
}
