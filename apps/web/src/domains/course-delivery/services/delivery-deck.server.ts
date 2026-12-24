import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireDeliveryAccess } from "./delivery-access";
import { readDeliveryContext, readDeliveryWorkspace } from "./delivery-repository";
import { deliveryReadiness } from "./delivery-readiness";
import { deliveryEnabled } from "../config/delivery-enabled";
import {
  compileSessionDeck, prepareSessionDeck, sessionDeckIdentity, sessionDeckOptionsSchema, SESSION_DECK_VERSION,
  type SessionDeckFit, type SessionDeckOptions, type SessionDeckResult, type SessionDeckVisuals,
} from "./delivery-deck";
import type { SessionCourseDeckSpec } from "../../production/slides/planning/course-deck-from-session.service";
import type { CourseDeckQaReport } from "../../production/slides/validation/course-deck-qa.service";
import {
  resolveSlideTemplateDesignSystem, SlideTemplateSelectionError,
} from "../../production/slides/templates/slide-template-design-system.server";
import { detachedImportedDesign } from "../../production/slides/import/imported-slide-bundle-assets.server";
import {
  defaultImportedFitProvider, fitImportedDeckWithModel, type ImportedFitProvider,
} from "../../production/slides/import/imported-slide-fitting-ai.server";
import { generateSessionSlideVisualAssets, type SessionVisualImageProvider } from "../../production/slides/visuals/session-slide-visual-assets.server";
import { planDeckVisualAssets, visualAssetPlanSummary } from "../../production/slides/visuals/slide-visual-asset-planning.service";
import { dispatchBackgroundFunctionJson } from "../../../lib/server/background-function-client";
import { signBackgroundPayload } from "../../../lib/server/background-payload-signature";
import { createOperationalLogger } from "../../../lib/server/operational-logger";

export class SessionDeckError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

/** Un trabajo en segundo plano sin respuesta en este plazo se considera interrumpido. */
export const SESSION_DECK_VISUALS_STALE_MS = 15 * 60 * 1000;
export const SESSION_DECK_VISUALS_FUNCTION = "session-deck-visuals-background";

export async function sessionDeckAccess(artifactId: string, sessionId: string) {
  const { admin, tenant } = await requireDeliveryAccess(artifactId);
  if (!deliveryEnabled()) throw new SessionDeckError("La impartición síncrona no está habilitada.", 403);
  const [workspace, context] = await Promise.all([
    readDeliveryWorkspace(admin, artifactId, tenant.organizationId),
    readDeliveryContext(admin, artifactId, tenant.organizationId),
  ]);
  if (workspace.document.config.mode === "NEXUS" || !workspace.document.agenda.some(item => item.id === sessionId))
    throw new SessionDeckError("Sesión no encontrada.", 404);
  if (!deliveryReadiness(workspace.document, context).materialsReady)
    throw new SessionDeckError("Aprueba los materiales vigentes antes de producir la presentación.");
  return { admin, tenant, workspace, identity: sessionDeckIdentity(workspace, sessionId) };
}

type Access = Awaited<ReturnType<typeof sessionDeckAccess>>;

/**
 * Snapshot guardado: el HTML servido es exactamente el que se compiló y validó.
 * Mientras se ajusta el texto a una plantilla importada, aún no hay HTML ni QA.
 */
export interface StoredSessionDeck {
  version: string;
  sourceHash: string;
  sessionId: string;
  options: SessionDeckOptions;
  templateTitle: string | null;
  deck: SessionCourseDeckSpec;
  html: string;
  qa: CourseDeckQaReport | null;
  visuals: SessionDeckVisuals;
  fit?: SessionDeckFit;
  requestedAt?: string;
  backgroundJobId?: string;
}

function htmlChecksum(html: string) {
  return createHash("sha256").update(html, "utf8").digest("hex");
}

function storedDeck(content: unknown, checksum: unknown, sourceHash: string): StoredSessionDeck | null {
  const value = content as Partial<StoredSessionDeck> | null;
  const awaitingHtml = value?.fit?.status === "PENDING" || value?.fit?.status === "FAILED";
  if (!value || value.version !== SESSION_DECK_VERSION || value.sourceHash !== sourceHash || !value.deck
    || typeof value.html !== "string" || !value.visuals || checksum !== htmlChecksum(value.html)
    || (!awaitingHtml && (!value.qa || !value.html)) || (awaitingHtml && value.html)) return null;
  const options = sessionDeckOptionsSchema.safeParse(value.options);
  return options.success ? { ...value, qa: value.qa ?? null, options: options.data } as StoredSessionDeck : null;
}

function stale(requestedAt: string | undefined, now: number) {
  return Boolean(requestedAt) && now - Date.parse(requestedAt!) >= SESSION_DECK_VISUALS_STALE_MS;
}

const RETRY = "Vuelve a producir la presentación para reintentarlo.";

/** Proyecta un trabajo interrumpido como fallido para permitir reintentarlo. */
function projected(content: StoredSessionDeck, now = Date.now()) {
  const visuals = content.visuals.status === "PENDING" && stale(content.visuals.requestedAt, now)
    ? { ...content.visuals, status: "FAILED" as const, message: `La generación de imágenes no respondió. ${RETRY}` } : content.visuals;
  const fit = content.fit?.status === "PENDING" && stale(content.requestedAt, now)
    ? { ...content.fit, status: "FAILED" as const, messages: [`El ajuste del texto a la plantilla no respondió. ${RETRY}`] } : content.fit ?? null;
  return { visuals, fit };
}

function resultFor(id: string, content: StoredSessionDeck): SessionDeckResult {
  const { visuals, fit } = projected(content);
  const status = fit?.status === "PENDING" ? "PREPARING" : fit?.status === "FAILED" || content.qa?.status === "FAIL" ? "QA_FAILED" : "READY";
  return { id, sourceHash: content.sourceHash, status, qa: content.qa, fit,
    options: content.options, templateTitle: content.templateTitle, visuals };
}

function retryable(result: SessionDeckResult) {
  return result.visuals.status === "FAILED" || result.fit?.status === "FAILED";
}

function persistable(content: StoredSessionDeck): StoredSessionDeck {
  // Los recursos de una plantilla importada ya están incrustados en el HTML; el spec guarda solo su manifiesto.
  return content.deck.importedDesign
    ? { ...content, deck: { ...content.deck, importedDesign: detachedImportedDesign(content.deck.importedDesign) } }
    : content;
}

export async function readSessionDeck(access: Access): Promise<{ result: SessionDeckResult; html: string; content: StoredSessionDeck } | null> {
  const { data, error } = await access.admin.from("production_assets").select("id,content,checksum")
    .eq("id", access.identity.id).eq("artifact_id", access.workspace.artifact_id)
    .eq("organization_id", access.tenant.organizationId).eq("asset_type", "SLIDE_DECK_HTML").maybeSingle();
  if (error) throw new SessionDeckError("No se pudo consultar la presentación guardada.", 503);
  if (!data) return null;
  const content = storedDeck(data.content, data.checksum, access.identity.hash);
  if (!content) throw new SessionDeckError("La presentación guardada no supera la verificación de integridad. Vuelve a producirla.");
  return { result: resultFor(data.id, content), html: content.html, content };
}

/**
 * Opciones del último deck producido para la sesión, aunque sus materiales ya no
 * estén vigentes: una iteración conserva la plantilla y las imágenes elegidas.
 */
export async function previousSessionDeckOptions(access: Access): Promise<SessionDeckOptions | null> {
  const { data, error } = await access.admin.from("production_assets").select("metadata")
    .eq("artifact_id", access.workspace.artifact_id).eq("organization_id", access.tenant.organizationId)
    .eq("asset_type", "SLIDE_DECK_HTML").eq("metadata->>session_id", access.identity.session.id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  const metadata = (data.metadata || {}) as Record<string, unknown>;
  const parsed = sessionDeckOptionsSchema.safeParse({
    slideTemplateRunId: typeof metadata.slide_template_run_id === "string" ? metadata.slide_template_run_id : null,
    generateVisuals: typeof metadata.generate_visuals === "boolean" ? metadata.generate_visuals : true,
  });
  return parsed.success ? parsed.data : null;
}

function sameOptions(left: SessionDeckOptions, right: SessionDeckOptions) {
  return left.slideTemplateRunId === right.slideTemplateRunId && left.generateVisuals === right.generateVisuals;
}

export async function produceSessionDeck(access: Access, revision: number, requested: Partial<SessionDeckOptions> = {}) {
  if (access.workspace.revision !== revision) throw new SessionDeckError("El curso cambió. Actualiza antes de producir la presentación.");
  const options = sessionDeckOptionsSchema.parse(requested);
  let existing: Awaited<ReturnType<typeof readSessionDeck>> = null;
  try { existing = await readSessionDeck(access); }
  catch (error) { if (!(error instanceof SessionDeckError) || error.status === 503) throw error; }
  // Repetir con las mismas opciones devuelve lo guardado, salvo que un trabajo en segundo plano haya fallado.
  if (existing && sameOptions(existing.content.options, options) && !retryable(existing.result)) return existing.result;

  let template: Awaited<ReturnType<typeof resolveSlideTemplateDesignSystem>> = null;
  try {
    // La organización sale de la sesión autenticada; el identificador del cliente no concede acceso.
    template = await resolveSlideTemplateDesignSystem({ admin: access.admin, organizationId: access.tenant.organizationId,
      slideTemplateRunId: options.slideTemplateRunId });
  } catch (error) {
    if (error instanceof SlideTemplateSelectionError) throw new SessionDeckError(error.message, 422);
    throw new SessionDeckError("No se pudo preparar la plantilla seleccionada. Reintenta.", 503);
  }
  let built: Awaited<ReturnType<typeof prepareSessionDeck>>;
  try { built = await prepareSessionDeck(access.workspace, access.identity.session.id, { template, planVisuals: options.generateVisuals }); }
  catch {
    throw new SessionDeckError(template
      ? "El contenido no se pudo componer con la plantilla seleccionada. Elige otra plantilla o revisa los títulos y puntos en Materiales."
      : "El contenido excede el contrato visual de diapositivas. Revisa los títulos y puntos en Materiales.", 422);
  }
  const requestedAt = new Date().toISOString();
  const backgroundJobId = randomUUID();
  const planned = visualAssetPlanSummary(built.deck).plannedCount;
  const content: StoredSessionDeck = {
    version: SESSION_DECK_VERSION, sourceHash: built.sourceHash, sessionId: access.identity.session.id, options,
    templateTitle: template?.title ?? null, deck: built.deck, html: built.html, qa: built.qa, requestedAt, backgroundJobId,
    ...(built.pendingFit ? { fit: { status: "PENDING", slides: built.pendingFit.length, messages: built.pendingFit } } : {}),
    visuals: planned > 0 && built.qa?.status !== "FAIL"
      ? { status: "PENDING", planned, ready: 0, failed: 0, requestedAt }
      : { status: "NONE", planned: 0, ready: 0, failed: 0 },
  };
  // Una edición concurrente nunca se presenta como producción vigente.
  const current = await sessionDeckAccess(access.workspace.artifact_id, access.identity.session.id);
  if (current.identity.hash !== access.identity.hash) throw new SessionDeckError("Los materiales cambiaron durante la producción. Actualiza para continuar.");
  const checksum = htmlChecksum(content.html);
  const { error } = await access.admin.from("production_assets").upsert({
    id: access.identity.id, artifact_id: access.workspace.artifact_id, organization_id: access.tenant.organizationId,
    asset_type: "SLIDE_DECK_HTML", provider: "soflia_engine_slides", mime_type: "text/html",
    checksum, file_size_bytes: Buffer.byteLength(content.html, "utf8"), content: persistable(content),
    created_by: access.tenant.userId,
    qa_status: content.qa?.status === "FAIL" ? "REJECTED" : content.qa ? "READY_FOR_QA" : "PENDING",
    metadata: { session_id: access.identity.session.id, source_revision: revision, source_hash: access.identity.hash, delivery: "SYNCHRONOUS",
      slide_template_run_id: options.slideTemplateRunId, generate_visuals: options.generateVisuals, background_job_id: backgroundJobId },
  }, { onConflict: "id" });
  if (error) throw new SessionDeckError("No se pudo guardar la presentación. Reintenta; se conserva el mismo identificador.", 503);
  if (content.fit?.status === "PENDING" || content.visuals.status === "PENDING") await dispatchSessionDeckBackground(access, checksum, backgroundJobId);
  const saved = await readSessionDeck(access);
  if (!saved) throw new SessionDeckError("No se pudo confirmar la presentación guardada.", 503);
  return saved.result;
}

export interface SessionDeckVisualsRequest {
  assetId: string;
  artifactId: string;
  organizationId: string;
  checksum: string;
  jobId: string;
}

const FAILED_BACKGROUND = { fit: `No se pudo ajustar el texto a la plantilla. ${RETRY}`, visuals: `No se pudo completar la generación de imágenes. ${RETRY}` };

async function dispatchSessionDeckBackground(access: Access, checksum: string, jobId: string) {
  const request: SessionDeckVisualsRequest = { assetId: access.identity.id, artifactId: access.workspace.artifact_id,
    organizationId: access.tenant.organizationId, checksum, jobId };
  const fail = () => markSessionDeckBackground(access.admin, request, { failed: FAILED_BACKGROUND });
  try {
    await dispatchBackgroundFunctionJson(SESSION_DECK_VISUALS_FUNCTION, signBackgroundPayload({ ...request }), {
      fallbackError: "No se pudo iniciar la preparación en segundo plano.",
      localHandlerLoader: async () => ({ handler: async () => {
        await completeSessionDeckBackground(access.admin, request);
        return { statusCode: 200, body: "{}" };
      } }),
      onFailure: fail,
    });
  } catch {
    // Lo guardado se conserva; se informa el fallo para reintentar.
    await fail();
  }
}

async function readStoredForBackground(admin: SupabaseClient, request: SessionDeckVisualsRequest) {
  const { data, error } = await admin.from("production_assets").select("id,content,checksum,metadata")
    .eq("id", request.assetId).eq("artifact_id", request.artifactId).eq("organization_id", request.organizationId)
    .eq("asset_type", "SLIDE_DECK_HTML").maybeSingle();
  if (error) throw new Error("No se pudo consultar el deck de la sesión.");
  if (!data || data.checksum !== request.checksum || !request.jobId) return null;
  const metadata = (data.metadata || {}) as Record<string, unknown>;
  const stored = typeof metadata.source_hash === "string" ? storedDeck(data.content, data.checksum, metadata.source_hash) : null;
  return stored && stored.backgroundJobId === request.jobId && metadata.background_job_id === request.jobId ? { stored, metadata } : null;
}

/** Marca como fallidos (o con el estado dado) los trabajos pendientes, sin tocar un deck más reciente. */
async function markSessionDeckBackground(admin: SupabaseClient, request: SessionDeckVisualsRequest, patch: {
  failed?: { fit: string; visuals: string }; visuals?: Partial<SessionDeckVisuals>; fit?: Partial<SessionDeckFit>;
}) {
  const current = await readStoredForBackground(admin, request);
  if (!current) return;
  const { stored } = current;
  const next: StoredSessionDeck = { ...stored };
  if (stored.visuals.status === "PENDING" && (patch.visuals || patch.failed))
    next.visuals = { ...stored.visuals, ...(patch.visuals ?? { status: "FAILED", message: patch.failed!.visuals }) };
  if (stored.fit?.status === "PENDING" && (patch.fit || patch.failed))
    next.fit = { ...stored.fit, ...(patch.fit ?? { status: "FAILED", messages: [patch.failed!.fit] }) };
  await admin.from("production_assets").update({ content: next })
    .eq("id", request.assetId).eq("organization_id", request.organizationId).eq("checksum", request.checksum).eq("metadata->>background_job_id", request.jobId);
}

/**
 * Ejecutada por la función en segundo plano. Primero ajusta con IA el texto que
 * no cabe en la plantilla importada; después genera las imágenes planificadas.
 * Recompila y reemplaza el deck solo si sigue siendo la versión despachada.
 */
export async function completeSessionDeckBackground(admin: SupabaseClient, request: SessionDeckVisualsRequest,
  providers: { images?: SessionVisualImageProvider | null; fit?: ImportedFitProvider | null } = {}) {
  const logger = createOperationalLogger("imparticion.presentacion.segundo_plano", { assetId: request.assetId });
  const current = await readStoredForBackground(admin, request);
  if (!current || (current.stored.visuals.status !== "PENDING" && current.stored.fit?.status !== "PENDING")) return { status: "SKIPPED" as const };
  const { stored, metadata } = current;
  try {
    const template = stored.options.slideTemplateRunId
      ? await resolveSlideTemplateDesignSystem({ admin, organizationId: request.organizationId, slideTemplateRunId: stored.options.slideTemplateRunId })
      : null;
    let deck: SessionCourseDeckSpec = template?.importedDesign ? { ...stored.deck, importedDesign: template.importedDesign } : stored.deck;
    let fit = stored.fit;
    let visuals = stored.visuals;

    if (fit?.status === "PENDING" && deck.importedDesign) {
      const provider = providers.fit === undefined ? await defaultImportedFitProvider(admin, request.organizationId) : providers.fit;
      if (!provider) {
        await markSessionDeckBackground(admin, request, { fit: { status: "FAILED", messages: ["No hay una clave configurada para ajustar el texto a la plantilla. Elige otra plantilla o ajusta los materiales."] } });
        return { status: "FAILED" as const };
      }
      const fitted = await fitImportedDeckWithModel({ deck, design: deck.importedDesign, provider });
      if (fitted.remaining.length) {
        await markSessionDeckBackground(admin, request, { fit: { status: "FAILED", rewritten: fitted.rewritten, messages: fitted.remaining.map(item => item.message) } });
        return { status: "FAILED" as const };
      }
      deck = fitted.deck;
      fit = { status: "DONE", slides: fit.slides, rewritten: fitted.rewritten };
      if (stored.options.generateVisuals) {
        deck = planDeckVisualAssets({ deckSpec: deck });
        const planned = visualAssetPlanSummary(deck).plannedCount;
        visuals = planned ? { status: "PENDING", planned, ready: 0, failed: 0, requestedAt: new Date().toISOString() } : visuals;
      }
    }

    let compiled = compileSessionDeck(deck);
    // Un deck ajustado que no supera el QA se guarda con su diagnóstico; no se gastan imágenes en él.
    if (compiled.qa.status === "FAIL" && visuals.status === "PENDING")
      visuals = { ...visuals, status: "SKIPPED", message: "No se generaron imágenes porque la presentación no superó el QA." };
    if (visuals.status === "PENDING") {
      const generated = await generateSessionSlideVisualAssets({ admin, deckSpec: deck, organizationId: request.organizationId,
        sessionId: stored.sessionId, provider: providers.images });
      const ready = generated.generatedCount + generated.reusedCount;
      if (generated.skippedReason === "missing_openai_key") visuals = { ...visuals, status: "SKIPPED", message: "No hay una clave configurada para generar imágenes. El deck se conserva sin imágenes." };
      else if (!ready) visuals = { ...visuals, status: "FAILED", failed: generated.failedCount, message: `No se pudo generar ninguna imagen. ${RETRY}` };
      else {
        const withImages = compileSessionDeck(generated.deckSpec);
        if (withImages.qa.status === "FAIL") visuals = { ...visuals, status: "FAILED", message: "Las imágenes no superaron el QA; se conserva el deck sin imágenes." };
        else {
          compiled = withImages;
          visuals = { ...visuals, status: generated.failedCount ? "PARTIAL" : "READY", ready, failed: generated.failedCount,
            ...(generated.failedCount ? { message: `${generated.failedCount} imagen(es) no se pudieron generar.` } : {}) };
        }
      }
    }
    const next: StoredSessionDeck = { ...stored, deck: compiled.deck, html: compiled.html, qa: compiled.qa, visuals, ...(fit ? { fit } : {}) };
    const { data: saved, error } = await admin.from("production_assets").update({
      content: persistable(next), checksum: htmlChecksum(next.html), file_size_bytes: Buffer.byteLength(next.html, "utf8"),
      qa_status: next.qa?.status === "FAIL" ? "REJECTED" : "READY_FOR_QA",
      metadata: { ...metadata, visual_assets: visualAssetPlanSummary(next.deck), imported_fit: fit ?? null },
    }).eq("id", request.assetId).eq("organization_id", request.organizationId).eq("checksum", request.checksum).eq("metadata->>background_job_id", request.jobId).select("id").maybeSingle();
    if (error) throw error;
    if (!saved) return { status: "SKIPPED" as const };
    logger.info("segundo_plano_completado", { ajuste: fit?.status ?? "NINGUNO", reescritas: fit?.rewritten ?? 0, imagenes: visuals.status });
    return { status: fit?.status === "FAILED" ? "FAILED" as const : visuals.status };
  } catch (error) {
    logger.error("segundo_plano_fallido", error);
    await markSessionDeckBackground(admin, request, { failed: FAILED_BACKGROUND });
    return { status: "FAILED" as const };
  }
}

/** Compatibilidad: solo imágenes. */
export function completeSessionDeckVisuals(admin: SupabaseClient, request: SessionDeckVisualsRequest, images?: SessionVisualImageProvider | null) {
  return completeSessionDeckBackground(admin, request, { images });
}
