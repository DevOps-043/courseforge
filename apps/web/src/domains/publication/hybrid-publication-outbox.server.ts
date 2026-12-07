import type { SupabaseClient } from "@supabase/supabase-js";
import { deliveryEnabled } from "../course-delivery/config/delivery-enabled";
import { readDeliveryContext, readDeliveryWorkspace } from "../course-delivery/services/delivery-repository";
import { assertAcademyMaterialsCurrent } from "../course-delivery/services/academy-scope.server";
import { deliveryReadiness } from "../course-delivery/services/delivery-readiness";
import { assertCourseSourcePublication, assertNoPrivateSourceReferences } from "../course-sources/course-source-publication";
import { openHybridPublicationAsset, readHybridPublicationAsset } from "./lib/hybrid-publication-asset.server";
import { HybridPublicationHttpError, queryHybridPublicationStatus, transferHybridPublication, type HybridReceipt } from "./lib/hybrid-publication-transport.server";
import { hashPublicationPayload, hybridOutboxEnabled, hybridOutboxKey, hybridOutboxPayloadSchema, PUBLICATION_OUTBOX_LEASE_SECONDS } from "./publication-outbox";

export interface HybridClaim {
  id: string;
  artifact_id: string;
  publish_attempt: number;
  idempotency_key: string;
  outbox_payload: unknown;
  outbox_payload_hash: string;
}

export class SupersededHybridPublication extends Error {}

export function hybridReceiptUpdate(receipt: HybridReceipt, now: string) {
  return {
    soflia_response: receipt,
    status: receipt.status === "RECEIVED" ? "SENT" : receipt.status,
    ...(receipt.status === "RECEIVED" ? {} : { response_at: now }),
    updated_at: now,
  };
}

function checkedEnvelope(claim: HybridClaim) {
  const envelope = hybridOutboxPayloadSchema.parse(claim.outbox_payload);
  const { source } = envelope.publication;
  if (source.artifact_id !== claim.artifact_id || hybridOutboxKey(source.publication_id) !== claim.idempotency_key ||
    hashPublicationPayload(envelope) !== claim.outbox_payload_hash) {
    throw new Error("El contenido o la identidad de la publicación en cola cambiaron.");
  }
  return envelope;
}

export async function deliverHybridOutbox(db: SupabaseClient, claim: HybridClaim) {
  if (!hybridOutboxEnabled() || !deliveryEnabled()) throw new Error("El envío híbrido está deshabilitado.");
  const envelope = checkedEnvelope(claim);
  const { publication } = envelope;
  const { source } = publication;
  if (claim.publish_attempt > 1) {
    try {
      return await queryHybridPublicationStatus(source, envelope.actor_id);
    } catch (error) {
      if (!(error instanceof HybridPublicationHttpError) || !error.publicationMissing) throw error;
    }
  }
  const workspace = await readDeliveryWorkspace(db, source.artifact_id, source.organization_id);
  if (workspace.revision !== envelope.workspace_revision || workspace.document.config.mode !== "HYBRID") {
    throw new SupersededHybridPublication("El recorrido híbrido cambió después de encolar.");
  }
  const context = await readDeliveryContext(db, source.artifact_id, source.organization_id);
  if (!deliveryReadiness(workspace.document, context).documentsReady) {
    throw new SupersededHybridPublication("La aprobación del contenido ya no está vigente.");
  }
  await assertAcademyMaterialsCurrent(db, source.artifact_id);
  const documentary = await assertCourseSourcePublication(db, source.artifact_id, envelope.documentary ?? undefined);
  if (Boolean(documentary) !== Boolean(envelope.documentary)) throw new Error("Cambió la aprobación de las fuentes.");
  if (documentary) assertNoPrivateSourceReferences(publication);

  const renewLease = async () => {
    const now = new Date();
    const { data, error } = await db.from("publication_requests").update({
      publish_heartbeat_at: now.toISOString(),
      publish_lease_expires_at: new Date(now.getTime() + PUBLICATION_OUTBOX_LEASE_SECONDS * 1000).toISOString(),
    }).eq("id", claim.id).eq("status", "READY").eq("publish_step", "RUNNING")
      .eq("publish_attempt", claim.publish_attempt).eq("outbox_payload_hash", claim.outbox_payload_hash)
      .gt("publish_lease_expires_at", now.toISOString()).select("id").maybeSingle();
    if (error || !data) throw new Error("La ejecución perdió la reserva de la publicación.");
  };

  const lessonVideoIds = new Set(publication.lessons.flatMap(({ video }) =>
    video.provider === "file" ? [video.asset_id] : []));
  return transferHybridPublication({
    publication, renewLease, actorId: envelope.actor_id,
    readAsset: asset => readHybridPublicationAsset(db, source, asset, lessonVideoIds.has(asset.id)),
    openAsset: (asset, signal) => openHybridPublicationAsset(db, source, asset, signal, lessonVideoIds.has(asset.id)),
  });
}

export async function reconcileHybridReceipt(db: SupabaseClient, id: string) {
  if (!hybridOutboxEnabled()) return false;
  const { data, error } = await db.from("publication_requests")
    .select("id,artifact_id,idempotency_key,outbox_payload,outbox_payload_hash,publish_attempt")
    .eq("id", id).eq("status", "SENT").eq("soflia_response->>status", "RECEIVED").maybeSingle();
  if (error) throw new Error("No se pudo consultar la confirmación híbrida.");
  if (!data) return false;
  const envelope = checkedEnvelope(data);
  const now = new Date().toISOString();
  try {
    const receipt = await queryHybridPublicationStatus(envelope.publication.source, envelope.actor_id);
    const { error: writeError } = await db.from("publication_requests").update(hybridReceiptUpdate(receipt, now))
      .eq("id", id).eq("status", "SENT").eq("soflia_response->>status", "RECEIVED")
      .eq("outbox_payload_hash", data.outbox_payload_hash);
    if (writeError) throw new Error("No se pudo guardar la decisión de Academy.");
    return true;
  } catch (failure) {
    // Rota las filas atendidas incluso si Academy está temporalmente indisponible.
    await db.from("publication_requests").update({ updated_at: now })
      .eq("id", id).eq("status", "SENT").eq("soflia_response->>status", "RECEIVED")
      .eq("outbox_payload_hash", data.outbox_payload_hash);
    throw failure;
  }
}
