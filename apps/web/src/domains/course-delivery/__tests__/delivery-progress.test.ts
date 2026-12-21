import assert from "node:assert/strict";
import { test } from "node:test";
import * as zod from "zod";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as sqlErrors from "../lib/delivery-sql-error";
import * as runStatus from "../lib/delivery-run-status";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import { DELIVERY_READ_ERROR, deliveryProgressNeedsReload, interpretDeliveryRead, isDeliveryProgressFor } from "../lib/delivery-progress";
import { readDeliveryRevision } from "../services/delivery-repository";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { authorizationUnavailableResponse } from "../../../lib/server/authorization-unavailable-response";
import { TenantContextLookupError } from "../../../lib/server/tenant-context-error";
import * as apiContract from "../../../lib/server/api-contract";
import * as apiResponse from "../../../lib/server/api-response";
import { documentFixture } from "./delivery-documents.fixture";

const ARTIFACT = "10000000-0000-4000-8000-000000000001";
const ORGANIZATION = "30000000-0000-4000-8000-000000000003";
const RUN = "40000000-0000-4000-8000-000000000004";
const running = { id: RUN, status: "RUNNING", expected_revision: 4 };

test("la regla de recarga solo pide el snapshot completo si cambia el contenido o la ejecución", () => {
  const current = { revision: 4, run: running };
  assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: { ...running } }), false);
  assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: { ...running, status: "QUEUED" } }), false);
  assert.equal(deliveryProgressNeedsReload(current, { revision: 5, run: { ...running, expected_revision: 5 } }), true, "unidad confirmada");
  assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: { ...running, id: "otra" } }), true, "otra ejecución");
  assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: null }), true, "sin ejecución");
  for (const status of ["COMPLETED", "FAILED", "PAUSED", "CANCELLED"]) {
    assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: { ...running, status } }), true, status);
  }
  // Una unidad confirmada entre la lectura de la revisión y la de la ejecución.
  assert.equal(deliveryProgressNeedsReload(current, { revision: 4, run: { ...running, expected_revision: 5 } }), true, "carrera");
});

test("el cliente solo acepta la vista de progreso del curso activo", () => {
  assert.equal(isDeliveryProgressFor({ view: "progress", artifactId: ARTIFACT, revision: 1, run: null }, ARTIFACT), true);
  assert.equal(isDeliveryProgressFor({ view: "progress", artifactId: "otro", revision: 1, run: null }, ARTIFACT), false);
  // Respuesta completa de un servidor anterior: no se interpreta como progreso.
  assert.equal(isDeliveryProgressFor({ workspace: { artifact_id: ARTIFACT, revision: 1 }, run: null }, ARTIFACT), false);
  assert.equal(isDeliveryProgressFor(null, ARTIFACT), false);
});

type Call = { table: string; select: string; filters: Array<[string, unknown]> };
function progressService(input: { revision: number; mode: string | null; run?: object | null; access?: () => Promise<never> }) {
  const calls: Call[] = [];
  const revisionReads: Array<[string, string]> = [];
  const admin = {
    from(table: string) {
      const call: Call = { table, select: "", filters: [] };
      calls.push(call);
      const query = {
        select(fields: string) { call.select = fields; return query; },
        eq(column: string, value: unknown) { call.filters.push([column, value]); return query; },
        order() { return query; }, limit() { return query; },
        async maybeSingle() { return { data: input.run ?? null, error: null }; },
      };
      return query;
    },
  };
  const forbidden = async () => { throw new Error("La vista de progreso no debe leer el documento ni el contexto."); };
  const service = load<typeof import("../services/delivery-api")>("src/domains/course-delivery/services/delivery-api.ts", {
    "./delivery-access": { requireDeliveryAccess: input.access || (async () => ({ tenant: { organizationId: ORGANIZATION }, admin })) },
    "./delivery-repository": {
      readDeliveryWorkspace: forbidden, readDeliveryContext: forbidden,
      readDeliveryRevision: async (_admin: unknown, artifactId: string, organizationId: string) => {
        revisionReads.push([artifactId, organizationId]);
        return { revision: input.revision, mode: input.mode };
      },
    },
    "./delivery-readiness": { deliveryReadiness: forbidden }, "./delivery-settings": { resolveDeliverySettings: forbidden },
    "./delivery-commands": {}, "./delivery-live": {}, "../../../lib/server/background-function-client": {},
    "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) },
    "../lib/delivery-failure-summary": { deliveryFailureSummary }, "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
    "../config/delivery-enabled": { deliveryEnabled: () => true },
  });
  return { service, calls, revisionReads };
}

test("la vista de progreso devuelve revisión y ejecución filtradas por curso y organización", async () => {
  const { service, calls, revisionReads } = progressService({ revision: 4, mode: "SYNCHRONOUS", run: running });
  const progress = JSON.parse(JSON.stringify(await service.deliveryProgress(ARTIFACT)));
  assert.deepEqual(progress, { view: "progress", artifactId: ARTIFACT, revision: 4, run: running });
  assert.deepEqual(revisionReads, [[ARTIFACT, ORGANIZATION]]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].table, "course_delivery_runs");
  assert.doesNotMatch(calls[0].select, /snapshot|document/);
  assert.match(calls[0].select, /expected_revision/);
  assert.deepEqual(calls[0].filters, [["artifact_id", ARTIFACT], ["organization_id", ORGANIZATION]]);
});

test("la vista de progreso no consulta ejecuciones sin revisión ni en modalidad NEXUS", async () => {
  for (const input of [{ revision: 0, mode: null }, { revision: 3, mode: "NEXUS" }]) {
    const { service, calls } = progressService({ ...input, run: running });
    const progress = await service.deliveryProgress(ARTIFACT);
    assert.equal(progress.run, null);
    assert.equal(calls.length, 0);
  }
});

test("la vista de progreso exige la autorización del curso antes de leer", async () => {
  const denied = Object.assign(new Error("Curso no encontrado para esta organización."), { status: 404 });
  const { service, calls, revisionReads } = progressService({ revision: 4, mode: "SYNCHRONOUS", run: running, access: async () => { throw denied; } });
  await assert.rejects(service.deliveryProgress(ARTIFACT), denied);
  assert.equal(calls.length, 0);
  assert.equal(revisionReads.length, 0);
});

test("la revisión se lee por proyección sin el documento y con la compatibilidad previa a la migración", async () => {
  const environment = process.env.SYNCHRONOUS_COURSES_ENABLED;
  let selected = "";
  const filters: Array<[string, unknown]> = [];
  let result: { data: unknown; error: { code: string } | null } = { data: { revision: 7, mode: "SYNCHRONOUS" }, error: null };
  const query = {
    select(fields: string) { selected = fields; return query; },
    eq(column: string, value: unknown) { filters.push([column, value]); return query; },
    async maybeSingle() { return result; },
  };
  const admin = { from: (table: string) => { assert.equal(table, "course_delivery_workspaces"); return query; } } as never;
  try {
    process.env.SYNCHRONOUS_COURSES_ENABLED = "true";
    assert.deepEqual(await readDeliveryRevision(admin, ARTIFACT, ORGANIZATION), { revision: 7, mode: "SYNCHRONOUS" });
    assert.equal(selected, "revision,mode:document->config->>mode");
    assert.deepEqual(filters, [["artifact_id", ARTIFACT], ["organization_id", ORGANIZATION]]);
    result = { data: null, error: null };
    assert.deepEqual(await readDeliveryRevision(admin, ARTIFACT, ORGANIZATION), { revision: 0, mode: null });
    result = { data: null, error: { code: "42P01" } };
    await assert.rejects(readDeliveryRevision(admin, ARTIFACT, ORGANIZATION), /No se pudo leer la configuración/);
    delete process.env.SYNCHRONOUS_COURSES_ENABLED;
    assert.deepEqual(await readDeliveryRevision(admin, ARTIFACT, ORGANIZATION), { revision: 0, mode: null });
  } finally {
    if (environment === undefined) delete process.env.SYNCHRONOUS_COURSES_ENABLED;
    else process.env.SYNCHRONOUS_COURSES_ENABLED = environment;
  }
});

// Clase real; sus dependencias de sesión no intervienen en estas pruebas.
const { DeliveryAccessError } = load<typeof import("../services/delivery-access")>("src/domains/course-delivery/services/delivery-access.ts", {
  "../../../lib/server/tenant-context": {}, "../../../lib/server/artifact-action-auth": {}, "../../../lib/pipeline-constants": {},
});
function deliveryRoute(handlers: { progress?: () => Promise<object>; snapshot?: (artifactId: string, includeSettings: boolean) => Promise<object> }) {
  const unexpected = async () => { throw new Error("Lectura inesperada."); };
  return load<{ GET: (request: Request, context: object) => Promise<Response> }>("src/app/api/artifacts/[artifactId]/delivery/route.ts", {
    "zod": zod,
    "@/domains/course-delivery/services/delivery-api": {
      deliveryCommandSchema: zod.z.object({ action: zod.z.string() }).passthrough(),
      deliveryProgress: handlers.progress || unexpected,
      deliverySnapshot: handlers.snapshot || unexpected,
      executeDeliveryCommand: unexpected,
    },
    "@/domains/course-delivery/config/delivery.config": { DELIVERY_LIMITS },
    "@/lib/server/api-contract": apiContract,
    "@/lib/server/api-response": apiResponse,
    "@/lib/server/operational-logger": {
      resolveCorrelationId: () => "20000000-0000-4000-8000-000000000002",
      createOperationalLogger: () => ({ warn() {}, error() {}, info() {} }),
    },
    "@/domains/course-delivery/services/delivery-access": { DeliveryAccessError },
    "@/domains/course-delivery/lib/delivery-failure-summary": { deliveryFailureSummary },
    "@/lib/server/authorization-unavailable-response": { authorizationUnavailableResponse },
  });
}
const context = { params: Promise.resolve({ artifactId: ARTIFACT }) };
const get = (query = "") => new Request(`https://engine.test/api/artifacts/${ARTIFACT}/delivery${query}`);

test("la ruta atiende view=progress con no-store y conserva progress=1 para clientes anteriores", async () => {
  const progress = await deliveryRoute({ progress: async () => ({ view: "progress", artifactId: ARTIFACT, revision: 4, run: running }) }).GET(get("?view=progress"), context);
  assert.equal(progress.status, 200);
  assert.equal(progress.headers.get("Cache-Control"), "no-store");
  const body = await progress.json();
  assert.equal(body.view, "progress");
  assert.equal(body.revision, 4);
  assert.equal(body.workspace, undefined);
  const includes: boolean[] = [];
  const route = deliveryRoute({ snapshot: async (_artifactId, includeSettings) => { includes.push(includeSettings); return { workspace: { artifact_id: ARTIFACT } }; } });
  const legacy = await route.GET(get("?progress=1"), context);
  assert.equal((await legacy.json()).workspace.artifact_id, ARTIFACT);
  await route.GET(get(), context);
  assert.deepEqual(includes, [false, true]);
});

test("la vista de progreso conserva los rechazos de acceso y la indisponibilidad reintentable", async () => {
  for (const [failure, status] of [[new DeliveryAccessError("Curso no encontrado para esta organización.", 404), 404], [new DeliveryAccessError("Sin permiso.", 403), 403], [new TenantContextLookupError(), 503]] as const) {
    const response = await deliveryRoute({ progress: async () => { throw failure; } }).GET(get("?view=progress"), context);
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.revision, undefined);
    assert.equal(body.run, undefined);
    if (status === 503) assert.equal(body.retryable, true);
  }
});

test("evidencia estructural: la vista de progreso no crece con el documento", async (t) => {
  const { id, context: courseContext, workspace } = documentFixture();
  const run = { ...running, expected_revision: workspace.revision };
  const query = { select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; }, async maybeSingle() { return { data: run, error: null }; } };
  const { deliverySnapshot } = load<typeof import("../services/delivery-api")>("src/domains/course-delivery/services/delivery-api.ts", {
    "./delivery-access": { requireDeliveryAccess: async () => ({ tenant: { organizationId: id }, admin: { from: () => query } }) },
    "./delivery-repository": { readDeliveryWorkspace: async () => workspace, readDeliveryContext: async () => courseContext },
    "./delivery-readiness": { deliveryReadiness: () => ({}) },
    "./delivery-commands": {}, "./delivery-settings": {}, "./delivery-live": {}, "../../../lib/server/background-function-client": {},
    "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) },
    "../lib/delivery-failure-summary": { deliveryFailureSummary }, "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
    "../config/delivery-enabled": { deliveryEnabled: () => true },
  });
  const full = Buffer.byteLength(JSON.stringify(await deliverySnapshot(id, false)));
  const { service } = progressService({ revision: workspace.revision, mode: "SYNCHRONOUS", run });
  const light = Buffer.byteLength(JSON.stringify(await service.deliveryProgress(id)));
  t.diagnostic(`fixture de una sesión: snapshot sin settings ${full} B, vista de progreso ${light} B`);
  assert.ok(light < full);
});

test("el panel interpreta cada respuesta: error, recarga, ejecución o snapshot completo", () => {
  const previous = { workspace: { artifact_id: ARTIFACT, revision: 4 }, run: running };
  const read = (input: Partial<Parameters<typeof interpretDeliveryRead>[0]>) =>
    interpretDeliveryRead({ ok: true, result: null, artifactId: ARTIFACT, progress: true, previous, ...input });
  const light = (patch: object) => ({ view: "progress", artifactId: ARTIFACT, revision: 4, run: { ...running }, ...patch });
  // Sondeo sin cambios: solo se actualiza la ejecución.
  assert.deepEqual(read({ result: light({ run: { ...running, status: "QUEUED" } }) }), { kind: "run", run: { ...running, status: "QUEUED" } });
  // Unidad confirmada, ejecución terminada o sin snapshot previo: recarga completa.
  assert.deepEqual(read({ result: light({ revision: 5 }) }), { kind: "reload" });
  assert.deepEqual(read({ result: light({ run: { ...running, status: "COMPLETED" } }) }), { kind: "reload" });
  assert.deepEqual(read({ result: light({}), previous: null }), { kind: "reload" });
  assert.deepEqual(read({ result: light({}), previous: { ...previous, workspace: { artifact_id: "otro", revision: 4 } } }), { kind: "reload" });
  // Servidor anterior durante el despliegue: el snapshot completo se acepta y conserva settings.
  assert.deepEqual(read({ result: { workspace: { artifact_id: ARTIFACT } } }), { kind: "snapshot", keepSettings: true });
  // Lecturas completas (foco, manual, recarga) sustituyen el snapshot.
  assert.deepEqual(read({ progress: false, result: { workspace: { artifact_id: ARTIFACT } } }), { kind: "snapshot", keepSettings: false });
  // Una vista de progreso no se acepta como snapshot completo fuera del sondeo.
  assert.deepEqual(read({ progress: false, result: light({}) }), { kind: "error", message: DELIVERY_READ_ERROR });
  // Respuesta de otro curso: error genérico, nunca se mezcla.
  assert.deepEqual(read({ result: light({ artifactId: "otro" }) }), { kind: "error", message: DELIVERY_READ_ERROR });
  assert.deepEqual(read({ progress: false, result: { workspace: { artifact_id: "otro" } } }), { kind: "error", message: DELIVERY_READ_ERROR });
  // Error HTTP: se muestra el mensaje del servidor o el genérico.
  assert.deepEqual(read({ ok: false, result: { message: "Sin permiso." } }), { kind: "error", message: "Sin permiso." });
  assert.deepEqual(read({ ok: false, result: null }), { kind: "error", message: DELIVERY_READ_ERROR });
});

test("el sondeo permite recuperar una reserva vencida sin modificar la ejecución", async () => {
  const run = { ...running, lease_expires_at: "2000-01-01T00:00:00Z" };
  const { service } = progressService({ revision: 4, mode: "HYBRID", run });
  const progress = JSON.parse(JSON.stringify(await service.deliveryProgress(ARTIFACT)));
  assert.equal(progress.run.status, "PAUSED");
  assert.match(progress.run.last_error, /Reanuda/);
  assert.equal(run.status, "RUNNING");
});
