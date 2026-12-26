import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeDeliveryRun } from "../services/delivery-generation";
import type { DeliveryRunInputs } from "../services/delivery-repository";
import { deliveryDocumentSchema, type DeliveryDocument } from "../types/delivery.schemas";
import { OTRA_ORGANIZACION } from "./delivery-input-reads.fixture";
import { prepararJob } from "./delivery-run-job.fixture";

function contar(valores: string[]) {
  return Object.fromEntries([...new Set(valores)].map(valor => [valor, valores.filter(item => item === valor).length]));
}

for (const operation of ["PLAN", "MATERIALS"] as const) test(`${operation}: tres unidades leen un documento, dos revisiones y conservan lo confirmado`, async t => {
  const f = await prepararJob(t, operation);
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "COMPLETED");
  assert.equal(f.documentos.length, 3);
  const campo = operation === "PLAN" ? "plans" : "materials";
  assert.deepEqual(f.documentos.map(documento => Object.keys(documento[campo])), f.run.units.map((_, indice) => f.run.units.slice(0, indice + 1).map(unit => unit.id)));
  const lecturas = f.consultas.filter(consulta => !consulta.valores);
  assert.deepEqual(contar(lecturas.map(consulta => consulta.tabla)), operation === "PLAN"
    ? { course_delivery_runs: 1, artifacts: 3, syllabus: 3, course_delivery_workspaces: 3 }
    : { course_delivery_runs: 1, artifacts: 6, syllabus: 3, instructional_plans: 3, curation: 3, curation_rows: 3, course_source_settings: 3, course_delivery_workspaces: 3 });
  assert.deepEqual(contar(f.rpcs.map(rpc => rpc.nombre)), operation === "PLAN"
    ? { claim_course_delivery_run: 1, commit_course_delivery_unit: 3 }
    : { claim_course_delivery_run: 1, take_delivery_material_retry: 4, commit_course_delivery_unit: 3, finish_delivery_material_run: 1 });
  assert.deepEqual(lecturas.filter(consulta => consulta.tabla === "course_delivery_workspaces").map(consulta => consulta.columnas), [
    "artifact_id,organization_id,revision,document", "revision,mode:document->config->>mode", "revision,mode:document->config->>mode",
  ]);
  const eventos = f.eventos.filter(item => item.event === "entradas_leidas");
  assert.deepEqual(eventos.map(item => item.detail.documento), ["completo", "revision", "revision"]);
  assert.deepEqual(eventos.map(item => item.detail.unitId), f.run.units.map(unit => unit.id));
  for (const { detail } of eventos) {
    assert.deepEqual(Object.keys(detail).sort(), ["documento", "durationMs", "operation", "unitId"]);
    assert.equal(detail.operation, operation); assert.equal(detail.durationMs, 0);
  }
});

test("el documento vigente conserva la salida parseada que se envió a la RPC", async t => {
  const f = await prepararJob(t);
  const parse = deliveryDocumentSchema.parse.bind(deliveryDocumentSchema);
  const normalizados: DeliveryDocument[] = [];
  t.mock.method(deliveryDocumentSchema, "parse", (entrada: unknown) => {
    const salida = parse(entrada);
    if (f.generadas.length) {
      if (f.documentos.length) assert.equal(salida.planInputHashes.normalizado, String(f.documentos.length));
      salida.planInputHashes.normalizado = String(f.documentos.length + 1);
      normalizados.push(salida);
    }
    return salida;
  });
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "COMPLETED");
  assert.equal(normalizados.length, 3);
  normalizados.forEach((documento, indice) => assert.equal(f.documentos[indice], documento, "La RPC recibe el mismo objeto parseado"));
  assert.equal(f.documentos[2].planInputHashes.normalizado, "3");
});

for (const [operation, cambio] of [["PLAN", "temario"], ["MATERIALS", "temario"], ["MATERIALS", "nexus"], ["MATERIALS", "fuentes"]] as const) test(`${operation} detecta ${cambio} cambiado entre unidades sin generar la siguiente`, async t => {
  const f = await prepararJob(t, operation);
  f.alConfirmar(() => {
    if (cambio === "temario") f.filas.syllabus[0].modules = [{ title: "Temario cambiado", lessons: [{ id: "lesson", title: "Otra lección" }] }];
    else if (cambio === "nexus") f.filas.instructional_plans[0].lesson_plans = [{ lesson_id: "distinta" }];
    else f.filas.curation_rows[0].columna_adicional = "Cambió una fila no aprobada que también integra la huella";
  });
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "FAILED");
  assert.match(f.run.last_error!, /INPUT_CHANGED/);
  assert.deepEqual(f.generadas, [f.id]);
  assert.equal(f.documentos.length, 1);
  assert.equal(f.run.units[0].ready, true);
});

test("una revisión sustituida entre unidades falla antes de llamar al modelo", async t => {
  const f = await prepararJob(t);
  f.alConfirmar(() => { f.workspace.revision++; });
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "FAILED");
  assert.match(f.run.last_error!, /INPUT_CHANGED/);
  assert.deepEqual(f.generadas, [f.id]);
  assert.equal(f.documentos.length, 1);
});

for (const operation of ["PLAN", "MATERIALS"] as const) test(`${operation}: una unidad fallida no sustituye el documento vigente de la siguiente`, async t => {
  const f = await prepararJob(t, operation);
  const segunda = f.run.units[1].id;
  const campo = operation === "PLAN" ? "plans" : "materials";
  const anterior = structuredClone(operation === "PLAN" ? f.plan : f.material);
  if (operation === "PLAN") f.workspace.document.plans[segunda] = structuredClone(f.plan);
  else f.workspace.document.materials[segunda] = structuredClone(f.material);
  t.mock.method(createRequire(__filename)("../../course-sources/course-source-generation.service"), "attestCourseGeneration", async (_admin: unknown, _fuentes: unknown, salida: { blocks?: { purpose: string }[]; concepts?: { explanation: string }[] }) => {
    if (salida.blocks?.[0].purpose === "Salida rechazada" || salida.concepts?.[0].explanation === "Salida rechazada") throw new DOMException("Error simulado", "TimeoutError");
    return null;
  });
  const resultado = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    if (unit.id !== segunda) return f.generar(admin, run, unit);
    f.generadas.push(unit.id);
    const output = operation === "PLAN" ? { ...f.plan, blocks: [{ ...f.plan.blocks[0], purpose: "Salida rechazada" }] }
      : { ...f.material, concepts: [{ ...f.material.concepts[0], explanation: "Salida rechazada" }] };
    return { output, model: "gpt-4o" };
  });
  assert.equal(resultado.status, "FAILED");
  assert.deepEqual(f.run.units.map(unit => unit.ready), [true, false, true]);
  assert.equal(f.documentos.length, 2);
  assert.deepEqual(f.documentos[1][campo][segunda], anterior);
  assert.ok(f.documentos[1][campo][f.id]);
  assert.ok(f.documentos[1][campo][f.run.units[2].id]);
});

for (const operation of ["PLAN", "MATERIALS"] as const) test(`TD-32 del job ${operation}: otra organización no permite leer entradas ni generar`, async t => {
  const f = await prepararJob(t, operation);
  f.filas.artifacts[0].organization_id = OTRA_ORGANIZACION;
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "FAILED");
  assert.deepEqual(f.generadas, []);
  assert.deepEqual(f.consultas.filter(consulta => consulta.tabla !== "course_delivery_runs").map(consulta => consulta.tabla), ["artifacts"]);
});

for (const campo of ["nexusHash", "sourcesHash"] as const) test(`MATERIALS falla sin generar si recibe ${campo} null`, async t => {
  const f = await prepararJob(t, "MATERIALS");
  const repository = createRequire(__filename)("../services/delivery-repository");
  const original = repository.readDeliveryRunInputs;
  t.mock.method(repository, "readDeliveryRunInputs", async (...argumentos: [SupabaseClient, string, string, "PLAN" | "MATERIALS" | "AGENDA"]): Promise<DeliveryRunInputs> => ({ ...await original(...argumentos), [campo]: null }));
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, "FAILED");
  assert.match(f.run.last_error!, /INPUT_CHANGED/);
  assert.deepEqual(f.generadas, []);
});

test("cada invocación empieza con documento completo aunque la anterior se reencolara", async t => {
  const f = await prepararJob(t);
  f.alConfirmar(() => f.avanzar(330_000));
  const primero = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(primero.status, "QUEUED");
  f.alConfirmar(() => {});
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar, primero.remaining)).status, "COMPLETED");
  assert.deepEqual(f.eventos.filter(item => item.event === "entradas_leidas").map(item => item.detail.documento), ["completo", "completo", "revision"]);
});
