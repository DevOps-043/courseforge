import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../../../../app/login/__tests__/source-test-loader";
import { materialRetryFailure } from "../../lib/material-retry-error";
import type { SupabaseClient } from "@supabase/supabase-js";

type Actions = typeof import("../../actions/materials.actions");
function actionFixture(options: { authorized?: boolean; rpcError?: { code?: string; message: string }; state?: string; exhausted?: boolean; dispatchFails?: boolean } = {}) {
  const calls: Array<{ name: string; payload?: Record<string, unknown> }> = [];
  const query = {
    select: () => query, eq: () => query, data: [{ id: "agotada" }],
    in: (column: string, values: string[]) => {
      if (column === "id") assert.deepEqual(Array.from(values), ["agotada"]);
      return query;
    },
    single: async () => ({ data: { version: 99 }, error: null }),
    update: () => { calls.push({ name: "recovery" }); return query; },
  };
  const admin = { from: () => query, rpc: async (name: string, payload: Record<string, unknown>) => {
    calls.push({ name, payload }); return { data: options.rpcError ? null : 2, error: options.rpcError || null };
  } };
  const actions = load<Actions>("src/domains/materials/actions/materials.actions.ts", {
    "@/lib/errors": { getErrorMessage: () => "Fallo simulado" },
    "@/lib/material-generation-error": { materialGenerationError: () => ({ message: "No se pudo iniciar la generación." }) },
    "../../course-delivery/services/academy-scope.server": {},
    "../../course-delivery/lib/academy-scope": {},
    "@/lib/server/artifact-action-auth": {}, "@/lib/server/pipeline-dirty-actions": {},
    "@/domains/video-duration/video-duration-policy": {}, "@/domains/video-duration/video-duration-plan": {},
    "../services/materials-generation-recovery": {}, "../services/materials-qa.service": {}, "./materials-action-db": {
      fetchMaterialsSnapshot: async () => ({
        materials: { id: "materials", version: 7, state: "PHASE3_NEEDS_FIX" },
        lessons: [5, 7].map(limit => ({ id: limit === 5 ? "agotada" : "extendida", state: "NEEDS_FIX", iteration_count: limit, max_iterations: limit })),
      }),
    },
    "../lib/material-retry-error": { materialRetryFailure },
    "./materials-action-context": {
      createMaterialsActionError: (error: string) => ({ success: false, error }),
      getAuthorizedMaterialsReviewerContext: async () => options.authorized === false
        ? { ok: false, errorResult: { success: false } }
        : { ok: true, admin, artifactId: "artifact", materials: { version: 7, state: "PHASE3_NEEDS_FIX" } },
      getAuthorizedLessonMaterialsContext: async () => {
        calls.push({ name: "authorize" });
        return options.authorized === false
          ? { ok: false, errorResult: { success: false, error: "Recurso inaccesible" } }
          : { ok: true, admin, artifactId: "artifact", lesson: {
            materials_id: "materials", materials_version: 7, iteration_count: options.exhausted ? 5 : 1,
            max_iterations: 5, state: options.state || "APPROVABLE",
          } };
      },
    },
    "./materials-action-helpers": { callMaterialsNetlifyFunction: async (name: string, payload: Record<string, unknown>) => {
      calls.push({ name, payload }); if (options.dispatchFails) throw new Error("Fallo simulado");
    } },
  });
  return { actions, calls };
}

test("el reintento de diálogo autoriza, reserva y despacha solo DIALOGUE con la versión e iteración reservadas", async () => {
  const { actions, calls } = actionFixture();
  assert.equal((await actions.runMaterialsFixIterationAction("lesson-1-1", "Corregir distribución", ["DIALOGUE"])).success, true);
  assert.deepEqual(calls.map(call => call.name), ["authorize", "reserve_material_lesson_retry", "materials-generation-background"]);
  assert.equal(calls[1].payload?.p_version, 7);
  assert.equal(calls[1].payload?.p_iteration, 1);
  assert.equal(calls[2].payload?.iterationNumber, 2);
  assert.equal(calls[2].payload?.version, 7);
  assert.equal(calls[2].payload?.mode, "single-component");
  assert.deepEqual(Array.from(calls[2].payload?.componentTypes as string[]), ["DIALOGUE"]);
});

test("marcar para corrección firma la versión e iteración observadas por la acción autorizada", async () => {
  const { actions, calls } = actionFixture();
  assert.equal((await actions.markMaterialLessonForFixAction("lesson-1-1")).success, true);
  assert.deepEqual(calls.map(call => call.name), ["authorize", "validate-materials-background"]);
  assert.equal(calls[1].payload?.materialsId, "materials");
  assert.equal(calls[1].payload?.version, 7); assert.equal(calls[1].payload?.iterationNumber, 1);
});

test("acceso denegado, generación activa, intentos agotados y entradas malformadas no reservan ni despachan", async () => {
  for (const options of [{ authorized: false }, { state: "GENERATING" }, { exhausted: true }]) {
    const { actions, calls } = actionFixture(options);
    assert.equal((await actions.runMaterialsFixIterationAction("lesson", "", ["DIALOGUE"])).success, false);
    assert.deepEqual(calls.map(call => call.name), ["authorize"]);
  }
  const { actions, calls } = actionFixture();
  for (const types of [["NO_EXISTE"], "DIALOGUE", null]) {
    assert.equal((await actions.runMaterialsFixIterationAction("lesson", "", types as unknown as string[])).success, false);
  }
  assert.equal(calls.length, 0);
});

test("los fallos de reserva distinguen conflicto, capacidad, schema e indisponibilidad sin despachar ni filtrar SQL", async () => {
  for (const error of [
    { message: "MATERIAL_RETRY_CONFLICT", expected: "MAT-RETRY-CONFLICT" },
    { message: "MATERIAL_RETRY_CAPACITY", expected: "dos lecciones activas" },
    { code: "PGRST202", message: "secreto SQL", expected: "MAT-RETRY-SCHEMA" },
    { code: "42883", message: "secreto SQL", expected: "MAT-RETRY-SCHEMA" },
    { code: "42501", message: "secreto SQL", expected: "MAT-RETRY-UNAVAILABLE" },
  ]) {
    const { actions, calls } = actionFixture({ rpcError: error });
    const result = await actions.runMaterialsFixIterationAction("lesson", "", ["DIALOGUE"]);
    assert.equal(result.success, false);
    if (!result.success) { assert.ok(result.error.includes(error.expected)); assert.ok(!result.error.includes("secreto SQL")); }
    assert.equal(calls.length, 2);
  }
});

test("un fallo inmediato de despacho recupera solo la iteración reservada", async () => {
  const { actions, calls } = actionFixture({ dispatchFails: true });
  assert.equal((await actions.runMaterialsFixIterationAction("lesson", "", ["DIALOGUE"])).success, false);
  assert.deepEqual(calls.map(call => call.name), ["authorize", "reserve_material_lesson_retry", "materials-generation-background", "recovery"]);
});

test("el acceso de lección filtra por organización activa y vuelve a autorizar su artefacto", async () => {
  for (const foreign of [true, false]) {
    const filters: Array<[string, string]> = [];
    let artifactChecks = 0;
    const query = { select: () => query, eq: (field: string, value: string) => { filters.push([field, value]); return query; },
      maybeSingle: async () => ({ data: foreign ? null : { id: "lesson", materials_id: "materials", materials: { artifact_id: "artifact", version: 7 } }, error: null }) };
    const helpers = load<typeof import("../../actions/materials-action-helpers")>("src/domains/materials/actions/materials-action-helpers.ts", {
      "@/lib/server/background-function-client": {}, "@/lib/pipeline-generation-policy": {},
      "../services/materials-generation-recovery": {},
      "@/lib/server/tenant-context": { resolveActiveTenantContext: async () => ({ userId: "user", organizationId: "org-active" }) },
      "@/lib/server/artifact-action-auth": {
        getServiceRoleClient: () => ({ from: () => query }),
        getAuthorizedArtifactAdminForTenant: async (_artifact: string, tenant: { organizationId: string }) => {
          artifactChecks++; assert.equal(tenant.organizationId, "org-active"); return { admin: {} };
        },
      },
    });
    const result = await helpers.getAuthorizedMaterialLessonAdmin("lesson");
    assert.ok(filters.some(([field, value]) => field === "materials.artifacts.organization_id" && value === "org-active"));
    assert.equal(result === null, foreign); assert.equal(artifactChecks, foreign ? 0 : 1);
    if (result) assert.equal(result.lesson.materials_version, 7);
  }
});

test("sin identidad no se consulta la lección privilegiada", async () => {
  const context = load<typeof import("../../actions/materials-action-context")>("src/domains/materials/actions/materials-action-context.ts", {
    "@/utils/supabase/server": { createClient: async () => ({}) },
    "@/lib/server/artifact-action-auth": { getAuthenticatedUser: async () => null },
    "./materials-action-helpers": { getAuthorizedMaterialLessonAdmin: () => { throw new Error("Acceso privilegiado indebido"); } },
  });
  assert.equal((await context.getAuthorizedLessonMaterialsContext("lesson")).ok, false);
});

test("QA compara estado, versión y fecha observados y rechaza una aprobación obsoleta", async () => {
  const db = load<typeof import("../materials-qa.service")>("src/domains/materials/services/materials-qa.service.ts", {
    "../../../lib/errors": {}, "../../course-delivery/services/academy-scope.server": {},
  });
  for (const changed of [true, false]) {
    const filters: Array<[string, unknown]> = [];
    const query = { update: () => query, eq: (field: string, value: unknown) => { filters.push([field, value]); return query; },
      select: () => query, maybeSingle: async () => ({ data: changed ? null : { id: "materials" }, error: null }) };
    const result = await db.updateMaterialsState({ from: () => query } as unknown as SupabaseClient, "materials", "PHASE3_APPROVED",
      { version: 7, state: "PHASE3_READY_FOR_QA", updated_at: "2026-12-10T12:00:00Z" });
    assert.deepEqual(filters, [["id", "materials"], ["version", 7], ["state", "PHASE3_READY_FOR_QA"], ["updated_at", "2026-12-10T12:00:00Z"]]);
    assert.equal(Boolean(result.error), changed);
  }
});

test("el marcado firmado usa la operación atómica y propaga conflicto seguro", async () => {
  for (const conflict of [true, false]) {
    let payload: Record<string, unknown> | undefined;
    const query = { select: () => query, eq: () => query,
      single: async () => ({ data: { materials_id: "materials", iteration_count: 1, materials: { version: 7 } }, error: null }) };
    const worker = load<{ handler: (event: { httpMethod: string }) => Promise<{ statusCode: number; body: string }> }>("netlify/functions/validate-materials-background.ts", {
      "./shared/materials-lesson-validation": {}, "./shared/errors": {},
      "./shared/bootstrap": { createServiceRoleClient: () => ({ from: () => query, rpc: async (name: string, args: Record<string, unknown>) => {
        assert.equal(name, "mark_material_lesson_for_fix"); payload = args;
        return { error: conflict ? { message: "MATERIAL_RETRY_CONFLICT" } : null };
      } }) },
      "./shared/http": { parseVerifiedBackgroundBody: async () => ({ lessonId: "lesson", markForFix: true,
        materialsId: "materials", version: 7, iterationNumber: 1 }) },
      "../../src/domains/materials/lib/material-component-versions": {}, "./shared/materials-source-context": {},
      "../../src/lib/pipeline-generation-policy": {}, "../../src/domains/course-delivery/services/academy-scope.server": {},
      "../../src/domains/materials/lib/material-retry-error": { materialRetryFailure },
    });
    const response = await worker.handler({ httpMethod: "POST" });
    assert.equal(response.statusCode, conflict ? 409 : 200);
    assert.equal(payload?.p_materials_id, "materials"); assert.equal(payload?.p_version, 7);
    assert.equal(payload?.p_lesson, "lesson"); assert.equal(payload?.p_iteration, 1);
    if (conflict) assert.ok(JSON.parse(response.body).error.includes("MAT-RETRY-CONFLICT"));
  }
});

test("un marcado sin snapshot firmado exige refrescar y no abre un cliente privilegiado", async () => {
  const worker = load<{ handler: (event: { httpMethod: string }) => Promise<{ statusCode: number }> }>("netlify/functions/validate-materials-background.ts", {
    "./shared/materials-lesson-validation": {}, "./shared/errors": {},
    "./shared/bootstrap": { createServiceRoleClient: () => { throw new Error("No debe abrirse el cliente"); } },
    "./shared/http": { parseVerifiedBackgroundBody: async () => ({ lessonId: "lesson", markForFix: true }) },
    "../../src/domains/materials/lib/material-component-versions": {}, "./shared/materials-source-context": {},
    "../../src/lib/pipeline-generation-policy": {}, "../../src/domains/course-delivery/services/academy-scope.server": {},
    "../../src/domains/materials/lib/material-retry-error": { materialRetryFailure },
  });
  assert.equal((await worker.handler({ httpMethod: "POST" })).statusCode, 409);
});

test("ampliar exige revisor y versión vigente, excluye límites ya ampliados y no genera", async () => {
  for (const [authorized, version] of [[false, 7], [true, 6], [true, 7]] as const) {
    const { actions, calls } = actionFixture({ authorized });
    const result = await actions.extendExhaustedMaterialsAction("materials", version);
    const allowed = authorized && version === 7;
    assert.equal(result.success, allowed);
    assert.deepEqual(calls.map(call => call.name), allowed ? ["recovery"] : []);
  }
});
