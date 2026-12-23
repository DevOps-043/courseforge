import type OpenAI from "openai";

/** Genera una imagen 16:9 con el modelo configurado y su respaldo. */
export async function generateImageWithConfiguredModels(params: {
  client: OpenAI;
  fallbackModel: string | null;
  model: string;
  prompt: string;
}) {
  try {
    const response = await params.client.images.generate({
      model: params.model,
      prompt: params.prompt,
      size: "1536x1024",
    });
    return { model: params.model, response };
  } catch (primaryError) {
    const fallbackModel = params.fallbackModel?.trim();
    if (!fallbackModel || fallbackModel === params.model) {
      throw primaryError;
    }

    const response = await params.client.images.generate({
      model: fallbackModel,
      prompt: params.prompt,
      size: "1536x1024",
    });
    return { model: fallbackModel, response };
  }
}
