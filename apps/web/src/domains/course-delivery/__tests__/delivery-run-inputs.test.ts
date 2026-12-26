import assert from "node:assert/strict";
import { test } from "node:test";
import { readDeliveryContext, readDeliveryRunInputs } from "../services/delivery-repository";
import { deliveryHash } from "../lib/delivery-hash";
import { prepararLecturas, ORGANIZACION, OTRA_ORGANIZACION, type Fila } from "./delivery-input-reads.fixture";
import { readDeliveryContextReference } from "./delivery-context-reference.fixture";

for (const politica of [null, "WEB_ONLY", "DOCUMENTS_ONLY", "DOCUMENTS_AND_WEB"] as const) test(`lectores equivalentes al contexto anterior con política ${politica ?? "ausente"}`, async () => {
  const referencia = prepararLecturas(politica);
  const completa = prepararLecturas(politica);
  const ligera = prepararLecturas(politica);
  const anterior = await readDeliveryContextReference(referencia.admin, referencia.id, ORGANIZACION);
  const contexto = await readDeliveryContext(completa.admin, completa.id, ORGANIZACION);
  const entradas = await readDeliveryRunInputs(ligera.admin, ligera.id, ORGANIZACION, "MATERIALS");
  assert.deepEqual(contexto, anterior, "Todos los campos, incluidas filas completas y orden de las fuentes");
  assert.deepEqual(completa.consultas, referencia.consultas, "La lectura completa conserva sus proyecciones y filtros");
  assert.deepEqual(completa.rpcs, referencia.rpcs);
  const { modules, lessons, syllabusHash, nexusHash, sourcesHash, sources } = contexto;
  assert.deepEqual(entradas, { modules, lessons, syllabusHash, nexusHash, sourcesHash, sources });
  assert.equal(typeof contexto.nexusHash, "string");
  assert.equal(typeof contexto.sourcesHash, "string");
  assert.equal(typeof entradas.nexusHash, "string", "MATERIALS nunca devuelve nexusHash null");
  assert.equal(typeof entradas.sourcesHash, "string", "MATERIALS nunca devuelve sourcesHash null");
  assert.deepEqual(contexto.materials, completa.filas.materials[0]);
  assert.deepEqual(contexto.curation, { id: "curacion", state: "PHASE2_APPROVED", qa_decision: { approved: true } });
  assert.deepEqual(contexto.allSources.map((fila: Fila) => fila.id), ["a-fuente", "b-sin-estado", "c-rechazada", "d-url", "source", "z-invalida"]);
  assert.deepEqual(contexto.sources.map((fuente: { id: string }) => fuente.id), politica && politica !== "WEB_ONLY"
    ? ["documento-z", "documento-a"] : ["a-fuente", "b-sin-estado", "source"]);
  assert.equal(ligera.consultas.some(consulta => consulta.tabla === "materials"), false);
  assert.equal(ligera.consultas.find(consulta => consulta.tabla === "curation")!.columnas, "id");
  assert.equal(ligera.consultas.find(consulta => consulta.tabla === "curation_rows")!.columnas, "*");
  assert.equal(ligera.consultas[0].columnas, "id,organization_id,idea_central");
  assert.equal(ligera.consultas.find(consulta => consulta.tabla === "syllabus")!.columnas, "modules,state");
  assert.equal(ligera.consultas.find(consulta => consulta.tabla === "instructional_plans")!.columnas, "lesson_plans,state");
});

test("los lectores conservan el contexto vacío y las huellas no nulas en MATERIALS", async () => {
  const f = prepararLecturas(null);
  f.filas.artifacts[0].idea_central = "";
  for (const tabla of ["syllabus", "instructional_plans", "materials", "curation"]) f.filas[tabla] = [];
  const anterior = await readDeliveryContextReference(f.admin, f.id, ORGANIZACION);
  const contexto = await readDeliveryContext(f.admin, f.id, ORGANIZACION);
  const entradas = await readDeliveryRunInputs(f.admin, f.id, ORGANIZACION, "MATERIALS");
  assert.deepEqual(contexto, anterior);
  assert.equal(contexto.title, "Curso");
  assert.equal(entradas.nexusHash, deliveryHash(null));
  assert.equal(entradas.sourcesHash, deliveryHash([]));
  assert.equal(typeof entradas.nexusHash, "string");
  assert.equal(typeof entradas.sourcesHash, "string");
  assert.deepEqual(entradas.sources, []);
});

for (const operation of ["AGENDA", "PLAN"] as const) test(`${operation} solo consulta artefacto y temario, sin NEXUS, materiales ni curación`, async () => {
  const f = prepararLecturas("DOCUMENTS_ONLY");
  const entradas = await readDeliveryRunInputs(f.admin, f.id, ORGANIZACION, operation);
  assert.deepEqual(f.consultas.map(consulta => [consulta.tabla, consulta.columnas]), [["artifacts", "id,organization_id,idea_central"], ["syllabus", "modules,state"]]);
  assert.deepEqual(f.rpcs, []);
  assert.equal(entradas.nexusHash, null);
  assert.equal(entradas.sourcesHash, null);
  assert.deepEqual(entradas.sources, []);
  assert.equal(entradas.syllabusHash, deliveryHash(f.filas.syllabus[0].modules));
  assert.equal(entradas.lessons.length, 2);
});

for (const lectura of ["completa", "AGENDA", "PLAN", "MATERIALS"] as const) test(`TD-32: lectura ${lectura} rechaza otra organización antes de consultar sus tablas`, async () => {
  const f = prepararLecturas("DOCUMENTS_ONLY");
  f.filas.artifacts[0].organization_id = OTRA_ORGANIZACION;
  await assert.rejects(lectura === "completa" ? readDeliveryContext(f.admin, f.id, ORGANIZACION)
    : readDeliveryRunInputs(f.admin, f.id, ORGANIZACION, lectura), { message: "No se pudo verificar el contexto del curso." });
  assert.deepEqual(f.consultas.map(consulta => consulta.tabla), ["artifacts"]);
  assert.deepEqual(f.consultas[0].filtros, [["id", f.id], ["organization_id", ORGANIZACION]]);
  assert.deepEqual(f.rpcs, []);
});

for (const tabla of ["artifacts", "syllabus", "instructional_plans", "materials", "curation", "curation_rows", "read_course_source_delivery_evidence"]) test(`la extracción conserva el error de lectura de ${tabla}`, async () => {
  const f = prepararLecturas("DOCUMENTS_ONLY");
  f.errores[tabla] = true;
  const message = tabla === "curation_rows" ? "No se pudieron verificar las fuentes del curso."
    : tabla === "read_course_source_delivery_evidence" ? "No se pudo verificar la evidencia documental de las sesiones."
      : "No se pudo verificar el contexto del curso.";
  await assert.rejects(readDeliveryContextReference(f.admin, f.id, ORGANIZACION), { message });
  await assert.rejects(readDeliveryContext(f.admin, f.id, ORGANIZACION), { message });
});

for (const tabla of ["materials", "curation_rows"]) test(`el fallo de ${tabla} conserva prioridad sobre un temario malformado`, async () => {
  const f = prepararLecturas(null);
  f.filas.syllabus[0].modules = [{ title: "Módulo sin lecciones" }];
  f.errores[tabla] = true;
  const message = tabla === "materials" ? "No se pudo verificar el contexto del curso." : "No se pudieron verificar las fuentes del curso.";
  await assert.rejects(readDeliveryContextReference(f.admin, f.id, ORGANIZACION), { message });
  await assert.rejects(readDeliveryContext(f.admin, f.id, ORGANIZACION), { message });
});
