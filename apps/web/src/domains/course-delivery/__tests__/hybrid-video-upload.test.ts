import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { HYBRID_ASSET_MAX_BYTES, hybridPublicationAssetSchema } from "../../publication/contracts/hybrid-publication-preparation";
import { uploadHybridVideo } from "../../publication/lib/hybrid-video-upload.server";

test("transfiere un MP4 grande en partes y recupera la respuesta perdida por offset", { timeout: 15_000 }, async () => {
  const mib = 1024 * 1024;
  const asset = hybridPublicationAssetSchema.parse({
    id: "10000000-0000-4000-8000-000000000001", mime: "video/mp4",
    bytes: HYBRID_ASSET_MAX_BYTES + mib, sha256: "a".repeat(64),
  });
  const signedUploadPath = "/storage/v1/upload/resumable/sign";
  const uploadSessionPath = `${signedUploadPath}/sesion-de-prueba`;
  const requests: { method?: string; bytes: number; offset: number }[] = [];
  let offset = 0;
  let lostResponse = false;
  const server = createServer(async (req, res) => {
    if (req.headers["x-signature"] !== "reserva-de-prueba") {
      res.writeHead(401).end();
      return;
    }
    res.setHeader("Tus-Resumable", "1.0.0");
    if (req.method === "POST" && req.url === signedUploadPath) {
      requests.push({ method: "POST", bytes: Number(req.headers["upload-length"]), offset });
      res.writeHead(201, { Location: uploadSessionPath }).end();
      return;
    }
    if (req.url !== uploadSessionPath) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === "HEAD") {
      requests.push({ method: "HEAD", bytes: 0, offset });
      res.writeHead(200, { "Upload-Offset": offset, "Upload-Length": asset.bytes }).end();
      return;
    }
    if (req.method !== "PATCH" || Number(req.headers["upload-offset"]) !== offset) {
      res.writeHead(409).end();
      return;
    }
    let bytes = 0;
    for await (const part of req) bytes += part.byteLength;
    requests.push({ method: "PATCH", bytes, offset });
    offset += bytes;
    if (!lostResponse) {
      lostResponse = true;
      res.writeHead(500).end();
    } else {
      res.writeHead(204, { "Upload-Offset": offset }).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const destination = new URL(
      `http://127.0.0.1:${address.port}/storage/v1/object/upload/sign/hybrid-publication-assets/incoming/prueba?token=reserva-de-prueba`,
    );
    await uploadHybridVideo(destination, asset, async () => (async function* () {
      const chunk = new Uint8Array(mib);
      for (let size = 0; size < asset.bytes; size += mib) yield chunk;
    })());
    assert.equal(requests[0].bytes, asset.bytes);
    assert.equal(offset, asset.bytes);
    assert.ok(requests.some(request => request.method === "HEAD" && request.offset === 6 * mib));
    assert.deepEqual(requests.filter(request => request.method === "PATCH").map(request => request.bytes),
      [6 * mib, 6 * mib, 6 * mib, 6 * mib, 2 * mib]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
