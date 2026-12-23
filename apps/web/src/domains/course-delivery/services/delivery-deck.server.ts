import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireDeliveryAccess } from "./delivery-access";
import { readDeliveryContext, readDeliveryWorkspace } from "./delivery-repository";
import { deliveryReadiness } from "./delivery-readiness";
import { deliveryEnabled } from "../config/delivery-enabled";
import {
  buildSessionDeck, compileSessionDeck, sessionDeckIdentity, sessionDeckOptionsSchema, SESSION_DECK_VERSION,
  type SessionDeckOptions, type SessionDeckResult, type SessionDeckVisuals,
} from "./delivery-deck";
import type { SessionCourseDeckSpec } from "../../production/slides/planning/course-deck-from-session.service";
import type { CourseDeckQaReport } from "../../production/slides/validation/course-deck-qa.service";
import {
  resolveSlideTemplateDesignSystem, SlideTemplateSelectionError,
} from "../../production/slides/templates/slide-template-design-system.server";
import { detachedImportedDesign } from "../../production/slides/import/imported-slide-bundle-assets.server";
import { generateSessionSlideVisualAssets, type SessionVisualImageProvider } from "../../production/slides/visuals/session-slide-visual-assets.server";
import { visualAssetPlanSummary } from "../../production/slides/visuals/slide-visual-asset-planning.service";
import { dispatchBackgroundFunctionJson } from "../../../lib/server/background-function-client";
import { signBackgroundPayload } from "../../../lib/server/background-payload-signature";
import { createOperationalLogger } from "../../../lib/server/operational-logger";

export class SessionDeckError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

/** Una generación de imágenes sin respuesta en este plazo se considera interrumpida. */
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

/** Snapshot guardado: el HTML servido es exactamente el que se compiló y validó al producirlo. */
export interface StoredSessionDeck {
  version: string;
  sourceHash: string;
  sessionId: string;
  options: SessionDeckOptions;
  templateTitle: string | null;
  deck: SessionCourseDeckSpec;
  html: string;
  qa: CourseDeckQaReport;
  visuals: SessionDeckVisuals;
}

function htmlChecksum(html: string) {
  return createHash("sha256").update(html, "utf8").digest("hex");
}

function storedDeck(content: unknown, checksum: unknown, sourceHash: string): StoredSessionDeck | null {
  const value = content as Partial<StoredSessionDeck> | null;
  if (!value || value.version !== SESSION_DECK_VERSION || value.sourceHash !== sourceHash || !value.qa || !value.deck
    || typeof value.html !== "string" || !value.visuals || checksum !== htmlChecksum(value.html)) return null;
  const options = sessionDeckOptionsSchema.safeParse(value.options);
  return options.success ? { ...value, options: options.data } as StoredSessionDeck : null;
}

/** Proyecta una generación interrumpida como fallida para permitir reintentarla. */
function projectedVisuals(visuals: SessionDeckVisuals, now = Date.now()): SessionDeckVisuals {
  if (visuals.status !== "PENDING" || !visuals.requestedAt || now - Date.parse(visuals.requestedAt) < SESSION_DECK_VISUALS_STALE_MS) return visuals;
  return { ...visuals, status: "FAILED", message: "La generación de imágenes no respondió. Vuelve a producir la presentación para reintentarla." };
}

function resultFor(id: string, content: StoredSessionDeck): SessionDeckResult {
  return { id, sourceHash: content.sourceHash, status: content.qa.status === "FAIL" ? "QA_FAILED" : "READY", qa: content.qa,
    options: content.options, templateTitle: content.templateTitle, visuals: projectedVisuals(content.visuals) };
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
  // Repetir con las mismas opciones devuelve lo guardado, salvo que las imágenes hayan fallado.
  if (existing && sameOptions(existing.content.options, options) && existing.result.visuals.status !== "FAILED") return existing.result;

  let template: Awaited<ReturnType<typeof resolveSlideTemplateDesignSystem>> = null;
  try {
    // La organización sale de la sesión autenticada; el identificador del cliente no concede acceso.
    template = await resolveSlideTemplateDesignSystem({ admin: access.admin, organizationId: access.tenant.organizationId,
      slideTemplateRunId: options.slideTemplateRunId });
  } catch (error) {
    if (error instanceof SlideTemplateSelectionError) throw new SessionDeckError(error.message, 422);
    throw new SessionDeckError("No se pudo preparar la plantilla seleccionada. Reintenta.", 503);
  }
  let built: Awaited<ReturnType<typeof buildSessionDeck>>;
  try { built = await buildSessionDeck(access.workspace, access.identity.session.id, { template, planVisuals: options.generateVisuals }); }
  catch {
    throw new SessionDeckError(template
      ? "El contenido no cabe en la plantilla seleccionada. Elige otra plantilla o revisa los títulos y puntos en Materiales."
      : "El contenido excede el contrato visual de diapositivas. Revisa los títulos y puntos en Materiales.", 422);
  }
  const planned = visualAssetPlanSummary(built.deck).plannedCount;
  const content: StoredSessionDeck = {
    version: SESSION_DECK_VERSION, sourceHash: built.sourceHash, sessionId: access.identity.session.id, options,
    templateTitle: template?.title ?? null, deck: built.deck, html: built.html, qa: built.qa,
    visuals: planned > 0 && built.qa.status !== "FAIL"
      ? { status: "PENDING", planned, ready: 0, failed: 0, requestedAt: new Date().toISOString() }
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
    qa_status: content.qa.status === "FAIL" ? "REJECTED" : "READY_FOR_QA",
    metadata: { session_id: access.identity.session.id, source_revision: revision, source_hash: access.identity.hash, delivery: "SYNCHRONOUS",
      slide_template_run_id: options.slideTemplateRunId, generate_visuals: options.generateVisuals },
  }, { onConflict: "id" });
  if (error) throw new SessionDeckError("No se pudo guardar la presentación. Reintenta; se conserva el mismo identificador.", 503);
  if (content.visuals.status === "PENDING") await dispatchSessionDeckVisuals(access, checksum);
  const saved = await readSessionDeck(access);
  if (!saved) throw new SessionDeckError("No se pudo confirmar la presentación guardada.", 503);
  return saved.result;
}

export interface SessionDeckVisualsRequest {
  assetId: string;
  artifactId: string;
  organizationId: string;
  checksum: string;
}

async function dispatchSessionDeckVisuals(access: Access, checksum: string) {
  const request: SessionDeckVisualsRequest = { assetId: access.identity.id, artifactId: access.workspace.artifact_id,
    organizationId: access.tenant.organizationId, checksum };
  const fail = (message: string) => markSessionDeckVisuals(access.admin, request, { status: "FAILED", message });
  try {
    await dispatchBackgroundFunctionJson(SESSION_DECK_VISUALS_FUNCTION, signBackgroundPayload({ ...request }), {
      fallbackError: "No se pudo iniciar la generación de imágenes.",
      localHandlerLoader: async () => ({ handler: async () => {
        await completeSessionDeckVisuals(access.admin, request);
        return { statusCode: 200, body: "{}" };
      } }),
      onFailure: () => fail("No se pudo completar la generación de imágenes. Vuelve a producir la presentación para reintentarla."),
    });
  } catch {
    // El deck sin imágenes sigue siendo válido; se informa el fallo para reintentar.
    await fail("No se pudo iniciar la generación de imágenes. Vuelve a producir la presentación para reintentarla.");
  }
}

async function readStoredForVisuals(admin: SupabaseClient, request: SessionDeckVisualsRequest) {
  const { data, error } = await admin.from("production_assets").select("id,content,checksum,metadata")
    .eq("id", request.assetId).eq("artifact_id", request.artifactId).eq("organization_id", request.organizationId)
    .eq("asset_type", "SLIDE_DECK_HTML").maybeSingle();
  if (error) throw new Error("No se pudo consultar el deck de la sesión.");
  if (!data || data.checksum !== request.checksum) return null;
  const metadata = (data.metadata || {}) as Record<string, unknown>;
  const stored = typeof metadata.source_hash === "string" ? storedDeck(data.content, data.checksum, metadata.source_hash) : null;
  return stored ? { ...stored, metadata } : null;
}

async function markSessionDeckVisuals(admin: SupabaseClient, request: SessionDeckVisualsRequest, patch: Partial<SessionDeckVisuals>) {
  const stored = await readStoredForVisuals(admin, request);
  if (!stored || stored.visuals.status !== "PENDING") return;
  const content: Partial<typeof stored> = { ...stored };
  delete content.metadata;
  await admin.from("production_assets").update({ content: { ...content, visuals: { ...content.visuals, ...patch } } })
    .eq("id", request.assetId).eq("organization_id", request.organizationId).eq("checksum", request.checksum);
}

/**
 * Ejecutada por la función en segundo plano: genera las imágenes planificadas,
 * recompila el deck y lo reemplaza solo si sigue siendo la versión que se pidió.
 */
export async function completeSessionDeckVisuals(admin: SupabaseClient, request: SessionDeckVisualsRequest,
  provider?: SessionVisualImageProvider | null) {
  const logger = createOperationalLogger("imparticion.presentacion.imagenes", { assetId: request.assetId });
  const stored = await readStoredForVisuals(admin, request);
  if (!stored || stored.visuals.status !== "PENDING") return { status: "SKIPPED" as const };
  try {
    const template = stored.options.slideTemplateRunId
      ? await resolveSlideTemplateDesignSystem({ admin, organizationId: request.organizationId, slideTemplateRunId: stored.options.slideTemplateRunId })
      : null;
    const deck = template?.importedDesign ? { ...stored.deck, importedDesign: template.importedDesign } : stored.deck;
    const generated = await generateSessionSlideVisualAssets({ admin, deckSpec: deck, organizationId: request.organizationId,
      sessionId: stored.sessionId, provider });
    if (generated.skippedReason === "missing_openai_key") {
      await markSessionDeckVisuals(admin, request, { status: "SKIPPED", message: "No hay una clave configurada para generar imágenes. El deck se conserva sin imágenes." });
      return { status: "SKIPPED" as const };
    }
    const ready = generated.generatedCount + generated.reusedCount;
    if (!ready) {
      await markSessionDeckVisuals(admin, request, { status: "FAILED", failed: generated.failedCount,
        message: "No se pudo generar ninguna imagen. Vuelve a producir la presentación para reintentarla." });
      return { status: "FAILED" as const };
    }
    const compiled = compileSessionDeck(generated.deckSpec);
    if (compiled.qa.status === "FAIL") {
      await markSessionDeckVisuals(admin, request, { status: "FAILED", message: "Las imágenes no superaron el QA; se conserva el deck sin imágenes." });
      return { status: "FAILED" as const };
    }
    const { metadata, ...previous } = stored;
    const next: StoredSessionDeck = { ...previous, deck: compiled.deck, html: compiled.html, qa: compiled.qa,
      visuals: { ...stored.visuals, status: generated.failedCount ? "PARTIAL" : "READY", ready, failed: generated.failedCount,
        ...(generated.failedCount ? { message: `${generated.failedCount} imagen(es) no se pudieron generar.` } : {}) } };
    const { error } = await admin.from("production_assets").update({
      content: persistable(next), checksum: htmlChecksum(next.html), file_size_bytes: Buffer.byteLength(next.html, "utf8"),
      metadata: { ...metadata, visual_assets: visualAssetPlanSummary(next.deck) },
    }).eq("id", request.assetId).eq("organization_id", request.organizationId).eq("checksum", request.checksum);
    if (error) throw error;
    logger.info("imagenes_completadas", { generadas: generated.generatedCount, reutilizadas: generated.reusedCount, fallidas: generated.failedCount });
    return { status: next.visuals.status };
  } catch (error) {
    logger.error("imagenes_fallidas", error);
    await markSessionDeckVisuals(admin, request, { status: "FAILED", message: "No se pudo completar la generación de imágenes. Vuelve a producir la presentación para reintentarla." });
    return { status: "FAILED" as const };
  }
}
