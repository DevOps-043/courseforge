import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicationDraftData } from "./types/publication.types";
import type { PublicationDraftSnapshot } from "./publication-data.server";

export async function savePublicationDraft(admin: SupabaseClient, artifactId: string, organizationId: string, draft: PublicationDraftData) {
  const { data, error } = await admin.rpc("save_publication_draft", {
    p_artifact_id: artifactId, p_organization_id: organizationId, p_draft: draft,
  });
  if (error) throw new Error("No se pudo guardar el borrador de publicación.");
  if (data === "SAVED" || data === "NOT_FOUND" || data === "IN_PROGRESS" || data === "RECEIVED") return data;
  throw new Error("No se pudo confirmar el guardado del borrador.");
}

export async function reservePublicationOutbox(admin: SupabaseClient, input: {
  artifactId: string;
  organizationId: string;
  request: Pick<PublicationDraftSnapshot, "id" | "draft_revision" | "hybrid_publication_revision" | "updated_at">;
  hybrid: boolean;
  payload: unknown;
  payloadHash: string;
  idempotencyKey: string;
  correlationId: string;
}) {
  const { data, error } = await admin.rpc("reserve_publication_outbox", {
    p_artifact_id: input.artifactId, p_organization_id: input.organizationId,
    p_request_id: input.request.id, p_draft_revision: input.request.draft_revision,
    p_hybrid_revision: input.hybrid ? input.request.hybrid_publication_revision : null,
    p_observed_at: input.request.updated_at, p_payload: input.payload,
    p_payload_hash: input.payloadHash, p_idempotency_key: input.idempotencyKey,
    p_correlation_id: input.correlationId,
  });
  if (error) throw new Error("No se pudo reservar la publicación.");
  if (data === "QUEUED" || data === "ALREADY_QUEUED" || data === "STALE" || data === "NOT_FOUND") return data;
  throw new Error("No se pudo confirmar la reserva de publicación.");
}
