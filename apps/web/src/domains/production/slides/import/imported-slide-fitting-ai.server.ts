import { importedFitIsGrounded, type ImportedFitReviewer } from "./imported-slide-fit-grounding.service";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CourseSlideSpec, RenderableCourseDeck } from "../specs/course-deck.schema";
import type { ImportedSlideDesign, ImportedSlideLayout } from "./imported-slide-design.contract";
import {
  importedBodyBlocks, importedDeckMisfits, importedLayoutCandidates, importedSlideBodyItems,
} from "./imported-slide-layout-selection.service";

const FIT_TIMEOUT_MS = 60_000;
const FIT_RESPONSE_MAX_BYTES = 512 * 1024;
const FIT_ATTEMPTS = 2;
const FIT_TOTAL_BUDGET_MS = 7 * 60_000;

/** Devuelve el JSON propuesto por el modelo; las pruebas inyectan un proveedor simulado. */
export type ImportedFitProvider = ((prompt: string) => Promise<unknown>) & { review?: ImportedFitReviewer };

const responseSchema = z.object({
  slides: z.array(z.object({
    id: z.string().min(1).max(80),
    title: z.string().trim().min(1).max(180),
    subtitle: z.string().trim().max(240).optional(),
    bullets: z.array(z.string().trim().min(1).max(900)).max(8),
  }).passthrough()).max(40),
}).passthrough();

function targetLayout(design: ImportedSlideDesign, slide: CourseSlideSpec): ImportedSlideLayout | null {
  const candidates = importedLayoutCandidates(design, slide);
  if (!candidates.length) return null;
  return [...candidates].sort((left, right) =>
    Math.abs(left.fit.bodyFields - left.fit.bodyCount) - Math.abs(right.fit.bodyFields - right.fit.bodyCount) || left.rank - right.rank)[0].layout;
}

function capacity(layout: ImportedSlideLayout) {
  return {
    diseño: layout.label,
    uso: layout.purpose,
    titulo: layout.fields.find(field => field.role === "title")?.maxCharacters,
    subtitulo: layout.fields.find(field => field.role === "subtitle")?.maxCharacters ?? null,
    bullets: layout.fields.filter(field => field.role === "body").map(field => field.maxCharacters),
  };
}

function buildPrompt(slides: Array<{ slide: CourseSlideSpec; layout: ImportedSlideLayout }>, feedback: string[]) {
  return `Eres editor de diapositivas educativas en español. Reescribe cada diapositiva para que quepa exactamente en el diseño indicado.

REGLAS:
- Devuelve exactamente tantos bullets como posiciones tenga "bullets" en su capacidad, en ese orden, y cada uno sin superar su máximo de caracteres.
- El título no supera "titulo". Si "subtitulo" es null, no devuelvas subtitle; si tiene valor, devuelve un subtitle que no lo supere.
- Conserva las ideas, datos y términos del texto original. Puedes condensar, dividir o agrupar ideas, pero no inventes contenido ni cambies el sentido.
- No uses rótulos internos, notas de producción ni marcadores.
- Responde solo JSON: {"slides":[{"id":"...","title":"...","subtitle":"...","bullets":["..."]}]} con los mismos ids.
${feedback.length ? `\nCORRECCIONES DEL INTENTO ANTERIOR:\n${feedback.join("\n")}\n` : ""}
DIAPOSITIVAS:
${JSON.stringify(slides.map(({ slide, layout }) => ({
    id: slide.id, tipo: slide.type, title: slide.title, subtitle: slide.subtitle,
    bullets: importedSlideBodyItems(slide), capacidad: capacity(layout),
  })))}`;
}

function applyProposal(slide: CourseSlideSpec, layout: ImportedSlideLayout, proposal: z.infer<typeof responseSchema>["slides"][number]) {
  const subtitleField = layout.fields.some(field => field.role === "subtitle");
  const bodyBlocks = importedBodyBlocks(proposal.bullets);
  if (!bodyBlocks || !proposal.bullets.length && !subtitleField) return null;
  return { ...slide, title: proposal.title, subtitle: subtitleField ? proposal.subtitle || undefined : undefined, bodyBlocks };
}

/**
 * Reescribe con IA solo las diapositivas que no caben en ningún diseño compatible,
 * apuntando al diseño de capacidad más cercana. Las que siguen sin caber se
 * informan; nunca se truncan en silencio.
 */
export async function fitImportedDeckWithModel<T extends Pick<RenderableCourseDeck, "slides">>(params: {
  deck: T; design: ImportedSlideDesign; provider: ImportedFitProvider; deadlineAt?: number;
}) {
  const deadline = Math.min(params.deadlineAt ?? Infinity, Date.now() + FIT_TOTAL_BUDGET_MS);
  const rejections = new Map<string, string>();
  let deck = params.deck;
  let feedback: string[] = [];
  let rewritten = 0;
  for (let attempt = 0; attempt < FIT_ATTEMPTS; attempt++) {
    const pending = importedDeckMisfits(deck, params.design)
      .filter(({ slide }) => !slide.chart)
      .flatMap(({ slide }) => { const layout = targetLayout(params.design, slide); return layout ? [{ slide, layout }] : []; });
    if (!pending.length) break;
    if (Date.now() + FIT_TIMEOUT_MS > deadline) {
      for (const { slide } of pending) rejections.set(slide.id, "Se agotó el plazo de ajuste y respaldo. Se conserva el contenido original; reintenta.");
      break;
    }
    let parsed: z.infer<typeof responseSchema>;
    try { parsed = responseSchema.parse(await params.provider(buildPrompt(pending, feedback))); }
    catch { feedback = ["La respuesta anterior no era JSON válido con el contrato pedido."]; continue; }
    const proposals = new Map(parsed.slides.map(slide => [slide.id, slide]));
    feedback = [];
    const updates = new Map<string, CourseSlideSpec>();
    for (const { slide, layout } of pending) {
      const proposal = proposals.get(slide.id);
      const updated = proposal && applyProposal(slide, layout, proposal);
      if (updated && importedLayoutCandidates(params.design, updated).some(candidate => candidate.fit.fits)) {
        const original = params.deck.slides.find(item => item.id === slide.id)!;
        if (Date.now() + FIT_TIMEOUT_MS > deadline) {
          rejections.set(slide.id, "Se agotó el plazo para verificar el respaldo. Se conserva el contenido original.");
          continue;
        }
        if (await importedFitIsGrounded(original, updated, params.provider.review)) { updates.set(slide.id, updated); rewritten++; rejections.delete(slide.id); }
        else {
          const reason = `${slide.id}: la propuesta no superó la revisión de respaldo; conserva hechos, condiciones e ideas del original.`;
          rejections.set(slide.id, reason); feedback.push(reason);
        }
      }
      else feedback.push(`${slide.id}: no cabe en «${layout.label}»; respeta la cantidad de bullets y los máximos.`);
    }
    deck = { ...deck, slides: deck.slides.map(slide => updates.get(slide.id) ?? slide) };
  }
  return { deck, rewritten, remaining: importedDeckMisfits(deck, params.design).map(({ slide, message }) => ({ slideId: slide.id, message: rejections.get(slide.id) ?? message })) };
}

/** Proveedor OpenAI con el modelo de copy visible configurado para la organización. */
export async function defaultImportedFitProvider(admin: SupabaseClient, organizationId: string): Promise<ImportedFitProvider | null> {
  const { getOptionalOpenAIApiKey } = await import("../../../../lib/server/env");
  const apiKey = getOptionalOpenAIApiKey();
  if (!apiKey) return null;
  const [{ resolveSlideAgentModelConfig }, { resolveOpenAiTextModels }, http] = await Promise.all([
    import("../agents/slide-agent-prompt-resolver.service"),
    import("../../../../shared/ai/text-model-provider"),
    import("../../../../lib/server/outbound-http"),
  ]);
  const configured = (await resolveSlideAgentModelConfig(admin, organizationId)).visibleCopy;
  const { model } = resolveOpenAiTextModels(configured?.modelName, configured?.fallbackModel);
  const request: ImportedFitProvider = async prompt => {
    const response = await http.fetchWithDeadline("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: prompt, store: false, text: { format: { type: "json_object" } } }),
    }, FIT_TIMEOUT_MS);
    // No se registran cuerpos del proveedor: pueden contener material privado.
    if (!response.ok) throw new Error(`El proveedor rechazó el ajuste de texto (HTTP ${response.status}).`);
    const payload = await http.readJsonResponseWithLimit<{ output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> }>(response, FIT_RESPONSE_MAX_BYTES);
    const text = payload.output_text || payload.output?.flatMap(item => item.content || []).find(content => typeof content.text === "string")?.text || "";
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  };
  // Petición separada de la propuesta; sin auditor disponible el ajuste se rechaza.
  request.review = request;
  return request;
}
