import { withinSlideTemplateDesignDeadline, SlideTemplateDesignDeadlineError } from "./slide-template-ai-design-deadline.service";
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

/** Carga firmada del trabajo: la autoridad se verificó en la solicitud autenticada. */
export interface SlideTemplateAiDesignRequest {
  conversationId: string;
  organizationId: string;
  userId: string;
  platformRole: string;
  jobId: string;
}

export class SlideTemplateAiDesignConflict extends HtmlSlideImportError {}

interface JobMessage { id?: string; content_redacted: string; created_at: string; metadata: Record<string, unknown> | null }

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
    context.admin.from("soflia_bundle_messages").select("id, role, content_redacted, created_at, metadata")
      .eq("conversation_id", conversationId).eq("organization_id", context.organizationId).order("created_at", { ascending: true }),
    context.admin.from("soflia_bundle_specs").select("id, version_number, spec_json")
      .eq("conversation_id", conversationId).eq("organization_id", context.organizationId)
      .order("version_number", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (messagesError) throw messagesError;
  if (latestError) throw latestError;
  const rows = (messages || []) as Array<JobMessage & { role: string }>;
  const spec = latest?.spec_json ? parseSlideTemplateAgentSpec(latest.spec_json) : null;
  const jobMessage = [...rows].reverse().find(row => row.role === "TOOL" && jobOf(row));
  const instructionId = jobMessage?.metadata?.instructionMessageId;
  const instruction = instructionId ? rows.find(row => row.id === instructionId) : rows.filter(row => row.role === "USER").at(-1);
  return { latest: latest as { id: string; version_number: number } | null, spec,
    job: latestSlideTemplateAiDesignJob(rows.filter(row => row.role === "TOOL")),
    rawJob: jobMessage ? jobOf(jobMessage) : null, instruction: instruction?.content_redacted ?? "" };
}

function assertModeAllowed(spec: ReturnType<typeof parseSlideTemplateAgentSpec> | null, mode: SlideTemplateAiDesignMode) {
  if (spec?.designBase || spec?.importedDesign && !spec.generatedDesign) {
    throw new HtmlSlideImportError("Esta plantilla parte de una base importada. Edítala desde su estudio o crea una plantilla nueva para diseñarla con IA.");
  }
  if (!spec?.importedDesign && spec) throw new HtmlSlideImportError("Esta plantilla usa el diseño predeterminado. Crea una plantilla nueva para diseñarla con IA.");
  if (mode === "rewrite" && !spec?.generatedDesign) throw new HtmlSlideImportError("Diseña primero la plantilla con IA antes de rediseñarla.");
}

/** La BD serializa la reserva y el cierre; nunca hay fallback en memoria. */
async function finishJob(context: BundleAgentAuthContext, conversationId: string, jobId: string,
  status: "DONE" | "FAILED", content: string, metadata: Record<string, unknown>, spec?: unknown, specHash?: string) {
  const { data, error } = await context.admin.rpc("finish_slide_template_ai_design", {
    p_conversation: conversationId, p_organization: context.organizationId, p_user: context.userId, p_job: jobId,
    p_status: status, p_content: content, p_metadata: metadata, p_spec: spec ?? null, p_spec_hash: specHash ?? null,
  });
  if (error) throw new HtmlSlideImportError("No se pudo confirmar el estado del diseño. Consulta su estado antes de reintentar.");
  if (!data || !["DONE", "FAILED", "SKIPPED"].includes(data.status) || data.status === "DONE" && typeof data.specId !== "string")
    throw new HtmlSlideImportError("La confirmación del diseño no es válida.");
  return data as { status: "DONE" | "FAILED" | "SKIPPED"; specId?: string };
}

/** Registra atómicamente un trabajo y congela el mensaje y spec de partida. */
export async function requestSlideTemplateAiDesign(context: BundleAgentAuthContext, conversationId: string, mode: SlideTemplateAiDesignMode,
  dispatch: (request: SlideTemplateAiDesignRequest) => Promise<void>) {
  assertHtmlSlideImportRole(context.platformRole);
  await readConversation(context, conversationId);
  const state = await readState(context, conversationId);
  assertModeAllowed(state.spec, mode);
  const { data, error } = await context.admin.rpc("reserve_slide_template_ai_design", {
    p_conversation: conversationId, p_organization: context.organizationId, p_user: context.userId, p_mode: mode, p_job: randomUUID(),
  });
  if (error) throw new HtmlSlideImportError("No se pudo reservar el diseño con IA. Revisa la migración y reintenta.");
  if (data?.status === "CONFLICT") throw new SlideTemplateAiDesignConflict("Ya hay un diseño con IA en curso para esta plantilla.");
  if (data?.status === "LIMIT") throw new HtmlSlideImportError("Se alcanzó el límite horario de diseños con IA por usuario. Intenta más tarde.");
  if (data?.status === "NO_INSTRUCTION") throw new HtmlSlideImportError("Describe la estética de la plantilla para diseñarla con IA.");
  if (data?.status === "INVALID_MODE") throw new HtmlSlideImportError("La versión de partida cambió. Actualiza la plantilla antes de diseñarla.");
  const parsed = slideTemplateAiDesignJobSchema.safeParse(data);
  if (!parsed.success) throw new HtmlSlideImportError("No se pudo confirmar la reserva del diseño.");
  const job = parsed.data;
  try {
    await dispatch({ conversationId, organizationId: context.organizationId, userId: context.userId, platformRole: context.platformRole ?? "", jobId: job.id });
  } catch {
    const message = "No se pudo iniciar el diseño con IA. Vuelve a intentarlo.";
    await finishJob(context, conversationId, job.id, "FAILED", message, { issues: [message] });
    throw new HtmlSlideImportError(message);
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
  if (!state.job || state.job.id !== request.jobId) return { status: "SKIPPED" as const };
  if (state.rawJob?.status === "PENDING" && state.job.status === "FAILED") {
    const message = "El diseño con IA superó el plazo de 15 minutos. Vuelve a intentarlo.";
    return finishJob(context, request.conversationId, request.jobId, "FAILED", message, { issues: [message] });
  }
  if (state.job.status !== "PENDING") return { status: "SKIPPED" as const };
  // Solo los campos del contrato: el mensaje proyectado no forma parte del registro.
  const job: SlideTemplateAiDesignJob = { id: state.job.id, status: state.job.status, mode: state.job.mode, requestedAt: state.job.requestedAt };
  const fail = (message: string, issues: string[] = []) => finishJob(context, request.conversationId, job.id, "FAILED", message,
    { issues: (issues.length ? issues : [message]).slice(0, 10).map(issue => issue.slice(0, 300)) });
  try {
    assertModeAllowed(state.spec, job.mode);
    const currentDesign = job.mode === "rewrite" && state.spec?.importedDesign ? normalizeImportedSlideDesign(state.spec.importedDesign) : null;
    const remaining = Math.min(SLIDE_TEMPLATE_AI_DESIGN_LIMITS.workerTimeoutMs,
      Date.parse(job.requestedAt) + SLIDE_TEMPLATE_AI_DESIGN_LIMITS.staleMs - Date.now() - 30_000);
    const result = await withinSlideTemplateDesignDeadline(async signal => {
      const configured = await resolveProvider();
      signal.throwIfAborted();
      if (!configured) throw new HtmlSlideImportError("El diseño con IA requiere OpenAI configurado en el sistema.");
      return generateSlideTemplateDesign({ instruction: state.instruction, mode: job.mode, currentDesign, title: conversation.title,
        provider: configured.provider, systemPrompt: configured.systemPrompt, signal });
    }, remaining);
    const prepared = prepareImportedSlidePackage(conversation.title, result.design);
    const detached = detachedImportedDesign(result.design);
    const spec = parseSlideTemplateAgentSpec({ ...prepared, importedDesign: detached, changeSummary: result.summary,
      description: "Plantilla HTML diseñada con IA a partir de una instrucción estética.",
      generatedDesign: { model: result.model, promptDigest: result.promptDigest, revision: (state.spec?.generatedDesign?.revision ?? 0) + 1, summary: result.summary },
      examples: prepared.examples.map(example => ({ ...example, importedDesign: detached })) });
    const specHash = computeSpecHash(spec);
    return await finishJob(context, request.conversationId, job.id, "DONE",
      `${job.mode === "create" ? "Plantilla diseñada" : "Plantilla rediseñada"} con IA: ${result.summary}`,
      { model: result.model, attempts: result.attempts, source: "openai" }, spec, specHash);
  } catch (error) {
    if (error instanceof SlideTemplateDesignDeadlineError) return await fail(error.message, ["design_deadline_exceeded"]);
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
      onFailure: async () => { await failSlideTemplateAiDesign(context, request); },
      localHandlerLoader: async () => ({ handler: async () => {
        const { defaultSlideTemplateDesignProvider } = await import("./slide-template-ai-design.server");
        await completeSlideTemplateAiDesign(context, request, () => defaultSlideTemplateDesignProvider(context.admin, request.organizationId));
        return { statusCode: 200, body: "{}" };
      } }),
    });
  };
}

/** Conciliación al consultar: no genera ni usa la identidad enviada por el cliente. */
export async function reconcileExpiredSlideTemplateDesign(context: BundleAgentAuthContext, conversationId: string,
  messages: Array<{ role: string; created_by?: string | null; content_redacted: string; created_at: string; metadata: Record<string, unknown> | null }>,
  now = Date.now()): Promise<boolean> {
  // Conservar lecturas de otros roles; solo el rol autorizado puede conciliar.
  try { assertHtmlSlideImportRole(context.platformRole); } catch { return false; }
  const row = [...messages].reverse().find(message => message.role === "TOOL" && jobOf(message));
  const job = row && jobOf(row);
  if (!row?.created_by || !job || job.status !== "PENDING" || now - Date.parse(job.requestedAt) < SLIDE_TEMPLATE_AI_DESIGN_LIMITS.staleMs) return false;
  const result = await finishJob({ ...context, userId: row.created_by }, conversationId, job.id, "FAILED",
    "El diseño con IA no respondió. Vuelve a intentarlo.", { issues: ["El trabajo superó el plazo de 15 minutos."] });
  return result.status === "FAILED";
}

/** Recuperación del wrapper tras un fallo previo al proveedor; el RPC conserva el CAS. */
export async function failSlideTemplateAiDesign(context: BundleAgentAuthContext, request: SlideTemplateAiDesignRequest) {
  assertHtmlSlideImportRole(context.platformRole);
  await readConversation(context, request.conversationId);
  return finishJob(context, request.conversationId, request.jobId, "FAILED",
    "No se pudo ejecutar el trabajo de diseño. La versión anterior se conserva.", { issues: ["design_worker_failed"] });
}
