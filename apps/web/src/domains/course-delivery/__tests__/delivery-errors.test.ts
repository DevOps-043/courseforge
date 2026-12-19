import { test } from "node:test";
import assert from "node:assert/strict";
import * as zod from "zod";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { DeliveryCommandError, deliverySqlError } from "../lib/delivery-sql-error";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { authorizationUnavailableResponse } from "../../../lib/server/authorization-unavailable-response";
import { TenantContextLookupError } from "../../../lib/server/tenant-context-error";
import * as apiContract from "../../../lib/server/api-contract";
import * as apiResponse from "../../../lib/server/api-response";

const ARTIFACT = "10000000-0000-4000-8000-000000000001";
// Clase real; sus dependencias de sesión no intervienen en estas pruebas.
const { DeliveryAccessError } = load<typeof import("../services/delivery-access")>("src/domains/course-delivery/services/delivery-access.ts", {
  "../../../lib/server/tenant-context": {}, "../../../lib/server/artifact-action-auth": {}, "../../../lib/pipeline-constants": {},
});

test("los códigos SQL de impartición producen mensajes específicos y un código estable", () => {
  const generationActive = deliverySqlError("APPROVE", { code: "P0001", message: "DELIVERY_GENERATION_ACTIVE" });
  assert.ok(generationActive instanceof DeliveryCommandError);
  assert.equal(generationActive.code, "DELIVERY_GENERATION_ACTIVE");
  assert.match(generationActive.message, /Reanúdala o cancélala antes de aprobar/);
  for (const code of ["DELIVERY_NOT_FOUND", "DELIVERY_REVISION_CONFLICT", "DELIVERY_SYLLABUS_CHANGED", "DELIVERY_NEXUS_CHANGED",
    "DELIVERY_MATERIALS_CHANGED", "DELIVERY_SOURCES_CHANGED", "DELIVERY_CURATION_APPROVAL_REQUIRED",
    "DELIVERY_NEXUS_MATERIALS_APPROVAL_REQUIRED", "DELIVERY_NEXUS_REQUIRED", "DELIVERY_NEXUS_APPROVAL_REQUIRED", "SOURCE_GENERATION_STALE"]) {
    const error = deliverySqlError("APPROVE", { code: "P0001", message: code });
    assert.equal(error.code, code);
    assert.doesNotMatch(error.message, /No se pudo confirmar/);
  }
  assert.equal(deliverySqlError("RESERVE", { code: "23505", message: "duplicate key value violates unique constraint" }).code, "DELIVERY_RUN_ACTIVE");
  assert.equal(deliverySqlError("RESERVE", { code: "23514", message: "violates check constraint" }).code, "DELIVERY_LIMIT_EXCEEDED");
  assert.match(deliverySqlError("SAVE", { code: "23514", message: "violates check constraint" }).message, /8 MiB/);
  assert.equal(deliverySqlError("SAVE", { code: "PGRST202", message: "Could not find the function" }).code, "DELIVERY_SCHEMA_MISSING");
  // La unicidad solo significa ejecución activa al reservar.
  assert.equal(deliverySqlError("SAVE", { code: "23505", message: "duplicate" }).code, "DELIVERY_UNEXPECTED");
});

test("un error desconocido usa el mensaje de la operación sin exponer el texto original", () => {
  const original = { code: "08006", message: "Key (title)=(Curso privado) fetch failed" };
  for (const operation of ["SAVE", "RESERVE", "APPROVE"] as const) {
    const error = deliverySqlError(operation, original);
    assert.equal(error.code, "DELIVERY_UNEXPECTED");
    assert.doesNotMatch(error.message, /privado|fetch/);
  }
  assert.deepEqual(deliveryFailureSummary(deliverySqlError("APPROVE", { message: "DELIVERY_SOURCES_CHANGED" })),
    { name: "DeliveryCommandError", code: "DELIVERY_SOURCES_CHANGED" });
});

function deliveryRoute(failure: unknown, logs: unknown[] = []) {
  return load<{ GET: (request: Request, context: object) => Promise<Response>; POST: (request: Request, context: object) => Promise<Response> }>(
    "src/app/api/artifacts/[artifactId]/delivery/route.ts", {
      "zod": zod,
      "@/domains/course-delivery/services/delivery-api": {
        deliveryCommandSchema: zod.z.object({ action: zod.z.string() }).passthrough(),
        deliverySnapshot: async () => { throw failure; },
        executeDeliveryCommand: async () => { throw failure; },
      },
      "@/domains/course-delivery/config/delivery.config": { DELIVERY_LIMITS },
      "@/lib/server/api-contract": apiContract,
      "@/lib/server/api-response": apiResponse,
      "@/lib/server/operational-logger": {
        resolveCorrelationId: () => "20000000-0000-4000-8000-000000000002",
        createOperationalLogger: () => ({ warn: (event: string, context: unknown) => { logs.push(JSON.parse(JSON.stringify({ event, context }))); }, error() {}, info() {} }),
      },
      "@/domains/course-delivery/services/delivery-access": { DeliveryAccessError },
      "@/domains/course-delivery/lib/delivery-failure-summary": { deliveryFailureSummary },
      "@/lib/server/authorization-unavailable-response": { authorizationUnavailableResponse },
    });
}
const context = { params: Promise.resolve({ artifactId: ARTIFACT }) };
const post = () => new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "APPROVE", revision: 1, operation: "PLAN" }),
});

test("la ruta de impartición responde 503 reintentable si no puede verificar la autorización", async () => {
  const logs: unknown[] = [];
  const route = deliveryRoute(new TenantContextLookupError(), logs);
  for (const response of [await route.GET(new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery`), context), await route.POST(post(), context)]) {
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "DEPENDENCY_UNAVAILABLE");
    assert.equal(body.retryable, true);
  }
  // El rechazo de autoridad no se registra como solicitud rechazada del dominio.
  assert.deepEqual(logs, []);
});

test("la ruta de impartición conserva conflictos de dominio, acceso y registra solo el código", async () => {
  const logs: Array<{ event: string; context: unknown }> = [];
  const conflict = await deliveryRoute(deliverySqlError("APPROVE", { code: "P0001", message: "DELIVERY_GENERATION_ACTIVE" }), logs).POST(post(), context);
  assert.equal(conflict.status, 409);
  assert.match((await conflict.json()).message, /Reanúdala o cancélala antes de aprobar/);
  assert.deepEqual(logs, [{ event: "solicitud_rechazada", context: { name: "DeliveryCommandError", code: "DELIVERY_GENERATION_ACTIVE" } }]);
  const forbidden = await deliveryRoute(new DeliveryAccessError("Solo revisores.", 403)).POST(post(), context);
  assert.equal(forbidden.status, 403);
});

function exportRoute(failure: unknown) {
  return load<{ GET: (request: Request, context: object) => Promise<Response> }>("src/app/api/artifacts/[artifactId]/delivery/export/route.ts", {
    "zod": zod,
    "@/domains/course-delivery/services/delivery-access": { requireDeliveryAccess: async () => { throw failure; }, DeliveryAccessError },
    "@/domains/course-delivery/services/delivery-repository": {},
    "@/domains/course-delivery/services/delivery-readiness": {},
    "@/domains/course-delivery/services/delivery-export": {},
    "@/lib/server/authorization-unavailable-response": { authorizationUnavailableResponse },
    "@/lib/server/operational-logger": { resolveCorrelationId: () => "20000000-0000-4000-8000-000000000003" },
  });
}

test("la exportación distingue indisponibilidad de autorización de un acceso denegado", async () => {
  const request = new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery/export?audience=participant`);
  const unavailable = await exportRoute(new TenantContextLookupError()).GET(request, context);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).retryable, true);
  const missing = await exportRoute(new DeliveryAccessError("Curso no encontrado para esta organización.", 404)).GET(request, context);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("Cache-Control"), "no-store");
});
