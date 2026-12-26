import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeDeliveryRun } from "../services/delivery-generation";
import { deliveryHash } from "../lib/delivery-hash";
import { emptyDeliveryDocument, type SessionPlan } from "../types/delivery.schemas";
import { CourseSourceError } from "../../course-sources/course-source-error";
import { documentFixture, hybridDocumentFixture } from "./delivery-documents.fixture";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import type { DeliveryRunUnit } from "../services/delivery-commands";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";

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
          const matches = Object.entries(filters).every(([key, value]) => (run as unknown as Record<string, unknown>)[key] === value);
          if (matches) Object.assign(run, patch);
          return { data: matches ? { id: run.id } : null, error: null };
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
    assert.match((run.units[1] as DeliveryRunUnit).error!, /TIMEOUT/);
    assert.equal((run.units[1] as DeliveryRunUnit).generating, false);
    assert.equal((run.units[1] as DeliveryRunUnit).retryable, undefined);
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

/** Doble con filas separadas del worker: comprueba las guardas y el progreso persistido. */
function prepararPlanes(t: TestContext) {
  const { id, session, plan, context, workspace } = documentFixture();
  workspace.document.agenda = [1, 2, 3].map(numero => ({ ...structuredClone(session),
    id: `10000000-0000-4000-8000-00000000000${numero}`, title: `Sesión ${numero}` }));
  workspace.document.plans = {};
  const run = { id, artifact_id: id, organization_id: id, operation: "PLAN" as "PLAN" | "AGENDA",
    status: "QUEUED", lease_token: null as string | null, lease_expires_at: null as string | null,
    expected_revision: workspace.revision, last_error: null as string | null,
    units: workspace.document.agenda.map(item => ({ id: item.id, ready: false } as DeliveryRunUnit)),
    snapshot: { document: structuredClone(workspace.document), context: structuredClone(context),
      settings: { model: { model_name: "gpt-4o", fallback_model: null } } } };
  let ahora = Date.now();
  t.mock.method(Date, "now", () => ahora);
  const requireSibling = createRequire(__filename);
  const repository = requireSibling("../services/delivery-repository");
  const fuentes = requireSibling("../../course-sources/course-source-generation.service");
  t.mock.method(requireSibling("../config/delivery-enabled"), "deliveryEnabled", () => true);
  t.mock.method(repository, "readDeliveryRunInputs", async () => structuredClone(context));
  t.mock.method(repository, "readDeliveryWorkspace", async () => structuredClone(workspace));
  t.mock.method(repository, "readDeliveryRevision", async () => ({ revision: workspace.revision, mode: workspace.document.config.mode }));
  t.mock.method(fuentes, "prepareCourseGeneration", async () => null);
  t.mock.method(fuentes, "attestCourseGeneration", async () => null);
  const eventos: { event: string; detail: unknown }[] = [];
  t.mock.method(requireSibling("../../../lib/server/operational-logger"), "createOperationalLogger", () => ({
    info: (event: string, detail: unknown) => { eventos.push({ event, detail }); },
    error: (event: string, detail: unknown) => { eventos.push({ event, detail }); },
  }));
  const escrituras: { valores: Record<string, unknown>; filtros: Record<string, unknown>; limites: Record<string, string> }[] = [];
  let alGuardar = () => {};
  let antesDeEncolar = () => {};
  let errorGuardado: unknown = null;
  const database = {
    from(tabla: string) {
      assert.equal(tabla, "course_delivery_runs");
      let valores: Record<string, unknown> | undefined;
      const filtros: Record<string, unknown> = {};
      const limites: Record<string, string> = {};
      const resultado = () => {
        if (!valores) return { data: structuredClone(run), error: null };
        if (valores.status === "QUEUED") antesDeEncolar();
        escrituras.push({ valores: structuredClone(valores), filtros: { ...filtros }, limites: { ...limites } });
        const fila = run as unknown as Record<string, unknown>;
        const coincide = Object.entries(filtros).every(([campo, valor]) => fila[campo] === valor)
          && Object.entries(limites).every(([campo, valor]) => typeof fila[campo] === "string" && fila[campo] > valor);
        if (coincide) Object.assign(run, structuredClone(valores));
        return { data: coincide ? { id } : null, error: null };
      };
      const consulta = {
        select() { return consulta; },
        update(patch: Record<string, unknown>) { valores = patch; return consulta; },
        eq(campo: string, valor: unknown) { filtros[campo] = valor; return consulta; },
        gt(campo: string, valor: string) { limites[campo] = valor; return consulta; },
        async single() { return resultado(); }, async maybeSingle() { return resultado(); },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(resultado()).then(resolve); },
      };
      return consulta;
    },
    async rpc(nombre: string, args: Record<string, unknown>) {
      if (nombre === "claim_course_delivery_run") {
        if (run.status !== "QUEUED") return { data: false, error: null };
        run.status = "RUNNING"; run.lease_token = String(args.p_token);
        run.lease_expires_at = new Date(ahora + 720_000).toISOString();
        return { data: true, error: null };
      }
      assert.equal(nombre, "commit_course_delivery_unit", "PLAN y AGENDA no usan RPC de materiales");
      if (errorGuardado) return { data: null, error: errorGuardado };
      assert.equal(args.p_token, run.lease_token);
      assert.equal(run.expected_revision, workspace.revision);
      assert.equal(run.status, "RUNNING");
      assert.ok(Date.parse(run.lease_expires_at!) > ahora);
      workspace.document = structuredClone(args.p_document) as typeof workspace.document;
      run.units = structuredClone(args.p_units) as DeliveryRunUnit[];
      workspace.revision++; run.expected_revision++;
      alGuardar();
      return { data: workspace.revision, error: null };
    },
  } as unknown as SupabaseClient;
  const generadas: string[] = [];
  const generar: NonNullable<Parameters<typeof executeDeliveryRun>[2]> = async (_admin, _run, unit) => {
    generadas.push(unit.id);
    return { output: structuredClone(plan), model: "gpt-4o" };
  };
  return { id, run, workspace, context, plan, database, generar, generadas, eventos, escrituras,
    avanzar: (ms: number) => { ahora += ms; },
    alGuardar: (callback: () => void) => { alGuardar = callback; },
    antesDeEncolar: (callback: () => void) => { antesDeEncolar = callback; },
    fallarGuardado: (error: unknown) => { errorGuardado = error; },
  };
}

test("PLAN reencola por presupuesto, conserva lo guardado y continúa únicamente remaining", async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  const primero = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(primero.status, "QUEUED");
  assert.deepEqual(primero.remaining, f.run.units.slice(1).map(unit => unit.id));
  assert.equal(f.run.units[0].ready, true);
  const guardado = structuredClone(f.workspace.document.plans[f.id]);
  const escritura = f.escrituras.find(item => item.valores.status === "QUEUED")!;
  assert.deepEqual(escritura.filtros, { id: f.id, organization_id: f.id, artifact_id: f.id,
    status: "RUNNING", lease_token: escritura.filtros.lease_token, expected_revision: f.workspace.revision });
  assert.equal(typeof escritura.filtros.lease_token, "string");
  assert.equal(escritura.limites.lease_expires_at, escritura.valores.updated_at);
  assert.equal(f.run.lease_token, null);
  assert.equal(f.run.lease_expires_at, null);
  assert.deepEqual(f.eventos.filter(item => item.event === "ejecucion_reencolada"), [
    { event: "ejecucion_reencolada", detail: { operation: "PLAN", pending: 2 } },
  ]);
  f.alGuardar(() => {});
  const segundo = await executeDeliveryRun(f.database, f.id, f.generar, primero.remaining);
  assert.equal(segundo.status, "COMPLETED");
  assert.deepEqual(f.generadas, f.run.units.map(unit => unit.id));
  assert.deepEqual(f.workspace.document.plans[f.id], guardado);
});

test("PLAN omite fallidas en la continuación automática y las recupera al reanudar sin remaining", async t => {
  const f = prepararPlanes(t);
  const fallida = f.run.units[0];
  fallida.error = "Error anterior";
  fallida.retryable = false; // Un campo histórico no limita los reintentos de PLAN.
  const pendientes = f.run.units.slice(1).map(unit => unit.id);
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar, pendientes)).status, "FAILED");
  assert.deepEqual(f.generadas, pendientes);
  assert.equal(f.run.units[0].error, "Error anterior");
  f.run.status = "QUEUED";
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "COMPLETED");
  assert.deepEqual(f.generadas, [...pendientes, fallida.id]);
  assert.equal(f.run.units[0].error, undefined);
});

test("PLAN redespacha solo la tercera sesión si la segunda falló antes de agotar el presupuesto", async t => {
  const f = prepararPlanes(t);
  const segunda = f.run.units[1].id;
  const primero = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    const salida = await f.generar(admin, run, unit);
    if (unit.id === segunda) {
      f.avanzar(330_000);
      throw new DOMException("Contenido privado", "TimeoutError");
    }
    return salida;
  });
  assert.equal(primero.status, "QUEUED");
  assert.deepEqual(primero.remaining, [f.run.units[2].id]);
  const error = f.run.units[1].error;
  assert.match(error!, /TIMEOUT/);
  const segundo = await executeDeliveryRun(f.database, f.id, f.generar, primero.remaining);
  assert.equal(segundo.status, "FAILED");
  assert.deepEqual(f.generadas, f.run.units.map(unit => unit.id));
  assert.equal(f.run.units[1].error, error);
  assert.equal(f.run.last_error, error);
  assert.deepEqual(f.run.units.map(unit => unit.ready), [true, false, true]);
});

for (const etapa of ["generación", "validación", "respaldo"] as const) test(`PLAN continúa tras fallo recuperable de ${etapa} en la segunda sesión`, async t => {
  const f = prepararPlanes(t);
  const segunda = f.run.units[1].id;
  if (etapa === "respaldo") {
    t.mock.method(createRequire(__filename)("../../course-sources/course-source-generation.service"), "attestCourseGeneration", async (_admin: unknown, _sources: unknown, plan: SessionPlan) => {
      if (plan.blocks[0].purpose === "Sesión segunda") throw new CourseSourceError(409, "Contenido privado", "UNSUPPORTED_OUTPUT");
      return null;
    });
  }
  const resultado = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    const salida = await f.generar(admin, run, unit);
    if (unit.id === segunda) {
      if (etapa === "generación") throw new DOMException("Contenido privado", "TimeoutError");
      if (etapa === "validación") return { ...salida, output: {} };
      return { ...salida, output: { ...f.plan, blocks: [{ ...f.plan.blocks[0], purpose: "Sesión segunda" }] } };
    }
    return salida;
  });
  assert.equal(resultado.status, "FAILED");
  assert.deepEqual([...new Set(f.generadas)], f.run.units.map(unit => unit.id));
  assert.deepEqual(f.run.units.map(unit => unit.ready), [true, false, true]);
  assert.deepEqual(f.run.units.map(unit => Boolean(unit.error)), [false, true, false]);
  assert.ok(f.workspace.document.plans[f.run.units[2].id]);
  assert.equal(f.workspace.document.plans[segunda], undefined);
  assert.ok(f.run.units.every(unit => !unit.generating && unit.retryable === undefined));
  assert.match(f.run.last_error!, etapa === "generación" ? /TIMEOUT/ : etapa === "validación" ? /INVALID_OUTPUT/ : /UNSUPPORTED_OUTPUT/);
  assert.doesNotMatch(JSON.stringify(f.run.units) + f.run.last_error, /Contenido privado/);
});

for (const causa of ["acceso", "preparación", "persistencia", "entradas cambiadas"] as const) test(`PLAN detiene el lote por ${causa} y conserva la primera sesión`, async t => {
  const f = prepararPlanes(t);
  const segunda = f.run.units[1].id;
  if (causa === "preparación" || causa === "entradas cambiadas") {
    t.mock.method(createRequire(__filename)("../services/delivery-repository"), "readDeliveryRunInputs", async () => {
      if (f.run.units[0].ready) {
        if (causa === "preparación") throw new Error("Contenido privado");
        return { ...f.context, syllabusHash: "distinto" };
      }
      return structuredClone(f.context);
    });
  }
  f.alGuardar(() => { if (causa === "persistencia") f.fallarGuardado(new Error("Guardado privado")); });
  const resultado = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    const salida = await f.generar(admin, run, unit);
    if (unit.id === segunda && causa === "acceso") throw { status: 401, message: "Credencial privada" };
    return salida;
  });
  assert.equal(resultado.status, "FAILED");
  assert.equal(f.run.units[0].ready, true);
  assert.ok(f.workspace.document.plans[f.id]);
  assert.equal(f.run.units[1].ready, false);
  assert.ok(f.run.units[1].error);
  assert.equal(f.run.units[1].generating, false);
  assert.equal(f.run.units[2].attempts, undefined);
  assert.ok(!f.generadas.includes(f.run.units[2].id));
  assert.match(f.run.last_error!, causa === "acceso" ? /PROVIDER_CONFIGURATION/ : causa === "entradas cambiadas" ? /INPUT_CHANGED/ : causa === "persistencia" ? /Guardado/ : /Preparación/);
  assert.doesNotMatch(JSON.stringify(f.run.units) + f.run.last_error, /Contenido privado|Guardado privado|Credencial privada/);
  assert.ok(f.run.units.every(unit => unit.retryable === undefined));
});

for (const guarda of ["status", "lease_token", "expected_revision", "lease_expires_at", "organization_id", "artifact_id"] as const) test(`PLAN no reencola si cambia ${guarda}`, async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  f.antesDeEncolar(() => {
    if (guarda === "expected_revision") f.run.expected_revision++;
    else if (guarda === "lease_expires_at") f.run.lease_expires_at = "2000-01-01T00:00:00.000Z";
    else f.run[guarda] = guarda === "status" ? "CANCELLED" : "sustituido";
  });
  const resultado = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(resultado.status, "NOT_CLAIMED");
  assert.notEqual(f.run.status, "QUEUED");
  assert.deepEqual(f.generadas, [f.id]);
  assert.ok(!f.eventos.some(item => item.event === "ejecucion_reencolada"));
});

test("PLAN conserva PAUSED sin procesar unidades y no crea una cadena vacía", async t => {
  const f = prepararPlanes(t);
  t.mock.method(createRequire(__filename)("../config/delivery-enabled"), "deliveryEnabled", () => {
    f.avanzar(DELIVERY_LIMITS.runBudgetMs); return true;
  });
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "PAUSED");
  assert.equal(f.run.status, "PAUSED");
  assert.deepEqual(f.generadas, []);
  assert.ok(!f.escrituras.some(item => item.valores.status === "QUEUED"));
});

test("PLAN pasa a FAILED con unidad procesada y sin pendientes cuando solo quedan fallidas", async t => {
  const f = prepararPlanes(t);
  f.run.units = f.run.units.slice(0, 1);
  const resultado = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    await f.generar(admin, run, unit);
    f.avanzar(330_000);
    throw new DOMException("Contenido privado", "TimeoutError");
  });
  assert.equal(resultado.status, "FAILED");
  assert.equal(f.run.status, "FAILED");
  assert.match(f.run.units[0].error!, /TIMEOUT/);
  assert.match(f.run.last_error!, /TIMEOUT/);
  assert.ok(!f.escrituras.some(item => item.valores.status === "QUEUED"));
});

for (const conError of [true, false]) test(`PLAN cierra PAUSED como FAILED sin mensaje de pausa ${conError ? "con error de sesión" : "con diagnóstico genérico"}`, async t => {
  const f = prepararPlanes(t);
  f.run.units[0].ready = true;
  if (conError) f.run.units[1].error = "Generación · TIMEOUT: Error de la sesión anterior.";
  f.alGuardar(() => f.avanzar(330_000));
  const resultado = await executeDeliveryRun(f.database, f.id, f.generar, [f.run.units[2].id]);
  assert.equal(resultado.status, "FAILED");
  assert.equal(f.run.status, "FAILED");
  assert.deepEqual(f.run.units.map(unit => unit.ready), [true, false, true]);
  assert.equal(f.run.last_error, conError ? f.run.units[1].error : "Revisa las sesiones con errores.");
  assert.doesNotMatch(f.run.last_error!, /pausa|reanuda/i);
  assert.ok(!f.escrituras.some(item => item.valores.status === "QUEUED"));
});

test("AGENDA conserva el fallo de lote sin persistir errores por sesión ni reencolar", async t => {
  const f = prepararPlanes(t);
  f.run.operation = "AGENDA";
  f.run.units = [{ id: "agenda", ready: false }];
  const resultado = await executeDeliveryRun(f.database, f.id, async () => {
    throw new DOMException("Contenido privado", "TimeoutError");
  }, []);
  assert.equal(resultado.status, "FAILED");
  assert.match(f.run.last_error!, /TIMEOUT/);
  assert.equal(f.run.units[0].error, undefined);
  assert.equal(f.run.units[0].attempts, undefined);
  assert.ok(!f.escrituras.some(item => item.valores.units || item.valores.status === "QUEUED"));
});

for (const cancelar of [false, true]) test(`el job de PLAN ${cancelar ? "no redespacha al perder la reserva" : "redespacha QUEUED con remaining"}`, async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  if (cancelar) f.antesDeEncolar(() => { f.run.status = "CANCELLED"; });
  const despachos: unknown[] = [];
  const { handler } = load<{ handler: (event: { httpMethod: string }) => Promise<{ statusCode: number; body: string }> }>("netlify/functions/course-delivery-background.ts", {
    "./shared/http": {
      parseVerifiedBackgroundBody: async () => ({ runId: f.id, remaining: f.run.units.map(unit => unit.id) }),
      jsonResponse: (body: unknown, statusCode = 200) => ({ statusCode, body: JSON.stringify(body) }),
    },
    "./shared/bootstrap": { createServiceRoleClient: () => f.database },
    "../../src/domains/course-delivery/services/delivery-generation": {
      executeDeliveryRun: (admin: SupabaseClient, runId: string, _generate: unknown, remaining?: string[]) => {
        assert.deepEqual(remaining, f.run.units.map(unit => unit.id));
        return executeDeliveryRun(admin, runId, f.generar, remaining);
      },
    },
    "../../src/lib/server/background-request-environment": { shouldDispatchBackgroundInProcess: () => false },
    "../../src/domains/course-delivery/lib/delivery-failure-summary": { deliveryFailureSummary },
    "../../src/lib/server/operational-logger": { createOperationalLogger: () => ({ error() {} }) },
    "../../src/lib/server/background-function-client": {
      dispatchBackgroundFunctionJson: async (name: string, payload: unknown) => { despachos.push({ name, payload: structuredClone(payload) }); },
    },
  }, { process: { env: {} } });
  const respuesta = await handler({ httpMethod: "POST" });
  assert.equal(respuesta.statusCode, 200);
  assert.equal(JSON.parse(respuesta.body).status, cancelar ? "NOT_CLAIMED" : "QUEUED");
  assert.deepEqual(despachos, cancelar ? [] : [{ name: "course-delivery-background",
    payload: { runId: f.id, remaining: f.run.units.slice(1).map(unit => unit.id) } }]);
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
  testContext.mock.method(repository, "readDeliveryRunInputs", async () => context);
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
