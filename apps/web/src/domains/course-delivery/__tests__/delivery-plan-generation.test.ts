import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { documentFixture, hybridDocumentFixture } from "./delivery-documents.fixture";
import { planGenerationRequirements, validateGeneratedSessionPlan } from "../lib/delivery-plan-generation";
import { deliveryGenerationFailure } from "../lib/delivery-generation-failure";
import { executeDeliveryRun } from "../services/delivery-generation";
import { CourseSourceError } from "../../course-sources/course-source-error";

function hybridFixture() {
  const fixture = hybridDocumentFixture();
  fixture.workspace.document.config.mode = "HYBRID";
  fixture.workspace.document.hybridRoute = [
    { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000002", title: "Preparación", minutes: 30, lessonIds: ["lesson"] },
    { kind: "SYNCHRONOUS", sessionId: fixture.id },
  ];
  fixture.session.title = "TITULO_PRIVADO";
  return fixture;
}

test("los requisitos híbridos derivan orden y vínculos obligatorios, conservando los validadores", () => {
  const { workspace, session, plan } = hybridFixture();
  const requirements = planGenerationRequirements(workspace.document, session);
  assert.equal(requirements.totalMinutes, 60);
  assert.deepEqual(requirements.allowedLinks, [{ lessonId: "lesson", timing: "BEFORE" }]);
  assert.deepEqual(requirements.requiredLessonIds, ["lesson"]);
  assert.throws(() => validateGeneratedSessionPlan(plan, workspace.document, session), /Relaciona/);
  const valid = { ...plan, nexusLinks: [{ lessonId: "lesson", timing: "BEFORE", purpose: "Aplicar preparación" }] };
  assert.deepEqual(validateGeneratedSessionPlan(valid, workspace.document, session), valid);
  assert.throws(() => validateGeneratedSessionPlan({ ...valid, nexusLinks: [{ ...valid.nexusLinks[0], timing: "AFTER" }] }, workspace.document, session), /orden/);
  assert.throws(() => validateGeneratedSessionPlan({ ...valid, nexusLinks: [{ ...valid.nexusLinks[0], lessonId: "foreign" }] }, workspace.document, session), /orden/);
  workspace.document.hybridRoute!.reverse();
  assert.deepEqual(planGenerationRequirements(workspace.document, session).allowedLinks, [{ lessonId: "lesson", timing: "AFTER" }]);
});

test("el diagnóstico de plan informa reglas sin textos privados ni valores de una salida inválida", () => {
  const { workspace, session, plan } = hybridFixture();
  for (const output of [
    { ...plan, blocks: [{ ...plan.blocks[0], minutes: 50, purpose: "CONTENIDO_PRIVADO" }] },
    { secreto: "CONTENIDO_PRIVADO" },
  ]) {
    try {
      validateGeneratedSessionPlan(output, workspace.document, session);
      assert.fail("Debió rechazar el plan");
    } catch (failure) {
      const diagnostic = deliveryGenerationFailure(failure, "VALIDATION", 90_000);
      assert.equal(diagnostic.code, "INVALID_OUTPUT");
      assert.doesNotMatch(diagnostic.message, /TITULO_PRIVADO|CONTENIDO_PRIVADO|secreto/);
      assert.match(diagnostic.message, /50 minutos|estructura/);
    }
  }
});

for (const scenario of ["corregido", "rechazado", "sin-respaldo", "respaldo-recuperado", "sin-tiempo"] as const) {
  test(`worker de plan híbrido: ${scenario}, guardado solo tras validación y respaldo`, async context => {
    const requireSibling = createRequire(__filename);
    let now = Date.now();
    if (scenario === "sin-tiempo") context.mock.method(Date, "now", () => now);
    const sourceService = requireSibling("../../course-sources/course-source-generation.service");
    const repository = requireSibling("../services/delivery-repository");
    const fixture = hybridFixture();
    const { workspace, id, plan } = fixture;
    const original = structuredClone(workspace.document);
    const valid = { ...plan, nexusLinks: [{ lessonId: "lesson", timing: "BEFORE" as const, purpose: "Aplicar preparación" }] };
    const run = { id, artifact_id: id, organization_id: id, operation: "PLAN", expected_revision: workspace.revision,
      snapshot: { document: structuredClone(workspace.document), context: fixture.context,
        settings: { model: { model_name: "gpt-5.6-luna", fallback_model: null }, prompt: { version: "fijado" } } },
      units: [{ id, ready: false }], status: "QUEUED", last_error: "" };
    context.mock.method(requireSibling("../config/delivery-enabled"), "deliveryEnabled", () => true);
    context.mock.method(repository, "readDeliveryRunInputs", async () => fixture.context);
    context.mock.method(repository, "readDeliveryWorkspace", async () => workspace);
    context.mock.method(sourceService, "prepareCourseGeneration", async () => ({ sources: [] }));
    let reviews = 0, commits = 0, calls = 0;
    context.mock.method(sourceService, "attestCourseGeneration", async (_admin: unknown, _sources: unknown, output: unknown, _models: unknown, _deadline: unknown, onUnsupported?: (detail: string) => void) => {
      reviews++;
      assert.deepEqual(output, valid);
      if (scenario === "sin-respaldo" || (scenario === "respaldo-recuperado" && reviews === 1)) {
        onUnsupported?.("El manual no respalda la afirmación de la actividad.");
        throw new CourseSourceError(409, "Sin respaldo", "UNSUPPORTED_OUTPUT");
      }
      return id;
    });
    const database = {
      from() {
        let patch: object | undefined;
        const query = { select: () => query, eq: () => query,
          update(value: object) { patch = value; return query; },
          single: async () => ({ data: run, error: null }),
          maybeSingle: async () => { Object.assign(run, patch); return { data: { id }, error: null }; },
          then(resolve: (result: unknown) => unknown) { Object.assign(run, patch); return Promise.resolve({ error: null }).then(resolve); } };
        return query;
      },
      async rpc(name: string, args: Record<string, unknown>) {
        if (name === "claim_course_delivery_run") return { data: true, error: null };
        assert.equal(name, "commit_course_source_delivery_unit");
        assert.equal(reviews, scenario === "respaldo-recuperado" ? 2 : 1); assert.equal(args.p_receipt, id);
        commits++; workspace.document = args.p_document as typeof workspace.document;
        return { data: workspace.revision + 1, error: null };
      },
    } as unknown as SupabaseClient;
    await executeDeliveryRun(database, id, async (_admin, snapshot, _unit, _deadline, correction) => {
      calls++;
      if (scenario === "sin-tiempo") now += 400_000;
      assert.equal(snapshot.snapshot.settings.model.model_name, "gpt-5.6-luna");
      assert.equal(snapshot.snapshot.settings.prompt.version, "fijado");
      if (calls === 1) assert.equal(correction, undefined);
      else if (calls === 2) assert.match(correction || "", /Relaciona/);
      else assert.match(correction || "", /El manual no respalda la afirmación de la actividad/);
      return { output: calls === 1 || scenario === "rechazado" ? plan : valid, model: "gpt-5.6-luna" };
    });
    const success = scenario === "corregido" || scenario === "respaldo-recuperado";
    const reviewedTwice = scenario === "sin-respaldo" || scenario === "respaldo-recuperado";
    assert.equal(calls, scenario === "sin-tiempo" ? 1 : reviewedTwice ? 3 : 2);
    assert.equal(commits, success ? 1 : 0);
    assert.equal(reviews, scenario === "rechazado" || scenario === "sin-tiempo" ? 0 : reviewedTwice ? 2 : 1);
    assert.equal(run.status, success ? "COMPLETED" : "FAILED");
    if (!success) assert.deepEqual(workspace.document, original);
    if (scenario === "rechazado") assert.match(run.last_error, /INVALID_OUTPUT.*Relaciona/);
    if (scenario === "sin-respaldo") assert.match(run.last_error, /UNSUPPORTED_OUTPUT/);
    if (success) {
      // El plan confirmado invalida los materiales de su sesión y la aprobación previa del plan.
      assert.deepEqual(workspace.document.plans[id], valid);
      assert.equal(workspace.document.stalePlans.includes(id), false);
      assert.equal(workspace.document.staleMaterials.includes(id), true);
      assert.equal(workspace.document.planApproval, null);
      assert.equal(workspace.document.materialsApproval, null);
    }
  });
}

test("worker de agenda: la agenda generada pasa por el respaldo antes de guardarse", async context => {
  const requireSibling = createRequire(__filename);
  const sourceService = requireSibling("../../course-sources/course-source-generation.service");
  const repository = requireSibling("../services/delivery-repository");
  const fixture = documentFixture();
  const { workspace, id } = fixture;
  workspace.document.config.sessionCount = 1;
  const run = { id, artifact_id: id, organization_id: id, operation: "AGENDA", expected_revision: workspace.revision,
    snapshot: { document: structuredClone(workspace.document), context: fixture.context, locked: [],
      settings: { model: { model_name: "gpt-5.6-luna", fallback_model: null }, prompt: { version: "fijado" } } },
    units: [{ id, ready: false }], status: "QUEUED", last_error: "" };
  context.mock.method(requireSibling("../config/delivery-enabled"), "deliveryEnabled", () => true);
  context.mock.method(repository, "readDeliveryRunInputs", async () => fixture.context);
  context.mock.method(repository, "readDeliveryWorkspace", async () => workspace);
  context.mock.method(sourceService, "prepareCourseGeneration", async () => ({ sources: [] }));
  const reviewed: unknown[] = [];
  context.mock.method(sourceService, "attestCourseGeneration", async (_admin: unknown, _sources: unknown, output: unknown) => { reviewed.push(structuredClone(output)); return id; });
  let committed: Record<string, unknown> | null = null;
  const database = {
    from() {
      let patch: object | undefined;
      const query = { select: () => query, eq: () => query,
        update(value: object) { patch = value; return query; },
        single: async () => ({ data: run, error: null }),
        then(resolve: (result: unknown) => unknown) { Object.assign(run, patch); return Promise.resolve({ error: null }).then(resolve); } };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      if (name === "claim_course_delivery_run") return { data: true, error: null };
      assert.equal(name, "commit_course_source_delivery_unit");
      committed = args;
      return { data: workspace.revision + 1, error: null };
    },
  } as unknown as SupabaseClient;
  const generated = { sessions: [{ title: "Sesión generada", minutes: 60, objectives: ["Aplicar"], evidence: "Caso resuelto",
    coverage: [{ lessonId: "lesson", scope: "Completo", review: false }] }] };
  await executeDeliveryRun(database, id, async () => ({ output: generated, model: "gpt-5.6-luna" }));
  assert.equal(run.status, "COMPLETED", run.last_error);
  assert.ok(committed, "La agenda se guarda");
  const document = (committed as unknown as { p_document: typeof workspace.document; p_receipt: string }).p_document;
  assert.equal((committed as unknown as { p_receipt: string }).p_receipt, id);
  assert.deepEqual(reviewed, [document.agenda]);
  assert.deepEqual(document.stalePlans, document.agenda.map(session => session.id));
  assert.deepEqual(document.staleMaterials, document.agenda.map(session => session.id));
  assert.equal(document.planApproval, null);
});
