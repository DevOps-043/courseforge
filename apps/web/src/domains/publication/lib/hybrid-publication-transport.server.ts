import { createHmac } from "node:crypto";
import { z } from "zod";
import { getOptionalServerEnvValue } from "../../../lib/server/env";
import { HYBRID_PUBLICATION_VERSION } from "../contracts/hybrid-publication-route";
import type { HybridPublicationPackage } from "../contracts/hybrid-publication-package";
import { HYBRID_ASSET_MAX_BYTES, type HybridPublicationAsset } from "../contracts/hybrid-publication-preparation";
import { uploadHybridVideo } from "./hybrid-video-upload.server";

const capabilitiesSchema = z.object({
  version: z.literal(HYBRID_PUBLICATION_VERSION),
  instructor_id: z.uuid(),
  max_video_bytes: z.number().int().positive().optional(),
  course_thumbnail: z.literal(true).optional(),
}).strict();
const capabilityRequestSchema = z.object({
  actor_id: z.uuid(),
  organization_id: z.uuid(),
  organization_slug: z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  instructor_email: z.string().trim().toLowerCase().max(254).email(),
  large_video: z.literal(true).optional(),
  course_thumbnail: z.literal(true).optional(),
}).strict();

type TransportOptions = { base?: string; key?: string; storageBase?: string; fetch?: typeof fetch; timeoutMs?: number };

export class HybridPublicationHttpError extends Error {
  constructor(message: string, readonly status: number, readonly publicationMissing = false) { super(message); }
}

export function hybridCapabilityInput(tenant: {
  userId: string;
  organizationId: string;
  organizationSlug: string;
}, instructorEmail: string) {
  return {
    actor_id: tenant.userId,
    organization_id: tenant.organizationId,
    organization_slug: tenant.organizationSlug,
    instructor_email: instructorEmail,
  };
}

async function signedRequest<T extends { type: string }>(payload: T, options: TransportOptions): Promise<unknown> {
  const base = options.base ?? getOptionalServerEnvValue("SOFLIA_API_URL");
  const key = options.key ?? getOptionalServerEnvValue("SOFLIA_API_KEY");
  if (typeof base !== "string" || typeof key !== "string" || !key) {
    throw new Error("Configura la conexión de servidor con Academy para la publicación híbrida.");
  }
  const endpoint = new URL("/api/internal/jobs/hybrid-publication", base);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.port) {
    throw new Error("La conexión híbrida requiere un origen HTTPS de Academy.");
  }

  const body = JSON.stringify(payload);
  const timestamp = String(Date.now());
  const signature = createHmac("sha256", key).update(`hybrid-publication:v2:${timestamp}:${body}`).digest("hex");
  const response = await (options.fetch ?? fetch)(endpoint, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    headers: { "Content-Type": "application/json", "X-Soflia-Timestamp": timestamp, "X-Soflia-Signature": `v2=${signature}` },
    body,
  });
  if (!response.ok) {
    const absent = response.status === 404 && response.headers.get("content-type")?.startsWith("application/json");
    const errorBody = absent ? await readResponse(response).catch(() => null) : null;
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 403) {
      throw new HybridPublicationHttpError("Academy rechazó el acceso. Verifica el vínculo entre organizaciones, que sus slugs coincidan y que tu cuenta tenga una membresía activa de administrador o propietario en Academy.", response.status);
    }
    if (payload.type === "capabilities" && response.status === 409) {
      throw new HybridPublicationHttpError("El instructor seleccionado no está habilitado en Academy para esta organización.", response.status);
    }
    if (payload.type === "capabilities" && "large_video" in payload &&
        (response.status === 400 || response.status === 503)) {
      throw new Error("Academy no confirmó que admite publicaciones con archivos grandes.");
    }
    const missing = z.object({ error: z.literal("HYBRID_PUBLICATION_NOT_FOUND") }).safeParse(errorBody).success;
    throw new HybridPublicationHttpError(`Academy no confirmó la operación híbrida (${response.status}).`, response.status, missing);
  }
  return readResponse(response);
}

async function readResponse(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Academy no devolvió su capacidad de publicación.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      bytes += part.value.byteLength;
      if (bytes > 4096) throw new Error("Academy devolvió una respuesta híbrida demasiado grande.");
      chunks.push(part.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function negotiateHybridPublication(
  input: z.input<typeof capabilityRequestSchema>,
  options: TransportOptions = {},
) {
  const request = { type: "capabilities", ...capabilityRequestSchema.parse(input) };
  const result = await signedRequest(request, options).catch((error: unknown) => {
    if (input.course_thumbnail && error instanceof HybridPublicationHttpError &&
        [400, 422, 503].includes(error.status)) {
      throw new Error("Academy todavía no puede recibir la portada de este taller.");
    }
    throw error;
  });
  const capabilities = capabilitiesSchema.parse(result);
  if (input.course_thumbnail && !capabilities.course_thumbnail) {
    throw new Error("Academy todavía no puede recibir la portada de este taller.");
  }
  return capabilities;
}

export const hybridReceiptSchema = z.object({
  publication_id: z.uuid(), revision: z.number().int().positive(),
  status: z.enum(["RECEIVED", "APPROVED", "REJECTED"]),
}).strict();
export type HybridReceipt = z.infer<typeof hybridReceiptSchema>;
type Source = HybridPublicationPackage["source"];

function verifyReceipt(value: unknown, source: Source) {
  const receipt = hybridReceiptSchema.parse(value);
  if (receipt.publication_id !== source.publication_id || receipt.revision !== source.revision) {
    throw new Error("Academy confirmó otra publicación o revisión.");
  }
  return receipt;
}

const reserveSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("VERIFIED"), asset_id: z.uuid() }).strict(),
  z.object({ status: z.literal("UPLOADED"), asset_id: z.uuid() }).strict(),
  z.object({ status: z.literal("RESERVED"), asset_id: z.uuid(), upload_url: z.string() }).strict(),
]);
const verifiedSchema = z.object({ status: z.literal("VERIFIED"), asset_id: z.uuid() }).strict();

function validateUploadUrl(address: string, source: Source, asset: HybridPublicationAsset, storageBase?: string) {
  const origin = storageBase ?? getOptionalServerEnvValue("SOFLIA_INBOX_SUPABASE_URL");
  if (typeof origin !== "string") throw new Error("Configura el origen de Storage de SofLIA.");
  const url = new URL(address);
  const expected = [
    "/storage/v1/object/upload/sign/hybrid-publication-assets/incoming",
    source.organization_id, source.artifact_id, source.publication_id, asset.id, asset.sha256,
  ].join("/");
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
    url.origin !== new URL(origin).origin || url.pathname !== expected ||
    !url.searchParams.get("token") || [...url.searchParams.keys()].length !== 1) {
    throw new Error("Academy emitió una URL de carga incompatible con el archivo reservado.");
  }
  return url;
}

export async function transferHybridPublication(input: {
  publication: HybridPublicationPackage;
  actorId: string;
  readAsset: (asset: HybridPublicationAsset) => Promise<Uint8Array<ArrayBuffer>>;
  openAsset?: (asset: HybridPublicationAsset, signal: AbortSignal) => Promise<AsyncIterable<Uint8Array>>;
  renewLease: () => Promise<void>;
}, options: TransportOptions = {}) {
  const { publication, actorId, readAsset, renewLease } = input;
  const source = publication.source;
  for (const asset of publication.assets) {
    await renewLease();
    const request = { actor_id: actorId, source, asset };
    const reservation = reserveSchema.parse(await signedRequest({ ...request, type: "reserve_asset" }, options));
    if (reservation.asset_id !== asset.id) throw new Error("Academy reservó otro archivo.");
    if (reservation.status === "VERIFIED") continue;
    if (reservation.status === "RESERVED") {
      const destination = validateUploadUrl(reservation.upload_url, source, asset, options.storageBase);
      const openAsset = input.openAsset;
      if (asset.bytes > HYBRID_ASSET_MAX_BYTES) {
        if (!openAsset) throw new Error("La ejecución requiere lectura en flujo para este video.");
        try {
          await uploadHybridVideo(destination, asset, signal => openAsset(asset, signal));
        } catch {
          // Academy comprueba si la carga se completó antes de perder la respuesta.
        }
      } else {
        const bytes = await readAsset(asset);
        try {
          const upload = await (options.fetch ?? fetch)(destination, {
            method: "PUT", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000),
            headers: { "Content-Type": asset.mime, "Cache-Control": "max-age=0", "x-upsert": "false" }, body: bytes,
          });
          await upload.body?.cancel();
        } catch {
          // Academy verifica la custodia antes de avanzar si la respuesta se pierde.
        }
      }
    }
    await renewLease();
    const confirmed = verifiedSchema.parse(await signedRequest({ ...request, type: "confirm_asset" },
      asset.bytes > HYBRID_ASSET_MAX_BYTES ? { ...options, timeoutMs: 60_000 } : options));
    if (confirmed.asset_id !== asset.id) throw new Error("Academy confirmó otro archivo.");
  }
  await renewLease();
  const receipt = await signedRequest({ type: "receive", actor_id: actorId, publication }, options);
  return verifyReceipt(receipt, source);
}

export async function queryHybridPublicationStatus(source: Source, actorId: string, options: TransportOptions = {}) {
  const request = { type: "status", actor_id: actorId, source };
  return verifyReceipt(await signedRequest(request, options), source);
}
