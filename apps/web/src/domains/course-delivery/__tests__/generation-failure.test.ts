import { test } from "node:test";
import assert from "node:assert/strict";
import { DELIVERY_LIMITS, deliveryGenerationTimeout, deliveryUnitBudget } from "../config/delivery.config";
import { deliveryGenerationFailure, providerAccessFailure } from "../lib/delivery-generation-failure";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { materialGenerationError } from "../../../lib/material-generation-error";
import { sourceGroundingFailure } from "../../course-sources/course-source-error";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";

import { shouldDispatchBackgroundInProcess } from "../../../lib/server/background-request-environment";
const dispatchEnvironment = { "../../src/lib/server/background-request-environment": { shouldDispatchBackgroundInProcess } };

const silentLogger = { "../../src/lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) } };

test("ambos flujos conservan los cuatro motivos específicos sin exponer citas ni el mensaje privado", () => {
  for (const reason of ["UNSUPPORTED_OUTPUT", "SOURCE_NOT_IN_CONTEXT", "QUOTE_NOT_IN_SOURCE", "CLAIM_NOT_IN_OUTPUT"]) {
    const error = { status: 409, groundingReason: reason, message: "cita privada" };
    for (const diagnostic of [sourceGroundingFailure(error), materialGenerationError(error, "GROUNDING"), deliveryGenerationFailure(error, "GROUNDING", 180_000)]) {
      assert.equal(diagnostic.code, reason);
      assert.doesNotMatch(diagnostic.message, /cita privada|GROUNDING_REJECTED|GROUNDING_FAILED/);
    }
  }
  assert.equal(materialGenerationError({ groundingReason: "cita privada" }, "GROUNDING").code, "GROUNDING_UNAVAILABLE");
});

test("Materiales tiene presupuesto propio y el respaldo cabe dentro de la ejecución", () => {
  assert.equal(deliveryGenerationTimeout("MATERIALS"), 180_000);
  assert.equal(deliveryGenerationTimeout("PLAN"), 90_000);
  assert.equal(deliveryGenerationTimeout("AGENDA"), 90_000);
  assert.equal(deliveryUnitBudget("MATERIALS", true), 495_000);
  assert.ok(deliveryUnitBudget("MATERIALS", true) < DELIVERY_LIMITS.runBudgetMs);
  assert.equal(deliveryUnitBudget("MATERIALS", false), 315_000);
});

test("el diagnóstico diferencia timeout de generación y de auditoría sin divulgar contenido", () => {
  const failure = new DOMException("prompt privado", "TimeoutError");
  const generation = deliveryGenerationFailure(failure, "GENERATION", 180_000);
  assert.equal(generation.code, "TIMEOUT");
  assert.match(generation.message, /180 segundos/);
  assert.doesNotMatch(generation.message, /prompt privado/);
  const grounding = deliveryGenerationFailure(failure, "GROUNDING", 180_000);
  assert.match(grounding.message, /Comprobación de respaldo/);
  assert.doesNotMatch(grounding.message, /180 segundos/);
});

test("el diagnóstico conserva las categorías de validación, contexto y proveedor", () => {
  assert.equal(deliveryGenerationFailure({ name: "ZodError" }, "VALIDATION", 180_000).code, "INVALID_OUTPUT");
  assert.equal(deliveryGenerationFailure({ status: 413 }, "PREPARATION", 180_000).code, "CONTEXT_BUDGET");
  assert.equal(deliveryGenerationFailure({ statusCode: 429 }, "GENERATION", 180_000).code, "PROVIDER_LIMIT");
  assert.equal(deliveryGenerationFailure({ statusCode: 403 }, "GENERATION", 180_000).code, "PROVIDER_CONFIGURATION");
});

test("el handler informa el resultado del worker y vuelve a despachar los reintentos en cola", async () => {
  for (const local of [false, true]) for (const status of ["FAILED", "COMPLETED", "PAUSED", "NOT_CLAIMED", "QUEUED"]) {
    const dispatched: unknown[] = [];
    const { handler } = load<{ handler: (event: { httpMethod: string }) => Promise<{ statusCode: number; body: string }> }>("netlify/functions/course-delivery-background.ts", {
      ...dispatchEnvironment,
      "./shared/http": {
        parseVerifiedBackgroundBody: async () => ({ runId: "10000000-0000-4000-8000-000000000001" }),
        jsonResponse: (body: unknown, statusCode = 200) => ({ statusCode, body: JSON.stringify(body) }),
      },
      "./shared/bootstrap": { createServiceRoleClient: () => ({}) },
      "../../src/lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (name: string, payload: { runId: string; remaining: string[] }, options: { localHandlerLoader?: () => Promise<{ handler: unknown }> }) => {
        dispatched.push({ name, runId: payload.runId, remaining: payload.remaining, handler: (await options.localHandlerLoader?.())?.handler });
      } },
      "../../src/domains/course-delivery/services/delivery-generation": {
        executeDeliveryRun: async () => ({ status, runId: "run", remaining: ["cuarta"] }),
      },
      "../../src/domains/course-delivery/lib/delivery-failure-summary": { deliveryFailureSummary },
      ...silentLogger,
    }, { process: { env: local ? { NODE_ENV: "development" } : {} } });
    const response = await handler({ httpMethod: "POST" });
    assert.equal(response.statusCode, status === "FAILED" ? 503 : 200);
    assert.equal(JSON.parse(response.body).success, status !== "FAILED");
    assert.deepEqual(dispatched, status === "QUEUED" ? [{ name: "course-delivery-background", runId: "run", remaining: ["cuarta"], handler: local ? handler : undefined }] : []);
  }
});

test("el resumen de fallo conserva códigos y omite mensajes libres", () => {
  assert.deepEqual(deliveryFailureSummary(new Error("DELIVERY_STALE_RUN")), { name: "Error", reason: "DELIVERY_STALE_RUN" });
  assert.deepEqual(deliveryFailureSummary({ name: "PostgrestError", code: "P0001", message: "Key (title)=(Curso privado) already exists", details: "fila privada" }),
    { name: "PostgrestError", code: "P0001" });
  assert.deepEqual(deliveryFailureSummary("texto"), { name: "Error" });
  assert.deepEqual(deliveryFailureSummary({ code: "código con espacios", message: "no es código" }), { name: "Error" });
});

test("el handler registra el fallo de ejecución y de redespacho con runId y sin contenido privado", async () => {
  const runId = "10000000-0000-4000-8000-000000000001";
  for (const scenario of ["ejecucion", "redespacho"] as const) {
    const records: Array<{ component: string; base: Record<string, unknown>; event: string; error: unknown; context: Record<string, unknown> }> = [];
    const { handler } = load<{ handler: (event: { httpMethod: string }) => Promise<{ statusCode: number; body: string }> }>("netlify/functions/course-delivery-background.ts", {
      ...dispatchEnvironment,
      "./shared/http": {
        parseVerifiedBackgroundBody: async () => ({ runId }),
        jsonResponse: (body: unknown, statusCode = 200) => ({ statusCode, body: JSON.stringify(body) }),
      },
      "./shared/bootstrap": { createServiceRoleClient: () => ({}) },
      "../../src/lib/server/background-function-client": { dispatchBackgroundFunctionJson: async () => { throw new Error("fetch failed: https://interno.example/privado"); } },
      "../../src/domains/course-delivery/services/delivery-generation": {
        executeDeliveryRun: async () => {
          if (scenario === "redespacho") return { status: "QUEUED", runId };
          throw Object.assign(new Error("valor privado del curso"), { name: "PostgrestError", code: "P0001" });
        },
      },
      "../../src/domains/course-delivery/lib/delivery-failure-summary": { deliveryFailureSummary },
      "../../src/lib/server/operational-logger": { createOperationalLogger: (component: string, base: Record<string, unknown>) => ({
        error: (event: string, error: unknown, context: Record<string, unknown> = {}) => { records.push({ component, base, event, error, context }); },
        info() {}, warn() {},
      }) },
    }, { process: { env: { NETLIFY: "true" } } });
    const response = await handler({ httpMethod: "POST" });
    assert.equal(response.statusCode, 503);
    const logged = JSON.parse(JSON.stringify(records)) as typeof records;
    assert.equal(logged.length, 1);
    assert.equal(logged[0].component, "imparticion.job");
    assert.deepEqual(logged[0].base, { runId });
    assert.equal(logged[0].event, scenario === "redespacho" ? "redespacho_fallido" : "ejecucion_fallida");
    assert.deepEqual(logged[0].context, { etapa: scenario });
    assert.deepEqual(logged[0].error, scenario === "redespacho" ? { name: "Error" } : { name: "PostgrestError", code: "P0001" });
    assert.doesNotMatch(JSON.stringify(logged) + response.body, /privado|interno\.example/);
  }
});

test("distingue credencial ausente, rechazada y modelo sin permiso", () => {
  const missing = deliveryGenerationFailure(new Error("Missing environment variable: OPENAI_API_KEY"), "GENERATION", 1000);
  assert.equal(missing.code, "PROVIDER_CONFIGURATION");
  assert.match(missing.message, /Falta configurar/);
  assert.match(providerAccessFailure({ status: 401 }) || "", /rechazó/);
  assert.match(providerAccessFailure({ code: "invalid_api_key" }) || "", /rechazó/);
  for (const status of [403, 404, 429, 500]) assert.equal(providerAccessFailure({ status }), undefined);
});
