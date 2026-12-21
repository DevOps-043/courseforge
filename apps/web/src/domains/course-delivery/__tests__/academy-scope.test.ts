import { test } from "node:test";
import { buildHybridSessionTemplate } from "../services/delivery-live-payload";
import assert from "node:assert/strict";
import { academyScope, assertAcademyPlans, assertAcademyLesson } from "../lib/academy-scope";
import { emptyDeliveryDocument } from "../types/delivery.schemas";
import { deliveryHash } from "../lib/delivery-hash";
import * as academyPolicy from "../lib/academy-scope";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as sqlErrors from "../lib/delivery-sql-error";
import * as runStatus from "../lib/delivery-run-status";
import { deliverySqlError } from "../lib/delivery-sql-error";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import { selectLatestComponentsByType } from "../../materials/lib/material-component-versions";
import { materialComponentDistributionIssue } from "../../materials/lib/material-component-distribution";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as deliveryPolicy from "../lib/delivery-policy";
import * as readiness from "../services/delivery-readiness";
import { documentFixture } from "./delivery-documents.fixture";

function fixture() {
  const modules = [{ title: "Primero", lessons: [{ title: "En vivo" }] },
    { title: "Segundo", lessons: [{ title: "Caso en vivo" }, { title: "Estudio" }] }];
  const document = emptyDeliveryDocument();
  document.config.mode = "HYBRID";
  document.syllabusHash = deliveryHash(modules);
  const id = "10000000-0000-4000-8000-000000000001";
  document.agenda = [{ id, title: "Taller", minutes: 90, objectives: ["Aplicar"], evidence: "Caso", coverage: [
    { lessonId: "lesson-1-1", scope: "Tema", review: false }, { lessonId: "lesson-2-1", scope: "Caso", review: false },
  ] }];
  document.hybridRoute = [{ kind: "SYNCHRONOUS", sessionId: id },
    { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000002", title: "Academy", minutes: 60, lessonIds: ["lesson-2-2"] }];
  return { document, modules };
}

test("Academy excluye temas exclusivos de Hub sin renumerar IDs posicionales", () => {
  const { document, modules } = fixture();
  const scope = academyScope(document, modules);
  assert.deepEqual(scope.lessonIds, ["lesson-2-2"]);
  assert.deepEqual(scope.modules, [{ id: "mod-1", delivery_module_index: 1, title: "Segundo", lessons: [{ id: "lesson-2-2", title: "Estudio" }] }]);
  assert.deepEqual(modules[1].lessons[1], { title: "Estudio" });
  assertAcademyLesson(scope, "lesson-2-2");
  assertAcademyLesson(scope, "lesson-2-2-G4");
  assert.throws(() => assertAcademyLesson(scope, "lesson-1-1"));
});
test("el plan asíncrono exige identidad exacta y la distribución de su generación", () => {
  const { document, modules } = fixture();
  const scope = academyScope(document, modules);
  const plan = [{ lesson_id: "lesson-2-2", delivery_route_hash: scope.routeHash }];
  assert.doesNotThrow(() => assertAcademyPlans(scope, plan));
  assert.throws(() => assertAcademyPlans(scope, [...plan, { lesson_id: "lesson-1-1" }]));
  assert.throws(() => assertAcademyPlans(scope, [{ lesson_id: "lesson-2-2" }]));
  document.hybridRoute!.reverse();
  assert.throws(() => assertAcademyPlans(academyScope(document, modules), plan));
});
test("no se deriva Academy de un recorrido ausente, ajeno o de otro temario", () => {
  const { document, modules } = fixture();
  const previous = structuredClone(document);
  delete document.hybridRoute;
  assert.throws(() => academyScope(document, modules));
  assert.throws(() => academyScope(previous, [...modules, { title: "Nuevo", lessons: [{ title: "Nueva" }] }]));
});
test("asíncrono puro conserva todas las lecciones y síncrono puro no requiere videos", () => {
  const { document, modules } = fixture();
  document.config.mode = "NEXUS";
  assert.equal(academyScope(document, modules).lessonIds.length, 3);
  assert.equal(academyScope(document, modules).routeHash, null);
  document.config.mode = "SYNCHRONOUS";
  assert.deepEqual(academyScope(document, modules).lessonIds, []);
});
test("compartir un tema con una sesión conserva una sola lección asíncrona", () => {
  const { document, modules } = fixture();
  document.agenda[0].coverage.push({ lessonId: "lesson-2-2", scope: "Aplicación", review: true });
  assert.deepEqual(academyScope(document, modules).lessonIds, ["lesson-2-2"]);
});

test("QA acepta cuatro lecciones completas y distingue por lección y componente los materiales bloqueados", async () => {
  const { document, modules } = fixture();
  modules.push({ title: "Tercero", lessons: [{ title: "Práctica" }] });
  document.syllabusHash = deliveryHash(modules);
  const route = document.hybridRoute![1];
  assert.equal(route.kind, "ASYNCHRONOUS");
  route.lessonIds.push("lesson-1-1", "lesson-2-1", "lesson-3-1");
  const scope = academyScope(document, modules);
  const types = ["READING", "DIALOGUE", "QUIZ", "EXERCISE", "VIDEO_DEMO"];
  const plans = scope.modules.flatMap(module => module.lessons.map(lesson => ({
    lesson_id: lesson.id, delivery_route_hash: scope.routeHash, components: types.map(type => ({ type })),
  })));
  const lessons = scope.lessonIds.map(id => ({
    lesson_id: `${id}-G1`, lesson_title: scope.modules.flatMap(module => module.lessons).find(lesson => lesson.id === id)?.title,
    state: "APPROVABLE", expected_components: [...types],
    material_components: types.map(type => ({ type, iteration_number: 1, assets: { delivery_route_hash: scope.routeHash } })),
  }));
  const rows: Record<string, unknown> = {
    artifacts: { organization_id: "org" }, syllabus: { modules, state: "STEP_APPROVED" },
    instructional_plans: { lesson_plans: plans },
    materials: { id: "materials" }, material_lessons: lessons,
  };
  const { workspace, material, plan, context } = documentFixture();
  workspace.document = document;
  const session = document.agenda[0];
  plan.blocks[0].minutes = session.minutes;
  plan.blocks[0].quizMinutes = 5;
  material.slides[0].blockId = material.concepts[0].blockId = plan.blocks[0].id;
  plan.nexusLinks = session.coverage.map(({ lessonId }) => ({ lessonId, timing: "AFTER", purpose: "Practicar" }));
  document.plans[session.id] = plan;
  document.materials[session.id] = material;
  Object.assign(context, {
    modules, lessons: deliveryPolicy.curriculumLessons(modules), syllabusHash: document.syllabusHash,
    nexus: plans, nexusState: "STEP_APPROVED", materials: { id: "materials", state: "PHASE3_APPROVED" },
  });
  context.sources[0].lessonId = session.coverage[0].lessonId;
  document.planInputHashes[session.id] = readiness.sessionPlanInputHash(document, session, context);
  document.materialInputHashes[session.id] = readiness.sessionMaterialInputHash(document, session, context);
  document.planApproval = { revision: 1, userId: "reviewer", syllabus: context.syllabusHash, nexus: context.nexusHash,
    sources: context.sourcesHash, content: readiness.planContentHash(document) };
  const savedDocuments: typeof document[] = [];
  const admin = {
    from: (table: string) => {
      const query = { select: () => query, eq: () => query, single: async () => ({ data: rows[table], error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows[table], error: null }).then(resolve) };
      return query;
    },
    rpc: async (name: string, args: { p_document: typeof document }) => {
      assert.equal(name, "approve_course_delivery");
      savedDocuments.push(args.p_document);
      return { data: 3, error: null };
    },
  } as unknown as SupabaseClient;
  const service = load<{ assertAcademyMaterialsCurrent: (admin: SupabaseClient, artifactId: string) => Promise<void>; readAcademyScope: (admin: SupabaseClient, artifactId: string, organization: string) => Promise<unknown> }>("src/domains/course-delivery/services/academy-scope.server.ts", {
    "../lib/academy-scope": academyPolicy,
    "./delivery-repository": { readDeliveryWorkspace: async () => ({ document }) },
    "../../materials/lib/material-component-versions": { selectLatestComponentsByType },
    "../../materials/lib/material-component-distribution": { materialComponentDistributionIssue },
  });
  const commandStubs: Record<string, unknown> = { "../lib/delivery-sql-error": { deliverySqlError },
    "../../course-sources/course-source-settings": { readCourseSourcePolicy: async () => null },
    "../config/delivery.config": {}, "../types/delivery.schemas": {}, "../lib/delivery-policy": deliveryPolicy,
    "../lib/delivery-hash": { deliveryHash }, "./delivery-repository": { readDeliveryContext: async () => context },
    "./delivery-settings": {}, "../lib/hybrid-route": {}, "../lib/academy-scope": academyPolicy,
    "./academy-scope.server": service, "./delivery-readiness": readiness,
    "./delivery-live-payload": { buildHybridSessionTemplate },
    "../../plan/services/plan-status.service": {}, "../../materials/services/materials-qa.service": {},
  };
  const loadCommands = (overrides: Record<string, unknown> = {}) => load<typeof import("../services/delivery-commands")>(
    "src/domains/course-delivery/services/delivery-commands.ts", { ...commandStubs, ...overrides }, { structuredClone });
  const commands = loadCommands();
  assert.equal(readiness.deliveryReadiness(document, context).materialsReady, false);
  assert.equal(await commands.approveDelivery(admin, workspace, "MATERIALS", "reviewer"), 3);
  assert.equal(readiness.deliveryReadiness(savedDocuments[0], context).materialsReady, true);

  // La aprobación híbrida coordina los casos de uso de plan y QA, nunca Server Actions:
  // envía a QA, relee el paquete de la organización y decide sobre la versión releída.
  const calls: unknown[][] = [];
  let materialsState = "PHASE3_DRAFT";
  const qa = {
    readOrganizationMaterials: async (_admin: unknown, id: string, organization: string) => {
      calls.push(["leer", id, organization]);
      return { id, state: materialsState, version: calls.length, updated_at: `t${calls.length}` };
    },
    submitMaterialsToQa: async (_admin: unknown, input: { artifactId: string; materials: { state: string } }) => {
      calls.push(["enviar", input.artifactId, input.materials.state]); materialsState = "PHASE3_READY_FOR_QA"; return { success: true };
    },
    applyMaterialsQaDecision: async (_admin: unknown, input: { materials: { state: string; version: number }; decision: string; reviewedBy: string }) => {
      calls.push(["decidir", input.materials.state, input.materials.version, input.decision, input.reviewedBy]);
      return qaFailure ? { success: false, error: qaFailure } : { success: true };
    },
  };
  let qaFailure = "";
  const pending = { ...context, materials: { id: "materials", state: "PHASE3_DRAFT" } };
  const planCalls: unknown[] = [];
  const hybrid = loadCommands({
    "./delivery-repository": { readDeliveryContext: async () => pending },
    "../../materials/services/materials-qa.service": qa,
    "../../plan/services/plan-status.service": { setInstructionalPlanStatus: async (_admin: unknown, input: unknown) => { planCalls.push(input); return { success: true }; } },
  });
  assert.equal(await hybrid.approveDelivery(admin, workspace, "MATERIALS", "reviewer", "arquitecta@example.com"), 3);
  assert.deepEqual(calls, [
    ["leer", "materials", workspace.organization_id], ["enviar", workspace.artifact_id, "PHASE3_DRAFT"],
    ["leer", "materials", workspace.organization_id], ["decidir", "PHASE3_READY_FOR_QA", 3, "APPROVED", "arquitecta@example.com"],
  ]);
  calls.length = 0; materialsState = "PHASE3_READY_FOR_QA"; qaFailure = "2 lecciones todavía no cumplen todos los controles de completitud.";
  await assert.rejects(hybrid.approveDelivery(admin, workspace, "MATERIALS", "reviewer"), { message: qaFailure });
  assert.deepEqual(calls.map(call => call[0]), ["leer", "decidir"]);
  assert.equal(calls[1][4], "reviewer");
  pending.nexusState = "STEP_DRAFT";
  assert.equal(await hybrid.approveDelivery(admin, workspace, "PLAN", "reviewer", "arquitecta@example.com"), 3);
  assert.deepEqual(JSON.parse(JSON.stringify(planCalls)), [{
    artifactId: workspace.artifact_id, organizationId: workspace.organization_id, status: "STEP_APPROVED", reviewerEmail: "arquitecta@example.com",
  }]);
  savedDocuments.splice(1);
  const current = lessons[0].material_components[0];
  const historical = { ...current, iteration_number: 0, assets: { delivery_route_hash: "huella-privada" } };
  lessons[0].material_components.push(historical);
  await assert.doesNotReject(service.assertAcademyMaterialsCurrent(admin, "course"));
  historical.iteration_number = 2;
  await assert.rejects(commands.approveDelivery(admin, workspace, "MATERIALS", "reviewer"), {
    message: /^Academy · Estudio — READING pertenece a otra distribución\.$/,
  });
  assert.equal(savedDocuments.length, 1);
  historical.assets.delivery_route_hash = "";
  await assert.rejects(service.assertAcademyMaterialsCurrent(admin, "course"), /Estudio — READING no tiene distribución registrada/);
  lessons[0].material_components.pop();
  const video = lessons[0].material_components.pop()!;
  lessons[0].expected_components.pop();
  await assert.rejects(service.assertAcademyMaterialsCurrent(admin, "course"), /Estudio — falta VIDEO_DEMO/);
  lessons[0].material_components.push(video);
  lessons[0].state = "GENERATED";
  await assert.rejects(service.assertAcademyMaterialsCurrent(admin, "course"), /Estudio — la lección está pendiente de validación/);
  lessons[0].state = "APPROVABLE";
  lessons.push({ ...lessons[0], lesson_id: "lesson-2-2-G2" });
  await assert.rejects(service.assertAcademyMaterialsCurrent(admin, "course"), /otra distribución/);
  await assert.rejects(service.readAcademyScope(admin, "course", "otra-empresa"), /organización/);
});

test("el botón de sesiones reserva y despacha solo preparación de Hub", async () => {
  const { document } = fixture();
  const calls: string[] = [];
  const service = load<{ executeDeliveryCommand: (id: string, input: object) => Promise<unknown> }>("src/domains/course-delivery/services/delivery-api.ts", {
    "./delivery-access": { requireDeliveryAccess: async () => ({ admin: {}, tenant: { organizationId: "org" } }) },
    "./delivery-repository": { readDeliveryWorkspace: async () => ({ revision: 1, document }) },
    "./delivery-readiness": {}, "./delivery-settings": {},
    "./delivery-commands": { reserveDeliveryRun: async (_admin: object, _workspace: object, operation: string) => { calls.push(operation); return "run"; } },
    "../../../lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (name: string) => { calls.push(name); } },
    "../config/delivery-enabled": { deliveryEnabled: () => true }, "./delivery-live": {}, "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) }, "../lib/delivery-failure-summary": { deliveryFailureSummary }, "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
  });
  await service.executeDeliveryCommand("course", { action: "GENERATE", revision: 1, operation: "PLAN" });
  assert.deepEqual(calls, ["PLAN", "course-delivery-background"]);
});

test("un despacho fallido marca la ejecución en cola y registra el fallo, incluso si la marca no se guarda", async () => {
  const { document } = fixture();
  for (const action of ["GENERATE", "RESUME"] as const) {
    for (const markFails of [false, true]) {
      const events: string[] = [];
      const updates: Array<{ values: Record<string, unknown>; filters: string[] }> = [];
      const admin = { from: (table: string) => {
        assert.equal(table, "course_delivery_runs");
        const filters: string[] = [];
        let values: Record<string, unknown> = {};
        const query = {
          select: () => query, eq: (column: string, value: unknown) => { filters.push(`${column}=${value}`); return query; },
          single: async () => ({ data: { id: "run", status: "PAUSED", operation: "PLAN", expected_revision: 1, lease_expires_at: null }, error: null }),
          maybeSingle: async () => ({ data: { id: "run" }, error: null }),
          update: (next: Record<string, unknown>) => { values = next; updates.push({ values, filters }); return query; },
          then: (resolve: (value: unknown) => void) => resolve({ error: values.status === "FAILED" && markFails ? { code: "08006", message: "conexión" } : null }),
        };
        return query;
      } };
      const service = load<{ executeDeliveryCommand: (id: string, input: object) => Promise<unknown> }>("src/domains/course-delivery/services/delivery-api.ts", {
        "./delivery-access": { requireDeliveryAccess: async () => ({ admin, tenant: { organizationId: "org" } }) },
        "./delivery-repository": { readDeliveryWorkspace: async () => ({ revision: 1, document }) },
        "./delivery-readiness": {}, "./delivery-settings": {},
        "./delivery-commands": { reserveDeliveryRun: async () => "run" },
        "../../../lib/server/background-function-client": { dispatchBackgroundFunctionJson: async () => { throw new Error("fetch failed: https://interno.example/privado"); } },
        "../config/delivery-enabled": { deliveryEnabled: () => true }, "./delivery-live": {},
        "../lib/delivery-failure-summary": { deliveryFailureSummary }, "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
        "../../../lib/server/operational-logger": { createOperationalLogger: (_component: string, base: Record<string, unknown>) => ({
          error: (event: string, error: unknown) => { assert.deepEqual(JSON.parse(JSON.stringify(base)), { runId: "run" }); assert.doesNotMatch(JSON.stringify(error), /privado|conexión/); events.push(event); },
          info() {}, warn() {},
        }) },
      });
      const input = action === "GENERATE" ? { action, revision: 1, operation: "PLAN" } : { action, revision: 1, runId: "10000000-0000-4000-8000-000000000009" };
      assert.deepEqual(JSON.parse(JSON.stringify(await service.executeDeliveryCommand("course", input))), { runId: "run" });
      const failed = updates.find(update => update.values.status === "FAILED");
      assert.ok(failed);
      assert.deepEqual(failed.filters, ["id=run", "status=QUEUED"]);
      assert.deepEqual(events, markFails ? ["despacho_fallido", "marca_despacho_fallido_no_guardada"] : ["despacho_fallido"]);
    }
  }
});
