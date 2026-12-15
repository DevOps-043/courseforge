import { Readable } from "node:stream";
import { Upload } from "tus-js-client";
import type { HybridPublicationAsset } from "../contracts/hybrid-publication-preparation";

const chunkSize = 6 * 1024 * 1024;
const signedResumablePath = "/storage/v1/upload/resumable/sign";

export async function uploadHybridVideo(
  destination: URL,
  asset: HybridPublicationAsset,
  openAsset: (signal: AbortSignal) => Promise<AsyncIterable<Uint8Array>>,
) {
  const endpoint = new URL(signedResumablePath, destination.origin);
  if (/^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)) {
    endpoint.hostname = endpoint.hostname.replace(".supabase.co", ".storage.supabase.co");
  }
  const token = destination.searchParams.get("token");
  if (!token) throw new Error("La reserva no contiene un token de carga.");
  const path = destination.pathname.slice("/storage/v1/object/upload/sign/hybrid-publication-assets/".length);
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(240_000)]);
  const stream = Readable.from(await openAsset(signal), { objectMode: false });
  try {
    await new Promise<void>((resolve, reject) => {
      const failed = () => {
        signal.removeEventListener("abort", cancel);
        reject(new Error("No se completó la carga del video."));
      };
      const cancel = () => {
        void upload.abort().catch(() => undefined);
        failed();
      };
      const upload = new Upload(stream, {
        endpoint: endpoint.href, chunkSize, uploadSize: asset.bytes,
        metadata: { bucketName: "hybrid-publication-assets", objectName: path, contentType: asset.mime, cacheControl: "0" },
        headers: { "x-signature": token },
        storeFingerprintForResuming: false,
        retryDelays: [0, 1000, 3000, 5000],
        onBeforeRequest(request) {
          const url = new URL(request.getURL());
          if (url.origin !== endpoint.origin || url.username || url.password ||
              (url.pathname !== signedResumablePath && !url.pathname.startsWith(signedResumablePath + "/"))) {
            throw new Error("El destino de la carga reanudable no corresponde a Academy.");
          }
        },
        onError: failed,
        onSuccess: () => {
          signal.removeEventListener("abort", cancel);
          resolve();
        },
      });
      signal.addEventListener("abort", cancel, { once: true });
      stream.once("error", cancel);
      if (signal.aborted) failed();
      else upload.start();
    });
  } finally {
    controller.abort();
    stream.destroy();
  }
}
