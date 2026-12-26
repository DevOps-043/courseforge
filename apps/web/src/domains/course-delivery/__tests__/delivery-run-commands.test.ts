import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import * as sqlErrors from "../lib/delivery-sql-error";
import * as runStatus from "../lib/delivery-run-status";

const ARTIFACT = "10000000-0000-4000-8000-000000000001";
const RUN = "10000000-0000-4000-8000-000000000009";

interface Call { table: string; update?: Record<string, unknown>; filters: string[] }
interface RunRow { id: string; status: string; operation: string; expected_revision: number; lease_expires_at: string | null }

/** Cliente simulado: la lectura devuelve la ejecución y cada update aplica sus filtros a esa fila. */
function harness(row: RunRow | null, options: { revision?: number; concurrentChange?: boolean } = {}) {
  const calls: Call[] = [];
  const dispatched: string[] = [];
  const admin = { from: (table: string) => {
    const call: Call = { table, filters: [] };
    calls.push(call);
    const matches = () => Boolean(row) && !options.concurrentChange && call.filters.every(filter => {
      const [column, value] = filter.split("=");
      return String((row as unknown as Record<string, unknown>)[column]) === value;
    });
    const query = {
      select: () => query,
      update: (values: Record<string, unknown>) => { call.update = values; return query; },
      eq: (column: string, value: unknown) => { call.filters.push(`${column}=${value}`); return query; },
      single: async () => row ? { data: row, error: null } : { data: null, error: { code: "PGRST116" } },
      maybeSingle: async () => {
        if (!matches()) return { data: null, error: null };
        Object.assign(row!, call.update);
        return { data: { id: row!.id }, error: null };
      },
    };
    return query;
  } };
  const service = load<{ executeDeliveryCommand: (id: string, input: object) => Promise<unknown> }>("src/domains/course-delivery/services/delivery-api.ts", {
    "./delivery-access": { requireDeliveryAccess: async () => ({ admin, tenant: { organizationId: "org" } }) },
    "./delivery-repository": { readDeliveryWorkspace: async () => ({ revision: options.revision ?? 3, document: { config: { mode: "HYBRID" } } }) },
    "./delivery-readiness": {}, "./delivery-settings": {}, "./delivery-commands": { reserveDeliveryRun: async () => "nueva" }, "./delivery-live": {},
    "../../../lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (_name: string, payload: { runId: string }) => { dispatched.push(payload.runId); } },
    "../config/delivery-enabled": { deliveryEnabled: () => true },
    "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) },
    "../lib/delivery-failure-summary": { deliveryFailureSummary },
    "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
  });
  const command = (action: "CANCEL" | "RESUME" | "RECOVER_MATERIALS") => service.executeDeliveryCommand(ARTIFACT, { action, revision: 3, runId: RUN });
  return { calls, dispatched, command, row };
}
const runRow = (status: string, overrides: Partial<RunRow> = {}): RunRow =>
  ({ id: RUN, status, operation: "MATERIALS", expected_revision: 3, lease_expires_at: null, ...overrides });
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("cancelar una ejecución activa invalida su token y filtra por curso, organización y estado leído", async () => {
  for (const status of ["QUEUED", "RUNNING", "PAUSED", "FAILED"]) {
    const run = harness(runRow(status, { lease_expires_at: "2999-01-01T00:00:00Z" }));
    assert.deepEqual(plain(await run.command("CANCEL")), { success: true });
    assert.deepEqual(run.calls[0].filters, [`id=${RUN}`, `artifact_id=${ARTIFACT}`, "organization_id=org"]);
    assert.deepEqual(plain(run.calls[1].update), { status: "CANCELLED", lease_token: null, lease_expires_at: null });
    assert.deepEqual(run.calls[1].filters, [`id=${RUN}`, `status=${status}`]);
    assert.equal(run.row?.status, "CANCELLED");
    assert.deepEqual(run.dispatched, []);
  }
});

test("cancelar una ejecución terminada se rechaza sin modificar su estado final", async () => {
  for (const status of ["COMPLETED", "CANCELLED"]) {
    const run = harness(runRow(status));
    await assert.rejects(run.command("CANCEL"), (error: Error & { code?: string }) =>
      error.code === "DELIVERY_RUN_FINISHED" && /ya terminó o se canceló/.test(error.message));
    assert.equal(run.calls.length, 1, "solo se lee la ejecución");
    assert.equal(run.row?.status, status);
  }
});

test("cancelar informa un conflicto si otra solicitud cambió la ejecución entre lectura y escritura", async () => {
  const run = harness(runRow("PAUSED"), { concurrentChange: true });
  await assert.rejects(run.command("CANCEL"), (error: Error & { code?: string }) => error.code === "DELIVERY_RUN_CHANGED");
});

test("cancelar o reanudar una ejecución ajena o una revisión obsoleta no escribe", async () => {
  const missing = harness(null);
  await assert.rejects(missing.command("CANCEL"), /Ejecución ajena o no disponible/);
  assert.equal(missing.calls.filter(call => call.update).length, 0);
  const stale = harness(runRow("PAUSED"), { revision: 4 });
  await assert.rejects(stale.command("RESUME"), /Otra edición cambió el curso/);
  assert.equal(stale.calls.length, 0);
});

test("reanudar vuelve a encolar pendientes, en pausa, fallidas o con lease vencido, y despacha", async () => {
  for (const row of [runRow("PAUSED"), runRow("FAILED"), runRow("QUEUED"), runRow("RUNNING", { lease_expires_at: "2000-01-01T00:00:00Z" })]) {
    const status = row.status;
    const run = harness(row);
    assert.deepEqual(plain(await run.command("RESUME")), { runId: RUN });
    assert.deepEqual(plain(run.calls[1].update), { status: "QUEUED", lease_token: null, lease_expires_at: null, last_error: null });
    assert.deepEqual(run.calls[1].filters, [`id=${RUN}`, `status=${status}`, "expected_revision=3", ...(status === "RUNNING" ? ["lease_expires_at=2000-01-01T00:00:00Z"] : [])]);
    assert.deepEqual(run.dispatched, [RUN]);
  }
});

test("reanudar se rechaza si la ejecución sigue activa, terminó o sus entradas cambiaron", async () => {
  for (const row of [runRow("RUNNING", { lease_expires_at: "2999-01-01T00:00:00Z" }), runRow("COMPLETED"), runRow("CANCELLED")]) {
    const run = harness(row);
    await assert.rejects(run.command("RESUME"), /sigue activa o ya terminó/);
    assert.equal(run.calls.filter(call => call.update).length, 0);
    assert.deepEqual(run.dispatched, []);
  }
  const changed = harness(runRow("PAUSED", { expected_revision: 2 }));
  await assert.rejects(changed.command("RESUME"), /Las entradas cambiaron/);
  assert.deepEqual(changed.dispatched, []);
});

test("recuperar Hub cierra únicamente el fallo vigente de materiales del curso", async () => {
  for (const status of ["FAILED", "RUNNING", "CANCELLED"]) {
    const run = harness(Object.assign(runRow(status), { organization_id: "org", artifact_id: ARTIFACT }));
    if (status === "FAILED") {
      await run.command("RECOVER_MATERIALS");
      assert.equal(run.row?.status, "CANCELLED");
      assert.deepEqual(run.dispatched, ["nueva"]);
    } else {
      await assert.rejects(run.command("RECOVER_MATERIALS"));
      assert.deepEqual(run.dispatched, []);
    }
  }
});
