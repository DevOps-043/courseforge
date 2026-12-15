import assert from "node:assert/strict";
import { test } from "node:test";
import type { HandlerEvent } from "@netlify/functions";
import { createVideoIntegrityHandler } from "../netlify/functions/video-integrity-background";
import { createVideoIntegrityReconciler } from "../netlify/functions/video-integrity-reconcile";

const event = (httpMethod = "POST", headers: Record<string, string> = {}) => ({ httpMethod, headers }) as HandlerEvent;

test("el evento programado de Netlify despacha con next_run sin método ni cabecera HTTP", async () => {
  let dispatched = 0;
  const run = createVideoIntegrityReconciler({
    enabled: () => true,
    dispatch: async () => { dispatched++; return true; },
    failed: () => assert.fail("El evento de Netlify no debe rechazarse"),
  });
  const scheduled = { body: JSON.stringify({ next_run: "2026-12-13T00:00:00.000Z" }) };
  const response = await run(scheduled);
  assert.equal(response.statusCode, 200);
  assert.equal(dispatched, 1);
});

test("el despachador valida el evento programado y la habilitación antes de iniciar trabajo", async () => {
  let enabled = true, calls = 0, failures = 0;
  let accepted = true;
  const run = createVideoIntegrityReconciler({
    enabled: () => enabled,
    dispatch: async () => { calls++; return accepted; },
    failed: () => { failures++; },
  });
  const scheduled = { body: JSON.stringify({ next_run: "2026-12-13T00:00:00Z" }) };
  for (const body of [undefined, null, "{", "{}", '{"next_run":"inválido"}', '{"next_run":1}']) {
    assert.equal((await run({ body })).statusCode, 400);
  }
  // Una cabecera con apariencia de schedule no sustituye el cuerpo del evento.
  assert.equal((await run(event("POST", { "x-nf-event": "schedule" }))).statusCode, 400);
  enabled = false;
  assert.equal(JSON.parse((await run(scheduled)).body!).status, "DISABLED");
  assert.equal(calls, 0);
  enabled = true;
  assert.equal(JSON.parse((await run(scheduled)).body!).status, "DISPATCHED");
  assert.equal(calls, 1);
  accepted = false;
  assert.equal((await run(scheduled)).statusCode, 503);
  assert.equal(failures, 1);
});

test("el background conserva el rechazo del guard de firma y nonce y valida el payload antes del claim", async () => {
  let calls = 0;
  const dependencies = {
    enabled: () => true,
    parse: async () => ({ type: "video-integrity" }),
    process: async () => { calls++; return { status: "IDLE" as const }; },
    completed: () => undefined,
    failed: () => undefined,
  };
  const guarded = createVideoIntegrityHandler({ ...dependencies, parse: async () => { throw new Error("Firma o nonce inválido"); } });
  assert.equal((await guarded(event())).statusCode, 401);
  assert.equal((await guarded(event("GET"))).statusCode, 405);
  const invalid = createVideoIntegrityHandler({ ...dependencies, parse: async () => ({ type: "otro" }) });
  assert.equal((await invalid(event())).statusCode, 400);
  const disabled = createVideoIntegrityHandler({ ...dependencies, enabled: () => false });
  assert.equal(JSON.parse((await disabled(event())).body!).status, "DISABLED");
  assert.equal(calls, 0);
});

test("el background procesa un claim acotado, observa el resultado y oculta excepciones", async () => {
  let calls = 0, completed = 0;
  const codes: string[] = [];
  let fail = false;
  const run = createVideoIntegrityHandler({
    enabled: () => true, parse: async () => ({ type: "video-integrity" }),
    process: async signal => {
      assert.ok(signal instanceof AbortSignal);
      assert.equal(signal.aborted, false);
      calls++;
      if (fail) throw new Error("URL firmada y credencial que no deben salir");
      return { status: "SUCCEEDED", jobId: "job", requestId: "request", attempt: 1, errorCode: null } as const;
    },
    completed: result => { assert.equal(result.status, "SUCCEEDED"); completed++; },
    failed: code => { codes.push(code); },
  });
  const response = await run(event());
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body!).status, "SUCCEEDED");
  assert.equal(calls, 1);
  assert.equal(completed, 1);
  fail = true;
  const failed = await run(event());
  assert.equal(failed.statusCode, 500);
  assert.ok(!failed.body!.includes("credencial"));
  assert.deepEqual(codes, ["VIDEO_INTEGRITY_WORKER_FAILED"]);
});
