import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSofliaInboxEnv } from "@/lib/server/env";
import { createOperationalLogger, resolveCorrelationId } from "@/lib/server/operational-logger";
import { assertDeliveryPublicationReady } from "@/domains/course-delivery/services/delivery-publication";
import { assertCourseSourcePublication, assertNoPrivateSourceReferences } from "../course-sources/course-source-publication";
import { deliverHybridOutbox, hybridReceiptUpdate, reconcileHybridReceipt, SupersededHybridPublication, type HybridClaim } from "./hybrid-publication-outbox.server";
import type { HybridReceipt } from "./lib/hybrid-publication-transport.server";
import {
  hashPublicationPayload,
  isHybridOutboxPayload,
  PUBLICATION_OUTBOX_LEASE_SECONDS,
  PUBLICATION_OUTBOX_STEP,
  publicationOutboxPayloadSchema,
} from "./publication-outbox";

interface PublicationOutboxRecord extends HybridClaim {
  correlation_id: string | null;
}

const SOFLIA_INBOX_TIMEOUT_MS = 15_000;

function fetchSofliaWithDeadline(input: RequestInfo | URL, init?: RequestInit) {
  const timeoutSignal = AbortSignal.timeout(SOFLIA_INBOX_TIMEOUT_MS);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;
  return fetch(input, { ...init, signal });
}

export class PublicationOutboxService {
  constructor(private readonly supabase: SupabaseClient) {}

  async process(requestId: string) {
    const { data, error } = await this.supabase.rpc("claim_publication_outbox", {
      p_lease_seconds: PUBLICATION_OUTBOX_LEASE_SECONDS,
      p_request_id: requestId,
    });
    if (error) throw new Error(`PUBLICATION_CLAIM_FAILED: ${error.message}`);
    const rawClaim = Array.isArray(data) ? data[0] : data;
    if (!rawClaim) {
      if (await reconcileHybridReceipt(this.supabase, requestId)) return { delivered: true };
      return { delivered: false, alreadyProcessing: true };
    }

    const claim = rawClaim as PublicationOutboxRecord;
    const correlationId = resolveCorrelationId(claim.correlation_id);
    const logger = createOperationalLogger("publication.outbox", { correlationId, requestId });
    const startedAt = Date.now();
    logger.info("publication.delivery.started");
    if (isHybridOutboxPayload(claim.outbox_payload)) {
      let receipt: HybridReceipt;
      try { receipt = await deliverHybridOutbox(this.supabase, claim); }
      catch (error) {
        if (!(error instanceof SupersededHybridPublication)) {
          return this.recordRetryableFailure(claim, "HYBRID_DELIVERY_NOT_CONFIRMED");
        }
        await this.releaseSuperseded(claim, error.message);
        return { delivered: false };
      }
      const now = new Date().toISOString();
      await this.complete(claim, {
        ...hybridReceiptUpdate(receipt, now), sent_at: now,
      });
      return { delivered: true };
    }
    const parsedPayload = publicationOutboxPayloadSchema.safeParse(claim.outbox_payload);
    if (!parsedPayload.success) return this.recordRetryableFailure(claim, "INVALID_OUTBOX_PAYLOAD");
    if (hashPublicationPayload(parsedPayload.data) !== claim.outbox_payload_hash) {
      return this.recordRetryableFailure(claim, "OUTBOX_PAYLOAD_HASH_MISMATCH");
    }
    if (parsedPayload.data.course.slug !== claim.idempotency_key) {
      return this.recordRetryableFailure(claim, "OUTBOX_IDEMPOTENCY_KEY_MISMATCH");
    }
    const { data: artifact, error: artifactError } = await this.supabase.from("artifacts")
      .select("organization_id").eq("id", parsedPayload.data.source.artifact_id).single();
    if (artifactError || !artifact) return this.recordRetryableFailure(claim, "DELIVERY_ARTIFACT_UNAVAILABLE");
    if (artifact.organization_id) {
      try { await assertDeliveryPublicationReady(this.supabase, parsedPayload.data.source.artifact_id, artifact.organization_id); }
      catch { return this.recordRetryableFailure(claim, "DELIVERY_PACKAGE_NOT_READY"); }
    }

    try {
      const documentary = await assertCourseSourcePublication(this.supabase, parsedPayload.data.source.artifact_id, {
        revision: parsedPayload.data.source.source_revision, fingerprint: parsedPayload.data.source.source_fingerprint,
      });
      if (documentary) assertNoPrivateSourceReferences(parsedPayload.data);
    } catch { return this.recordRetryableFailure(claim, "DOCUMENTARY_PACKAGE_NOT_CURRENT"); }
    const inboxEnv = getSofliaInboxEnv();
    const soflia = createSupabaseClient(inboxEnv.url, inboxEnv.key, {
      global: { fetch: fetchSofliaWithDeadline },
    });
    const { error: inboxError } = await soflia.from("courseengine_inbox").upsert({
      course_slug: claim.idempotency_key,
      error_message: null,
      payload: parsedPayload.data,
      status: "pending",
      updated_at: new Date().toISOString(),
    }, { onConflict: "course_slug" });
    if (inboxError) return this.recordRetryableFailure(claim, `SOFLIA_INBOX_ERROR: ${inboxError.message}`);

    const now = new Date().toISOString();
    await this.complete(claim, {
        sent_at: now,
        soflia_response: { inbox_status: "pending", payload_hash: claim.outbox_payload_hash },
        status: "SENT",
        updated_at: now,
    });
    logger.info("publication.delivery.completed", {
      attempt: claim.publish_attempt, durationMs: Date.now() - startedAt, payloadHash: claim.outbox_payload_hash,
    });
    return { delivered: true };
  }

  private async complete(claim: PublicationOutboxRecord, fields: object) {
    const { data: completed, error: completionError } = await this.supabase
      .from("publication_requests")
      .update({
        ...fields,
        publish_heartbeat_at: null, publish_last_error: null, publish_lease_expires_at: null,
        publish_step: PUBLICATION_OUTBOX_STEP.sent,
      })
      .eq("id", claim.id)
      .eq("status", "READY")
      .eq("publish_step", PUBLICATION_OUTBOX_STEP.running)
      .eq("outbox_payload_hash", claim.outbox_payload_hash)
      .eq("publish_attempt", claim.publish_attempt)
      .select("id")
      .maybeSingle();
    if (completionError || !completed) {
      throw new Error(`PUBLICATION_LOCAL_COMMIT_FAILED: ${completionError?.message || "ownership lost"}`);
    }
  }

  private async releaseSuperseded(claim: PublicationOutboxRecord, message: string) {
    const { error } = await this.supabase.from("publication_requests").update({
      status: "DRAFT", publish_step: null, publish_heartbeat_at: null, publish_lease_expires_at: null,
      publish_last_error: message, updated_at: new Date().toISOString(),
    }).eq("id", claim.id).eq("status", "READY").eq("publish_step", "RUNNING")
      .eq("publish_attempt", claim.publish_attempt).eq("outbox_payload_hash", claim.outbox_payload_hash);
    if (error) throw new Error("No se pudo liberar el borrador con aprobación vencida.");
  }

  private async recordRetryableFailure(claim: PublicationOutboxRecord, internalError: string): Promise<never> {
    const logger = createOperationalLogger("publication.outbox", {
      correlationId: resolveCorrelationId(claim.correlation_id),
      requestId: claim.id,
    });
    logger.error("publication.delivery.retry_scheduled", new Error(internalError));
    const { error } = await this.supabase
      .from("publication_requests")
      .update({
        publish_last_error: "No se pudo depositar la publicación en Soflia; se reintentará automáticamente.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", claim.id)
      .eq("status", "READY")
      .eq("publish_attempt", claim.publish_attempt)
      .eq("outbox_payload_hash", claim.outbox_payload_hash)
      .eq("publish_step", PUBLICATION_OUTBOX_STEP.running);
    if (error) logger.error("publication.failure_state.persist_failed", error);
    throw new Error("PUBLICATION_DELIVERY_FAILED");
  }
}
