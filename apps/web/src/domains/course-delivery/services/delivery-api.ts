import { z } from "zod";
import { requireDeliveryAccess } from "./delivery-access";
import { readDeliveryContext, readDeliveryRevision, readDeliveryWorkspace } from "./delivery-repository";
import { saveDeliveryWorkspace } from "./delivery-repository";
import { deliveryReadiness } from "./delivery-readiness";
import { editDelivery, approveDelivery, reserveDeliveryRun, previewDeliveryRestore, restoreDeliveryDraft } from "./delivery-commands";
import { resolveDeliverySettings } from "./delivery-settings";
import { dispatchBackgroundFunctionJson } from "../../../lib/server/background-function-client";
import { deliveryEnabled } from "../config/delivery-enabled";
import { deliverLivePreparation,livePreparationTargets,sendLiveAgenda } from "./delivery-live";
import { createOperationalLogger } from "../../../lib/server/operational-logger";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import { DeliveryCommandError } from "../lib/delivery-sql-error";
import { isActiveDeliveryRun } from "../lib/delivery-run-status";
import type { SupabaseClient } from "@supabase/supabase-js";

export const deliveryCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("PREVIEW_RESTORE"), revision: z.number().int().nonnegative(), sourceRevision: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("RESTORE_DRAFT"), revision: z.number().int().nonnegative(), sourceRevision: z.number().int().positive(), sourceHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({action:z.literal("SEND_AGENDA"), revision:z.number().int().positive()}).strict(),
  z.object({action:z.literal("LIVE_TARGETS"),revision:z.number().int().nonnegative()}).strict(),
  z.object({action:z.literal("DELIVER"),revision:z.number().int().nonnegative(),sourceSessionId:z.uuid(),target:z.object({organization_slug:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),session_id:z.uuid(),course_id:z.uuid()}).strict()}).strict(),
  z.object({ action: z.literal("SAVE"), revision: z.number().int().nonnegative(), kind: z.enum(["CONFIG", "AGENDA", "HYBRID_ROUTE", "PLAN", "MATERIALS"]), sessionId: z.uuid().optional(), syllabusHash: z.string().regex(/^[a-f0-9]{64}$/).optional(), value: z.unknown() }).strict(),
  z.object({ action: z.literal("GENERATE"), revision: z.number().int().nonnegative(), operation: z.enum(["AGENDA", "PLAN", "MATERIALS"]), locked: z.array(z.uuid()).max(24).optional() }).strict(),
  z.object({ action: z.literal("ITERATE_SLIDES"), revision: z.number().int().nonnegative(), sessionId: z.uuid(), instructions: z.string().trim().min(1).max(2000) }).strict(),
  z.object({ action: z.literal("RECOVER_MATERIALS"), revision: z.number().int().nonnegative(), runId: z.uuid() }).strict(),
  z.object({ action: z.literal("RETRY_UNIT"), revision: z.number().int().nonnegative(), runId: z.uuid(), unitId: z.uuid() }).strict(),
  z.object({ action: z.literal("APPROVE"), revision: z.number().int().nonnegative(), operation: z.enum(["PLAN", "MATERIALS"]) }).strict(),
  z.object({ action: z.enum(["RESUME", "CANCEL"]), revision: z.number().int().nonnegative(), runId: z.uuid() }).strict(),
  z.object({ action: z.literal("REGENERATE"), revision: z.number().int().nonnegative(), sessionId: z.uuid(), operation: z.enum(["PLAN", "MATERIALS"]) }).strict(),
]);
export async function deliverySnapshot(artifactId: string, includeSettings = true) {
  const { tenant, admin } = await requireDeliveryAccess(artifactId);
  let workspace = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
  const canReview = ["ADMIN", "ARQUITECTO", "SUPERADMIN"].includes(tenant.platformRole || "");
  const run = workspace.revision && workspace.document.config.mode !== "NEXUS" ? await readLatestDeliveryRun(admin, artifactId, tenant.organizationId) : null;
  // Si el guardado ocurrió entre consultas, devuelve su revisión antes de detener el sondeo.
  if (run && run.expected_revision > workspace.revision) {
    workspace = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
  }
  if (workspace.document.config.mode === "NEXUS") return {
    organizationSlug:tenant.organizationSlug, enabled: deliveryEnabled(), workspace,
    readiness: { planReady: true, materialsReady: true, documentsReady: true, nexus: true, sessions: false, assembly: true },
    lessons: [] as Awaited<ReturnType<typeof readDeliveryContext>>["lessons"],
    syllabusHash: null, syllabusApproved: false, nexusPlanState: null, nexusMaterialsState: null,
    sourceCount: 0, sourceOptions: [] as { id: string; title: string; lessonId: string }[], run: null, settings: [], canReview,
  };
  const context = await readDeliveryContext(admin, artifactId, tenant.organizationId);
  const settings = includeSettings ? await Promise.all(
    (["AGENDA", "PLAN", "MATERIALS"] as const).map(async operation => {
      try { const effective = await resolveDeliverySettings(admin, tenant.organizationId, operation); return { operation, model: effective.model.model_name, inherited: effective.inherited, source: effective.modelSource, version: effective.prompt.version }; }
      catch (failure) {
        const configurationError = failure instanceof z.ZodError
          ? `Revisa la configuración de esta fase: ${failure.issues.map(issue => `${issue.path.join(".") || "modelo"}: ${issue.message}`).join("; ")}`
          : failure instanceof Error ? failure.message : "No se pudo consultar la configuración de la fase.";
        return { operation, model: "Configuración requerida", inherited: false, source: "organization", version: "", configurationError };
      }
    }),
  ) : [];
  return { organizationSlug:tenant.organizationSlug, enabled: deliveryEnabled(), workspace, readiness: deliveryReadiness(workspace.document, context), lessons: context.lessons,
    syllabusHash: context.syllabusHash, syllabusApproved: context.syllabusApproved, nexusPlanState: context.nexusState || null, nexusMaterialsState: context.materials?.state || null, sourceCount: context.sources.length,
    sourceOptions: context.sources.map(source => ({ id: source.id, title: source.title || "Fuente aprobada", lessonId: source.lessonId })), run, settings,
    canReview };
}
async function readLatestDeliveryRun(admin: SupabaseClient, artifactId: string, organizationId: string) {
  const { data, error } = await admin.from("course_delivery_runs")
    .select("id,operation,status,units,last_error,lease_expires_at,retry_units,expected_revision").eq("artifact_id", artifactId).eq("organization_id", organizationId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("No se pudo leer el progreso de impartición.");
  // Proyectar la pausa sin modificar la reserva. RESUME vuelve a comprobarla en el servidor.
  if (data?.status === "RUNNING" && data.lease_expires_at && Date.parse(data.lease_expires_at) < Date.now()) {
    return { ...data, status: "PAUSED", last_error: "Venció el tiempo de ejecución. Reanuda los pendientes para continuar desde la última sesión guardada." };
  }
  return data;
}
/**
 * Vista ligera del sondeo: solo revisión y ejecución más reciente, con la misma autorización
 * que el snapshot completo. No lee el documento, el contexto del curso ni la configuración.
 */
export async function deliveryProgress(artifactId: string) {
  const { tenant, admin } = await requireDeliveryAccess(artifactId);
  const { revision, mode } = await readDeliveryRevision(admin, artifactId, tenant.organizationId);
  const run = revision && mode !== "NEXUS" ? await readLatestDeliveryRun(admin, artifactId, tenant.organizationId) : null;
  return { view: "progress" as const, artifactId, revision, run };
}
export type DeliveryProgress = Awaited<ReturnType<typeof deliveryProgress>>;
/** Marca FAILED una ejecución aún en cola cuyo despacho falló; deja evidencia si la marca no se guarda. */
async function recordDispatchFailure(admin: SupabaseClient, runId: string, failure: unknown, lastError: string) {
  const logger = createOperationalLogger("imparticion.despacho", { runId });
  logger.error("despacho_fallido", deliveryFailureSummary(failure));
  const { error } = await admin.from("course_delivery_runs").update({ status: "FAILED", last_error: lastError }).eq("id", runId).eq("status", "QUEUED");
  if (error) logger.error("marca_despacho_fallido_no_guardada", deliveryFailureSummary(error));
}
async function dispatch(runId: string, remaining?: string[]) {
  await dispatchBackgroundFunctionJson("course-delivery-background", { runId, ...(remaining ? { remaining } : {}) }, {
    fallbackError: "La ejecución quedó reservada. Reanuda si no comienza.",
    localHandlerLoader: () => import("../../../../netlify/functions/course-delivery-background"),
  });
}
export async function executeDeliveryCommand(artifactId: string, input: z.infer<typeof deliveryCommandSchema>) {
  if(input.action==="DELIVER")return deliverLivePreparation(artifactId,input.revision,input.sourceSessionId,input.target);
  if(input.action==="SEND_AGENDA")return sendLiveAgenda(artifactId,input.revision);
  if(input.action==="LIVE_TARGETS")return livePreparationTargets(artifactId);
  const { tenant, admin } = await requireDeliveryAccess(artifactId, ["APPROVE", "PREVIEW_RESTORE", "RESTORE_DRAFT", "RECOVER_MATERIALS"].includes(input.action));
  if (!deliveryEnabled()) throw new Error("La autoría sincrónica no está habilitada.");
  const workspace = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
  if (input.action === "RETRY_UNIT") {
    const { data: shouldDispatch, error } = await admin.rpc("request_delivery_material_retry", {
      p_artifact: artifactId, p_organization: tenant.organizationId, p_run: input.runId, p_unit: input.unitId,
    });
    if (error) throw new Error("No se pudo encolar el reintento. Actualiza el estado y verifica las entradas, el límite de intentos y la migración de reintentos.");
    if (shouldDispatch) await dispatch(input.runId, []);
    return { runId: input.runId, queued: true };
  }
  if (workspace.revision !== input.revision) throw new Error("Otra edición cambió el curso. Actualiza antes de continuar.");
  if (input.action === "PREVIEW_RESTORE" || input.action === "RESTORE_DRAFT") {
    if (input.action === "RESTORE_DRAFT") return { revision: await restoreDeliveryDraft(admin, workspace, input.sourceRevision, input.sourceHash) };
    const preview = await previewDeliveryRestore(admin, workspace, input.sourceRevision);
    return { sourceRevision: preview.sourceRevision, sourceHash: preview.sourceHash, academyPlanMatches: preview.academyPlanMatches,
      sessions: preview.document.agenda.map(session => ({ title: session.title, minutes: session.minutes })),
      pendingPlans: preview.document.stalePlans.length, pendingMaterials: preview.document.staleMaterials.length };
  }
  if (input.action === "SAVE") return { revision: await editDelivery(admin, workspace, input.kind, input.value, input.sessionId, input.syllabusHash) };
  if (input.action === "APPROVE") return { revision: await approveDelivery(admin, workspace, input.operation, tenant.userId, tenant.userEmail) };
  if (input.action === "RECOVER_MATERIALS") {
    const { data: closed, error } = await admin.from("course_delivery_runs")
      .update({ status: "CANCELLED", lease_token: null, lease_expires_at: null })
      .eq("artifact_id", artifactId).eq("organization_id", tenant.organizationId).eq("id", input.runId)
      .eq("operation", "MATERIALS").eq("status", "FAILED").eq("expected_revision", workspace.revision)
      .select("id").maybeSingle();
    if (error || !closed) throw new Error("La ejecución fallida cambió. Actualiza el estado de Hub.");
    const runId = await reserveDeliveryRun(admin, workspace, "MATERIALS", []);
    try { await dispatch(runId); }
    catch (failure) {
      await recordDispatchFailure(admin, runId, failure, "No se pudo iniciar la recuperación. Reanuda las pendientes.");
      throw new Error("No se pudo iniciar la recuperación. Actualiza Hub antes de reintentar.");
    }
    return { runId };
  }
  if (input.action === "REGENERATE") {
    if (!workspace.document.agenda.some(session => session.id === input.sessionId)) throw new Error("Sesión ajena al curso.");
    const document = structuredClone(workspace.document);
    if (input.operation === "PLAN") {
      document.stalePlans = [...new Set([...document.stalePlans, input.sessionId])]; document.planApproval = null;
    }
    document.staleMaterials = [...new Set([...document.staleMaterials, input.sessionId])]; document.materialsApproval = null;
    return { revision: await saveDeliveryWorkspace(admin, workspace, document) };
  }
  if (input.action === "GENERATE" || input.action === "ITERATE_SLIDES") {
    if (!workspace.revision) throw new Error("Guarda la modalidad antes de generar.");
    const runId = input.action === "ITERATE_SLIDES"
      ? await reserveDeliveryRun(admin, workspace, "MATERIALS", [], { sessionId: input.sessionId, instructions: input.instructions })
      : await reserveDeliveryRun(admin, workspace, input.operation, input.locked);
    try {
      // Coordinación autorizada por el usuario: validar y reservar antes de gastar.
      await dispatch(runId);
    } catch (failure) {
      await recordDispatchFailure(admin, runId, failure, "No se pudo despachar la ejecución; puedes reanudarla.");
    }
    return { runId };
  }
  const { data: run, error } = await admin.from("course_delivery_runs").select("id,status,operation,expected_revision,lease_expires_at")
    .eq("id", input.runId).eq("artifact_id", artifactId).eq("organization_id", tenant.organizationId).single();
  if (error || !run) throw new Error("Ejecución ajena o no disponible.");
  if (input.action === "CANCEL") {
    // Una ejecución terminada conserva su estado final; cancelarla falsearía el historial.
    if (!isActiveDeliveryRun(run.status)) throw new DeliveryCommandError("La ejecución ya terminó o se canceló. Actualiza el estado.", "DELIVERY_RUN_FINISHED");
    const { data: cancelled, error: cancelError } = await admin.from("course_delivery_runs").update({ status: "CANCELLED", lease_token: null, lease_expires_at: null })
      .eq("id", run.id).eq("status", run.status).select("id").maybeSingle();
    if (cancelError) throw new Error("No se pudo cancelar la ejecución.");
    if (!cancelled) throw new DeliveryCommandError("Otra solicitud modificó la ejecución. Actualiza el estado antes de cancelar.", "DELIVERY_RUN_CHANGED");
    return { success: true };
  }
  if (run.expected_revision !== workspace.revision) throw new Error("Las entradas cambiaron. Cancela esta ejecución e inicia una nueva.");
  const stale = run.status === "RUNNING" && run.lease_expires_at && Date.parse(run.lease_expires_at) < Date.now();
  if (!["PAUSED", "FAILED", "QUEUED"].includes(run.status) && !stale) throw new Error("La ejecución sigue activa o ya terminó.");
  const resume = admin.from("course_delivery_runs").update({ status: "QUEUED", lease_token: null, lease_expires_at: null, last_error: null })
    .eq("id", run.id).eq("status", run.status).eq("expected_revision", workspace.revision);
  if (stale) resume.eq("lease_expires_at", run.lease_expires_at);
  const { data: queued, error: queueError } = await resume.select("id").maybeSingle();
  if (queueError || !queued) throw new Error("Otra solicitud modificó la ejecución.");
  try {
    await dispatch(run.id);
  } catch (failure) {
    await recordDispatchFailure(admin, run.id, failure, "Revisa la rama Nexus o el despacho y vuelve a reanudar.");
  }
  return { runId: run.id };
}
export type DeliverySnapshot = Awaited<ReturnType<typeof deliverySnapshot>>;
