import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeDeliveryRun } from "../services/delivery-generation";
import { deliveryHash } from "../lib/delivery-hash";
import { emptyDeliveryDocument, type SessionPlan } from "../types/delivery.schemas";
import { CourseSourceError } from "../../course-sources/course-source-error";
import { documentFixture, hybridDocumentFixture } from "./delivery-documents.fixture";

test("worker conserva unidades guardadas y reanuda solo pendientes con la configuración fijada", async () => {
  const previous = process.env.SYNCHRONOUS_COURSES_ENABLED;
  process.env.SYNCHRONOUS_COURSES_ENABLED = "true";
  const modules = [{ title: "Módulo", lessons: [{ id: "lesson", title: "Lección", objective_specific: "Aplicar" }] }];
  const document = emptyDeliveryDocument();
  document.config.mode = "SYNCHRONOUS"; document.syllabusHash = deliveryHash(modules);
  document.agenda = ["first", "second"].map((id, index) => ({
    id: `10000000-0000-4000-8000-00000000000${index + 1}`, title: id, minutes: 90,
    objectives: ["Aplicar"], evidence: "Caso", coverage: [{ lessonId: "lesson", scope: id, review: false }],
  }));
  const workspace = { artifact_id: "course", organization_id: "org", revision: 1, document };
  const run = {
    id: "run", artifact_id: "course", organization_id: "org", operation: "PLAN",
    status: "QUEUED", lease_token: null as string | null, expected_revision: 1,
    snapshot: { document: structuredClone(document), context: { title: "Curso", modules, lessons: [], syllabusHash: deliveryHash(modules), nexusHash: deliveryHash(null), sourcesHash: deliveryHash([]), sources: [] },
      settings: { model: { model_name: "gpt-4o", fallback_model: null, temperature: 0.3, thinking_level: "medium" }, settingType: "SYNCHRONOUS_PLAN", inherited: false, modelSource: "organization", prompt: { content: "PROMPT_FIJADO", version: "1.0.1", source: "organization", code: "SYNCHRONOUS_PLAN" }, hash: "original" } },
    units: document.agenda.map(session => ({ id: session.id, ready: false })),
  };
  const database = {
    from(table: string) {
      let patch: Record<string, unknown> | null = null;
      const filters: Record<string, unknown> = {};
      const result = () => {
        if (patch) {
          if (Object.entries(filters).every(([key, value]) => (run as unknown as Record<string, unknown>)[key] === value)) Object.assign(run, patch);
          return { data: null, error: null };
        }
        const records: Record<string, unknown> = { artifacts: { id: "course", organization_id: "org", idea_central: "Curso" }, syllabus: { modules, state: "STEP_APPROVED" }, instructional_plans: null, materials: null, curation: null, course_delivery_workspaces: workspace, course_delivery_runs: run };
        return { data: structuredClone(records[table] || null), error: null };
      };
      const query = {
        select() { return query; }, update(value: Record<string, unknown>) { patch = value; return query; },
        eq(key: string, value: unknown) { filters[key] = value; return query; },
        async single() { return result(); }, async maybeSingle() { return result(); },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(result()).then(resolve); },
      };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      if (name === "claim_course_delivery_run") {
        if (run.status !== "QUEUED") return { data: false, error: null };
        run.status = "RUNNING"; run.lease_token = String(args.p_token);
        return { data: true, error: null };
      }
      if (name === "commit_course_delivery_unit") {
        if (run.lease_token !== args.p_token || run.expected_revision !== workspace.revision) return { data: null, error: { message: "STALE" } };
        workspace.document = structuredClone(args.p_document) as typeof document;
        workspace.revision++; run.expected_revision++;
        run.units = structuredClone(args.p_units) as typeof run.units;
        return { data: workspace.revision, error: null };
      }
      throw new Error("RPC no esperada");
    },
  } as unknown as SupabaseClient;
  const plan: SessionPlan = { blocks: [{ id: "case", purpose: "Aplicar", minutes: 90, explanation: "Explicación", activity: "Caso", criteria: ["Justifica"], resources: ["Fuente"] }], nexusLinks: [] };
  const generated: string[] = [];
  try {
    await executeDeliveryRun(database, "run", async (_admin, snapshot, unit) => {
      assert.equal(snapshot.snapshot.settings.prompt.content, "PROMPT_FIJADO");
      generated.push(unit.id);
      if (unit.id === document.agenda[1].id) throw new DOMException("Texto privado del proveedor", "TimeoutError");
      return { output: plan, model: "gpt-4o" };
    });
    assert.equal(run.status, "FAILED");
    const failure = (run as typeof run & { last_error: string }).last_error;
    assert.match(failure, /Generación de contenido · TIMEOUT/);
    assert.match(failure, /90 segundos/);
    assert.doesNotMatch(failure, /Texto privado/);
    assert.equal(run.units[0].ready, true); assert.equal(run.units[1].ready, false);
    assert.ok(workspace.document.plans[document.agenda[0].id]);
    run.status = "QUEUED";
    await executeDeliveryRun(database, "run", async (_admin, snapshot, unit) => {
      assert.equal(snapshot.snapshot.settings.prompt.version, "1.0.1");
      generated.push(unit.id); return { output: plan, model: "gpt-4o" };
    });
    assert.equal(run.status, "COMPLETED");
    assert.equal(generated.filter(id => id === document.agenda[0].id).length, 1);
    assert.equal(generated.filter(id => id === document.agenda[1].id).length, 2);
    assert.ok(run.units.every(unit => unit.ready));
  } finally {
    if (previous === undefined) delete process.env.SYNCHRONOUS_COURSES_ENABLED;
    else process.env.SYNCHRONOUS_COURSES_ENABLED = previous;
  }
});

for (const scenario of ["refuerzo", "varios campos", "formato", "editorial", "respaldo", "doble corrección", "rechazo persistente", "continuación", "cancelación", "cancelación durante síntesis", "iteración diapositivas", "diagnostico respaldo"]) test(`el worker de materiales gestiona ${scenario}`, async (testContext) => {
  const multiple = scenario === "varios campos";
  const follow = multiple || scenario === "refuerzo";
  const format = scenario === "formato";
  const double = scenario === "doble corrección";
  const persistent = scenario === "rechazo persistente";
  const editorial = scenario === "editorial" || double;
  const slideHints: (string | undefined)[] = [];
  const groundingDiagnostic = scenario === "diagnostico respaldo";
  const slidesOnly = scenario === "iteración diapositivas" || groundingDiagnostic;
  const cancelDuringCopy = scenario === "cancelación durante síntesis";
  let cancelled = false;
  const limited = scenario === "continuación" || scenario === "cancelación";
  let now = Date.now();
  testContext.mock.method(Date, "now", () => now);
  const requireSibling = createRequire(__filename);
  const sourceService = requireSibling("../../course-sources/course-source-generation.service");
  const repository = requireSibling("../services/delivery-repository");
  // Esta prueba aísla la reparación y el commit del worker. La síntesis tiene regresiones propias.
  testContext.mock.method(requireSibling("../services/session-slide-copy"), "synthesizeSessionSlideCopy",
    async ({ material, iterationInstructions }: { material: { slides: { title: string }[] }; iterationInstructions?: string }) => {
      slideHints.push(iterationInstructions);
      if (cancelDuringCopy) cancelled = true;
      if (slidesOnly) {
        assert.equal(iterationInstructions, "Desarrolla mejor los criterios.");
        return material.slides.map(slide => ({ ...slide, title: "Criterios desarrollados" }));
      }
      return material.slides;
    });
  const { id, context, workspace, material } = editorial ? hybridDocumentFixture() : documentFixture();
  const run = { id, operation: "MATERIALS", artifact_id: id, organization_id: id,
    expected_revision: workspace.revision, units: [{ id, ready: false }], snapshot: { document: workspace.document,
      ...(slidesOnly ? { slideIteration: { sessionId: id, instructions: "Desarrolla mejor los criterios." } } : {}),
      context: structuredClone(context), settings: { model: { model_name: "gpt-4o", fallback_model: null } } } };
  const rest = limited ? [{ id: "siguiente", ready: false }] : [];
  run.units.push(...rest);
  const receipt = "10000000-0000-4000-8000-000000000002";
  if (follow) material.documents!.followUp = { applicable: true, reason: "Repasar el caso", content: "Dato no respaldado" };
  const rejected = structuredClone(material);
  rejected.concepts[0].explanation = editorial ? "Requiere revisión humana" : "Afirmación sin respaldo";
  const reviewed: unknown[] = [];
  testContext.mock.method(requireSibling("../config/delivery-enabled"), "deliveryEnabled", () => true);
  testContext.mock.method(repository, "readDeliveryContext", async () => context);
  testContext.mock.method(repository, "readDeliveryWorkspace", async () => workspace);
  testContext.mock.method(sourceService, "prepareCourseGeneration", async () => ({ sources: [] }));
  testContext.mock.method(sourceService, "attestCourseGeneration", async (_admin: unknown, _context: unknown, output: typeof material, _models: unknown, _deadline: unknown, onUnsupported?: (detail: string, changes?: unknown[]) => void) => {
    reviewed.push(output);
    if (follow && reviewed.length === 1) {
      onUnsupported?.("[CAMPO: documents.followUp.content] Motivo privado", multiple ? [
        { path: "documents.followUp.content", original: "Dato no respaldado", replacement: "Retoma la actividad y revisa tu respuesta." },
        { path: "slides[0].notes", original: "NOTA_RESERVADA", replacement: "Invita a contrastar las respuestas." },
      ] : []);
      throw new CourseSourceError(409, "Rechazado", "UNSUPPORTED_OUTPUT");
    }
    if (groundingDiagnostic || persistent || (double && reviewed.length === 1)) {
      onUnsupported?.("[CAMPO: slides[0].points[0]] [CAMPO: activities[0].answer] Motivo privado");
      throw new CourseSourceError(409, "Rechazado", "UNSUPPORTED_OUTPUT");
    }
    if (output.concepts[0].explanation === rejected.concepts[0].explanation) throw new CourseSourceError(409, "Rechazado", "UNSUPPORTED_OUTPUT");
    return receipt;
  });
  let queued = false;
  const updates = { eq: () => updates, gt: () => updates, select: () => updates, maybeSingle: async () => ({ data: cancelled || queued && scenario === "cancelación" ? null : { id }, error: null }) };
  const database = {
    from() {
      return { select: () => ({ eq: () => ({ single: async () => ({ data: run, error: null }) }) }),
        update: (values: { status?: string }) => { queued = values.status === "QUEUED"; return updates; } };
    },
    async rpc(name: string, payload: Record<string, unknown>) {
      if (name === "claim_course_delivery_run") return { data: true, error: null };
      if (name === "take_delivery_material_retry") return { data: null, error: null };
      if (name === "finish_delivery_material_run") return { data: cancelled ? "NOT_CLAIMED" : payload.p_status, error: null };
      assert.equal(name, "commit_course_source_delivery_unit");
      if (cancelled) throw new Error("DELIVERY_STALE_RUN");
      assert.equal(payload.p_receipt, receipt);
      assert.deepEqual(payload.p_units, [{ id, ready: true, model: "gpt-4o", generating: false, attempts: 1 }, ...rest]);
      if (limited) now += 300_000;
      if (follow) {
        const saved = (payload.p_document as typeof workspace.document).materials[id];
        assert.match(saved.documents!.followUp.content, /Retoma la actividad/);
        assert.deepEqual(saved, reviewed[1]);
        if (multiple) assert.equal(saved.slides[0].notes, "Invita a contrastar las respuestas.");
        else assert.deepEqual(saved.slides, material.slides);
        return { data: workspace.revision + 1, error: null };
      }
      assert.deepEqual((payload.p_document as typeof workspace.document).materials[id], slidesOnly
        ? { ...material, slides: material.slides.map(slide => ({ ...slide, title: "Criterios desarrollados" })) }
        : material);
      return { data: workspace.revision + 1, error: null };
    },
  } as unknown as SupabaseClient;
  const corrections: (string | undefined)[] = [];
  const result = await executeDeliveryRun(database, id, async (_admin, _run, _unit, _deadline, correction) => {
    corrections.push(correction);
    if (format && !correction) return { output: { ...material, activities: [] }, model: "gpt-4o" };
    if (follow) return { output: material, model: "gpt-4o" };
    return { output: correction || cancelDuringCopy ? material : rejected, model: "gpt-4o" };
  });
  if (follow || format) {
    assert.equal(result.status, "COMPLETED");
    assert.equal(corrections.length, follow ? 1 : 2);
    assert.equal(reviewed.length, follow ? 2 : 1);
    if (format) assert.match(corrections[1]!, /activities/);
    else assert.equal(material.documents!.followUp.content, "Dato no respaldado");
    return;
  }
  if (double || persistent) {
    assert.equal(corrections.length, double ? 3 : 2);
    assert.equal(reviewed.length, 2);
    assert.match(corrections.at(-1)!, /activities\[0\].answer/);
    assert.doesNotMatch(corrections.at(-1)!, /Motivo privado/);
    assert.match(slideHints.at(-1)!, /slides\[0\].points/);
    assert.doesNotMatch(slideHints.at(-1)!, /activities|Motivo privado/);
    assert.equal(result.status, double ? "COMPLETED" : "FAILED");
    assert.equal(run.units[0].ready, double);
    return;
  }
  if (groundingDiagnostic) {
    assert.equal(result.status, "FAILED");
    assert.equal(run.units[0].ready, false);
    assert.equal(corrections.length, 0);
    assert.match((run.units[0] as typeof run.units[0] & { error: string }).error, /Campos rechazados: slides/);
    assert.doesNotMatch((run.units[0] as typeof run.units[0] & { error: string }).error, /Motivo privado/);
    assert.deepEqual(workspace.document.materials[id], material);
    return;
  }
  if (slidesOnly) {
    assert.equal(corrections.length, 0, "La iteración de slides no regenera conceptos ni actividades");
    assert.equal(result.status, "COMPLETED");
    assert.equal(run.units[0].ready, true);
    return;
  }
  if (cancelDuringCopy) {
    assert.equal(result.status, "NOT_CLAIMED");
    assert.equal(corrections.length, 1);
    assert.equal(run.units[0].ready, false);
    assert.deepEqual(workspace.document.materials[id], material, "La cancelación conserva el material confirmado");
    return;
  }
  assert.equal(corrections.length, 2);
  assert.equal(corrections[0], undefined);
  assert.match(corrections[1] || "", editorial ? /avisos internos/ : /sin respaldo/);
  assert.deepEqual(reviewed, editorial ? [material] : [rejected, material]);
  assert.equal(run.units[0].ready, true);
  assert.equal(queued, limited);
  assert.equal(result.status, limited ? scenario === "cancelación" ? "NOT_CLAIMED" : "QUEUED" : "COMPLETED");
  if (result.status === "QUEUED") assert.deepEqual(result.remaining, ["siguiente"]);
});
