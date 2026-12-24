import type { SupabaseClient } from "@supabase/supabase-js";
import { SLIDE_TEMPLATE_AI_DESIGN_LIMITS } from "./slide-template-ai-design.contract";
import type { SlideTemplateDesignProvider } from "./slide-template-ai-design.service";

/**
 * Proveedor OpenAI con el modelo y el prompt de SLIDE_TEMPLATE_DESIGN_AGENT de la
 * organización (o los globales). Devuelve null si no hay clave configurada.
 */
export async function defaultSlideTemplateDesignProvider(admin: SupabaseClient, organizationId: string): Promise<{
  provider: SlideTemplateDesignProvider; systemPrompt: string | null;
} | null> {
  const { getOptionalOpenAIApiKey } = await import("../../../../lib/server/env");
  const apiKey = getOptionalOpenAIApiKey();
  if (!apiKey) return null;
  const [{ default: OpenAI }, resolver, { resolveOpenAiTextModels, withTextModelFallback }] = await Promise.all([
    import("openai"),
    import("../agents/slide-agent-prompt-resolver.service"),
    import("../../../../shared/ai/text-model-provider"),
  ]);
  const [prompts, models] = await Promise.all([
    resolver.resolveSlideAgentPromptConfig(admin, organizationId),
    resolver.resolveSlideAgentModelConfig(admin, organizationId),
  ]);
  const configured = models.templateDesign;
  const { model, fallbackModel } = resolveOpenAiTextModels(configured?.modelName, configured?.fallbackModel);
  const client = new OpenAI({ apiKey, timeout: SLIDE_TEMPLATE_AI_DESIGN_LIMITS.timeoutMs, maxRetries: 0 });
  const provider: SlideTemplateDesignProvider = ({ system, user, signal }) => withTextModelFallback(model, fallbackModel, async selectedModel => {
    signal?.throwIfAborted();
    const result = await client.responses.create({
      model: selectedModel, store: false, instructions: system, input: user,
      max_output_tokens: SLIDE_TEMPLATE_AI_DESIGN_LIMITS.outputTokens,
      text: { format: { type: "json_object" } },
    }, { signal });
    return { text: result.output_text ?? "", model: selectedModel };
  });
  return { provider, systemPrompt: prompts.templateDesign?.content ?? null };
}
