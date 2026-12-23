import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as repository from "../services/delivery-repository";
import * as settings from "../services/delivery-settings";
import * as readiness from "../services/delivery-readiness";
import { documentFixture } from "./delivery-documents.fixture";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { DELIVERY_LIMITS } from "../config/delivery.config";

const { deliveryCommandSchema } = load<typeof import("../services/delivery-api")>("src/domains/course-delivery/services/delivery-api.ts", {
  "./delivery-access": {}, "./delivery-repository": {}, "./delivery-readiness": {}, "./delivery-commands": {}, "./delivery-settings": {},
  "../../../lib/server/background-function-client": {}, "../config/delivery-enabled": {}, "./delivery-live": {},
  "../../../lib/server/operational-logger": {}, "../lib/delivery-failure-summary": {}, "../lib/delivery-sql-error": {}, "../lib/delivery-run-status": {},
});
const { reserveDeliveryRun } = load<typeof import("../services/delivery-commands")>("src/domains/course-delivery/services/delivery-commands.ts", {
  "../../course-sources/course-source-settings": {}, "../config/delivery.config": { DELIVERY_LIMITS }, "../types/delivery.schemas": {},
  "../lib/delivery-policy": {}, "../lib/delivery-hash": {}, "./delivery-repository": repository, "./delivery-settings": settings,
  "../lib/hybrid-route": {}, "../lib/academy-scope": {}, "./academy-scope.server": {}, "./delivery-readiness": readiness,
  "../../plan/services/plan-status.service": {}, "../../materials/services/materials-qa.service": {}, "./delivery-live-payload": {}, "../lib/delivery-sql-error": {},
}, { structuredClone });

test("la iteración exige una sesión identificada e indicaciones acotadas", () => {
  const { id } = documentFixture();
  const command = { action: "ITERATE_SLIDES", revision: 2, sessionId: id, instructions: "  Mejora los ejemplos.  " };
  assert.equal(deliveryCommandSchema.parse(command).action, "ITERATE_SLIDES");
  for (const instructions of ["", "  ", "x".repeat(2001)]) {
    assert.equal(deliveryCommandSchema.safeParse({ ...command, instructions }).success, false);
  }
  assert.equal(deliveryCommandSchema.safeParse({ ...command, slides: ["contenido del cliente"] }).success, false);
});

test("reserva únicamente la sesión elegida y conserva los materiales previos", async t => {
  const { workspace, context, id, session, material } = documentFixture();
  const other = "10000000-0000-4000-8000-000000000002";
  workspace.document.agenda.push({ ...session, id: other });
  workspace.document.materials[other] = structuredClone(material);
  const before = structuredClone(workspace.document);
  t.mock.method(repository, "readDeliveryContext", async () => context);
  t.mock.method(readiness, "deliveryReadiness", () => ({ planReady: true } as ReturnType<typeof readiness.deliveryReadiness>));
  t.mock.method(settings, "resolveDeliverySettings", async () => ({}) as Awaited<ReturnType<typeof settings.resolveDeliverySettings>>);
  let reservations = 0;
  const admin = { async rpc(name: string, payload: Record<string, unknown>) {
    reservations++;
    assert.equal(name, "reserve_course_delivery_run");
    assert.equal(payload.p_operation, "MATERIALS");
    // El arnés usa otro realm; comprobamos el JSON que recibirá la RPC.
    assert.deepEqual(JSON.parse(JSON.stringify(payload.p_units)), [{ id, ready: false }, { id: other, ready: true }]);
    assert.deepEqual((payload.p_snapshot as { slideIteration: unknown }).slideIteration,
      { sessionId: id, instructions: "Desarrolla los criterios." });
    return { data: "run", error: null };
  } } as unknown as SupabaseClient;
  assert.equal(await reserveDeliveryRun(admin, workspace, "MATERIALS", [], { sessionId: id, instructions: "Desarrolla los criterios." }), "run");
  assert.deepEqual(workspace.document, before);
  await assert.rejects(reserveDeliveryRun(admin, workspace, "MATERIALS", [], {
    sessionId: "10000000-0000-4000-8000-000000000099", instructions: "Ajena",
  }), /no tiene diapositivas/);
  assert.equal(reservations, 1);
});
