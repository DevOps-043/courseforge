import { createHash } from "node:crypto";
import OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOptionalOpenAIApiKey } from "../../../../lib/server/env";
import type { CourseVisualAsset, CourseVisualAssetPurpose } from "../specs/course-deck.schema";
import type { VisualPlannableDeck } from "./slide-visual-asset-planning.service";
import { generateImageWithConfiguredModels } from "./slide-image-model.service";

const STORAGE_BUCKET = "production-assets";
const PURPOSES: CourseVisualAssetPurpose[] = ["background", "supporting"];

export type SessionVisualImageProvider = (prompt: string) => Promise<{ image: Buffer; model: string }>;

export interface SessionVisualGenerationResult<T> {
  deckSpec: T;
  failedCount: number;
  generatedCount: number;
  reusedCount: number;
  skippedReason?: "missing_openai_key" | "no_planned_assets";
}

/** Ruta determinista: el mismo prompt en la misma sesión reutiliza la imagen guardada. */
export function sessionVisualStoragePath(organizationId: string, sessionId: string, asset: Pick<CourseVisualAsset, "id" | "purpose">) {
  return `slides/sessions/${organizationId}/${sessionId}/visuals/${asset.purpose}/${asset.id}.png`;
}

async function defaultProvider(organizationId: string): Promise<SessionVisualImageProvider | null> {
  const apiKey = getOptionalOpenAIApiKey();
  if (!apiKey) return null;
  // Carga diferida: la configuración de modelos solo se necesita al generar.
  const { getPipelineModelSettings } = await import("../../../../lib/server/model-settings");
  const settings = await getPipelineModelSettings("SLIDES_IMAGE_GENERATION", organizationId);
  const client = new OpenAI({ apiKey });
  return async prompt => {
    const generated = await generateImageWithConfiguredModels({
      client, fallbackModel: settings.fallback_model, model: settings.model_name, prompt,
    });
    const encoded = generated.response.data?.[0]?.b64_json;
    if (!encoded) throw new Error("El modelo de imágenes no devolvió datos.");
    return { image: Buffer.from(encoded, "base64"), model: generated.model };
  };
}

async function storedImageExists(admin: SupabaseClient, path: string) {
  const separator = path.lastIndexOf("/");
  const { data, error } = await admin.storage.from(STORAGE_BUCKET)
    .list(path.slice(0, separator), { limit: 1, search: path.slice(separator + 1) });
  return !error && Boolean(data?.some(item => item.name === path.slice(separator + 1)));
}

/**
 * Genera en paralelo las imágenes planificadas de un deck de sesión. Las sesiones
 * no tienen componente de materiales, así que no se crean production_jobs ni
 * filas SLIDE_IMAGE_SET: las referencias viven en el snapshot del deck guardado.
 */
export async function generateSessionSlideVisualAssets<T extends VisualPlannableDeck>(params: {
  admin: SupabaseClient;
  deckSpec: T;
  organizationId: string;
  provider?: SessionVisualImageProvider | null;
  sessionId: string;
}): Promise<SessionVisualGenerationResult<T>> {
  const planned = params.deckSpec.slides.flatMap(slide => PURPOSES.flatMap(purpose => {
    const asset = slide.visualAssets?.[purpose];
    return asset?.status === "PLANNED" ? [{ slideId: slide.id, purpose, asset }] : [];
  }));
  if (!planned.length) return { deckSpec: params.deckSpec, failedCount: 0, generatedCount: 0, reusedCount: 0, skippedReason: "no_planned_assets" };
  const provider = params.provider === undefined ? await defaultProvider(params.organizationId) : params.provider;
  if (!provider) return { deckSpec: params.deckSpec, failedCount: 0, generatedCount: 0, reusedCount: 0, skippedReason: "missing_openai_key" };

  const bucket = params.admin.storage.from(STORAGE_BUCKET);
  const outcomes = await Promise.all(planned.map(async ({ slideId, purpose, asset }) => {
    const path = sessionVisualStoragePath(params.organizationId, params.sessionId, asset);
    const ready = (checksum?: string): CourseVisualAsset => ({ ...asset, checksum, status: "READY",
      storagePath: `${STORAGE_BUCKET}/${path}`, url: bucket.getPublicUrl(path).data.publicUrl });
    try {
      if (await storedImageExists(params.admin, path)) return { slideId, purpose, asset: ready(), kind: "reused" as const };
      const { image } = await provider(asset.prompt);
      const { error } = await bucket.upload(path, image, { contentType: "image/png", upsert: false });
      // Otra producción concurrente pudo guardar el mismo prompt primero.
      if (error && !await storedImageExists(params.admin, path)) throw new Error(`No se pudo guardar la imagen: ${error.message}`);
      return { slideId, purpose, asset: ready(createHash("sha256").update(image).digest("hex")), kind: "generated" as const };
    } catch (error) {
      const failureReason = (error instanceof Error ? error.message : "No se pudo generar la imagen.").slice(0, 500);
      return { slideId, purpose, asset: { ...asset, failureReason, status: "FAILED" as const }, kind: "failed" as const };
    }
  }));

  const bySlide = new Map<string, typeof outcomes>();
  for (const outcome of outcomes) bySlide.set(outcome.slideId, [...(bySlide.get(outcome.slideId) || []), outcome]);
  const deckSpec = { ...params.deckSpec, slides: params.deckSpec.slides.map(slide => {
    const updates = bySlide.get(slide.id);
    if (!updates) return slide;
    const visualAssets = { background: null, supporting: null, ...slide.visualAssets };
    for (const update of updates) visualAssets[update.purpose] = update.asset;
    return { ...slide, visualAssets };
  }) };
  return {
    deckSpec,
    failedCount: outcomes.filter(outcome => outcome.kind === "failed").length,
    generatedCount: outcomes.filter(outcome => outcome.kind === "generated").length,
    reusedCount: outcomes.filter(outcome => outcome.kind === "reused").length,
  };
}
