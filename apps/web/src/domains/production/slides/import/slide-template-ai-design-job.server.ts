import { randomUUID } from "node:crypto";
import type { BundleAgentAuthContext } from "../../bundle-agent/types";
import { parseSlideTemplateAgentSpec } from "../../bundle-agent/slide-template-package.service";
import { computeSpecHash } from "../../bundle-agent/spec.service";
import { assertHtmlSlideImportRole, prepareImportedSlidePackage } from "./imported-slide-catalog.service";
import { detachedImportedDesign } from "./imported-slide-bundle-assets.server";
import { HtmlSlideImportError } from "./imported-slide-design.contract";
import { normalizeImportedSlideDesign } from "./imported-slide-design.service";
import {
  SLIDE_TEMPLATE_AI_DESIGN_LIMITS, slideTemplateAiDesignJobSchema,
  type SlideTemplateAiDesignJob, type SlideTemplateAiDesignMode,
} from "./slide-template-ai-design.contract";
import {
  generateSlideTemplateDesign, SlideTemplateDesignError, type SlideTemplateDesignProvider,
} from "./slide-template-ai-design.service";

export const SLIDE_TEMPLATE_DESIGN_FUNCTION = "slide-template-design-background";
const HOURLY_DESIGN_LIMIT = 12;

/** Carga firmada del trabajo: la autoridad se verificó en la solicitud autenticada. */
export interface SlideTemplateAiDesignRequest {
  conversationId: string;
  organizationId: string;
  userId: string;
  platformRole: string;
  jobId: string;
}

export class SlideTemplateAiDesignConflict extends HtmlSlideImportError {}

interface JobMessage { content_redacted: string; created_at: string; metadata: Record<string, unknown> | null }

function jobOf(message: JobMessage) {
  const parsed = slideTemplateAiDesignJobSchema.safeParse(message.metadata?.aiDesignJob);
  return parsed.success ? parsed.data : null;
}

/** Último estado de cada trabajo; uno PENDING antiguo se proyecta como fallido. */
export function latestSlideTemplateAiDesignJob(messages: JobMessage[], now = Date.now()): (SlideTemplateAiDesignJob & { message: string }) | null {
  const latest = [...messages].reverse().map(message => ({ job: jobOf(message), message })).find(entry => entry.job);
  if (!latest?.job) return null;
  const stale = latest.job.status === "PENDING" && now - Date.parse(latest.job.requestedAt) >= SLIDE_TEMPLATE_AI_DESIGN_LIMITS.staleMs;
  return stale
    ? { ...latest.job, status: "FAILED", message: "El diseño con IA no respondió. Vuelve a intentarlo." }
    : { ...latest.job, message: latest.message.content_redacted };
}

async function readConversation(context: BundleAgentAuthContext, conversationId: string) {
  const { data, error } = await context.admin.from("soflia_bundle_conversations").select("id, title, artifact_kind")
    .eq("id", conversationId).eq("organization_id", context.organizationId).maybeSingle();
  if (error) throw error;
  if (!data || data.artifact_kind !== "slide_template") throw new HtmlSlideImportError("La plantilla no existe en esta organización.");
  return data as { id: string; title: string };
}

async function readState(context: BundleAgentAuthContext, conversationId: string) {
  const [{ data: messages, error: messagesError }, { data: latest, error: latestError }] = await Promise.all([
    context.admin.from("soflia_bundle_messages").select("role, content_redacted, created_at, metadata")
      .eq("conversation_id", conversationId).eq("organization_id", context.organizationId).order("created_at", { ascending: true }),
    context.admin.from("soflia_bundle_specs").select("id, version_number, spec_json")
      .eq("conversation_id", conversationId).eq("organization_id", context.organizationId)
      .order("version_number", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (messagesError) throw messagesError;
  if (latestError) throw latestError;
  const rows = (messages || []) as Array<JobMessage & { role: string }>;
  const spec = latest?.spec_json ? parseSlideTemplateAgentSpec(latest.spec_json) : null;
  return { rows, latest: latest as { id: string; version_number: number } | null, spec,
    job: latestSlideTemplateAiDesignJob(rows.filter(row => row.role === "TOOL")),
    instruction: rows.filter(row => row.role === "USER").at(-1)?.content_redacted ?? "" };
}

function assertModeAllowed(spec: ReturnType<typeof parseSlideTemplateAgentSpec> | null, mode: SlideTemplateAiDesignMode) {
  if (spec?.designBase || spec?.importedDesign && !spec.generatedDesign) {
    throw new HtmlSlideImportError("Esta plantilla parte de una base importada. Edítala desde su estudio o crea una plantilla nueva para diseñarla con IA.");
  }
  if (!spec?.importedDesign && spec) throw new HtmlSlideImportError("Esta plantilla usa el diseño predeterminado. Crea una plantilla nueva para diseñarla con IA.");
  if (mode === "rewrite" && !spec?.generatedDesign) throw new HtmlSlideImportError("Diseña primero la plantilla con IA antes de rediseñarla.");
}

async function insertJobMessage(context: BundleAgentAuthContext, conversationId: string, job: SlideTemplateAiDesignJob, content: string, extra: Record<string, unknown> = {}) {
  const { error } = await context.admin.from("soflia_bundle_messages").insert({
    conversation_id: conversationId, organization_id: context.organizationId, role: "TOOL",
    content_redacted: content, metadata: { aiDesignJob: job, ...extra }, created_by: context.userId,
  });
  if (error) throw error;
}

/**
 * Registra un trabajo de diseño con IA y lo despacha. La instrucción es el
 * último mensaje del usuario en la conversación. No admite trabajos simultáneos.
 */
export async function requestSlideTemplateAiDesign(context: BundleAgentAuthContext, conversationId: string, mode: SlideTemplateAiDesignMode,
  dispatch: (request: SlideTemplateAiDesignRequest) => Promise<void>) {
  assertHtmlSlideImportRole(context.platformRole);
  await readConversation(context, conversationId);
  const state = await readState(context, conversationId);
  assertModeAllowed(state.spec, mode);
  if (!state.instruction.trim()) throw new HtmlSlideImportError("Describe la estética de la plantilla para diseñarla con IA.");
  if (state.job?.status === "PENDING") throw new SlideTemplateAiDesignConflict("Ya hay un diseño con IA en curso para esta plantilla.");
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await context.admin.from("soflia_bundle_messages").select("id", { count: "exact", head: true })
    .eq("organization_id", context.organizationId).eq("created_by", context.userId).eq("role", "TOOL")
    .eq("metadata->aiDesignJob->>status", "PENDING").gte("created_at", since);
  if (error) throw error;
  if ((count || 0) >= HOURLY_DESIGN_LIMIT) throw new HtmlSlideImportError("Se alcanzó el límite horario de diseños con IA por usuario. Intenta más tarde.");
  const job: SlideTemplateAiDesignJob = { id: randomUUID(), status: "PENDING", mode, requestedAt: new Date().toISOString() };
  await insertJobMessage(context, conversationId, job, mode === "create" ? "Diseñando la plantilla con IA…" : "Rediseñando la plantilla con IA…");
  try {
    await dispatch({ conversationId, organizationId: context.organizationId, userId: context.userId, platformRole: context.platformRole ?? "", jobId: job.id });
  } catch {
    await insertJobMessage(context, conversationId, { ...job, status: "FAILED" }, "No se pudo iniciar el diseño con IA. Vuelve a intentarlo.");
    throw new HtmlSlideImportError("No se pudo iniciar el diseño con IA. Vuelve a intentarlo.");
  }
  return job;
}

/**
 * Ejecutado en segundo plano. Genera el HTML, lo valida con el pipeline de
 * importación y guarda una versión nueva. Solo actúa si el trabajo sigue vigente.
 */
export async function completeSlideTemplateAiDesign(context: BundleAgentAuthContext, request: SlideTemplateAiDesignRequest,
  resolveProvider: () => Promise<{ provider: SlideTemplateDesignProvider; systemPrompt: string | null } | null>) {
  assertHtmlSlideImportRole(context.platformRole);
  const conversation = await readConversation(context, request.conversationId);
  const state = await readState(context, request.conversationId);
  if (!state.job || state.job.id !== request.jobId || state.job.status !== "PENDING") return { status: "SKIPPED" as const };
  // Solo los campos del contrato: el mensaje proyectado no forma parte del registro.
  const job: SlideTemplateAiDesignJob = { id: state.job.id, status: state.job.status, mode: state.job.mode, requestedAt: state.job.requestedAt };
  const fail = async (message: string, issues: string[] = []) => {
    await insertJobMessage(context, request.conversationId, { ...job, status: "FAILED" }, message, issues.length ? { issues: issues.slice(0, 10).map(issue => issue.slice(0, 300)) } : {});
    return { status: "FAILED" as const };
  };
  try {
    assertModeAllowed(state.spec, job.mode);
    const configured = await resolveProvider();
    if (!configured) return await fail("El diseño con IA requiere OpenAI configurado en el sistema.");
    const currentDesign = job.mode === "rewrite" && state.spec?.importedDesign ? normalizeImportedSlideDesign(state.spec.importedDesign) : null;
    const result = await generateSlideTemplateDesign({ instruction: state.instruction, mode: job.mode, currentDesign, title: conversation.title,
      provider: configured.provider, systemPrompt: configured.systemPrompt });
    const prepared = prepareImportedSlidePackage(conversation.title, result.design);
    const detached = detachedImportedDesign(result.design);
    const spec = parseSlideTemplateAgentSpec({ ...prepared, importedDesign: detached, changeSummary: result.summary,
      description: "Plantilla HTML diseñada con IA a partir de una instrucción estética.",
      generatedDesign: { model: result.model, promptDigest: result.promptDigest, revision: (state.spec?.generatedDesign?.revision ?? 0) + 1, summary: result.summary },
      examples: prepared.examples.map(example => ({ ...example, importedDesign: detached })) });
    const specHash = computeSpecHash(spec);
    const { data: saved, error } = await context.admin.from("soflia_bundle_specs").insert({
      conversation_id: request.conversationId, organization_id: context.organizationId,
      version_number: (state.latest?.version_number ?? 0) + 1, spec_json: spec, spec_hash: specHash, created_by: context.userId,
    }).select("id").single();
    if (error) throw error;
    await insertJobMessage(context, request.conversationId, { ...job, status: "DONE" },
      `${job.mode === "create" ? "Plantilla diseñada" : "Plantilla rediseñada"} con IA: ${result.summary}`,
      { specId: saved.id, specHash, model: result.model, attempts: result.attempts, source: "openai" });
    await context.admin.from("soflia_bundle_conversations").update({ status: "READY_FOR_GENERATION", updated_at: new Date().toISOString() })
      .eq("id", request.conversationId).eq("organization_id", context.organizationId);
    return { status: "DONE" as const, specId: saved.id as string };
  } catch (error) {
    if (error instanceof SlideTemplateDesignError) return await fail(error.message, error.issues);
    if (error instanceof HtmlSlideImportError) return await fail(error.message);
    return await fail("No se pudo completar el diseño con IA. La versión anterior se conserva; vuelve a intentarlo.");
  }
}

/** Despacha el trabajo firmado; en desarrollo lo ejecuta en el proceso local. */
export function dispatchSlideTemplateAiDesign(context: BundleAgentAuthContext) {
  return async (request: SlideTemplateAiDesignRequest) => {
    const [{ dispatchBackgroundFunctionJson }, { signBackgroundPayload }] = await Promise.all([
      import("../../../../lib/server/background-function-client"),
      import("../../../../lib/server/background-payload-signature"),
    ]);
    await dispatchBackgroundFunctionJson(SLIDE_TEMPLATE_DESIGN_FUNCTION, signBackgroundPayload({ ...request }), {
      fallbackError: "No se pudo iniciar el diseño con IA.",
      localHandlerLoader: async () => ({ handler: async () => {
        const { defaultSlideTemplateDesignProvider } = await import("./slide-template-ai-design.server");
        await completeSlideTemplateAiDesign(context, request, () => defaultSlideTemplateDesignProvider(context.admin, request.organizationId));
        return { statusCode: 200, body: "{}" };
      } }),
    });
  };
}
