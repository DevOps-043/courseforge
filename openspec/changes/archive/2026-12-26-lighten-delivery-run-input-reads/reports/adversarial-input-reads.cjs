// Sondas locales de 4.4; ejecutar después de npm run test:course-delivery.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test } = require('node:test');
const cargar = createRequire(resolve(__dirname, '../../../../../apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/services/delivery-generation.js'));
const repository = cargar('./delivery-repository');
const { executeDeliveryRun } = cargar('./delivery-generation');
const { prepararLecturas, ORGANIZACION, OTRA_ORGANIZACION } = cargar('../__tests__/delivery-input-reads.fixture');
const { prepararJob } = cargar('../__tests__/delivery-run-job.fixture');
const { readDeliveryContextReference } = cargar('../__tests__/delivery-context-reference.fixture');

for (const politica of [null, 'DOCUMENTS_ONLY']) for (const sinCuracion of [false, true]) {
  test(`equivalencia documental: política ${politica}, sin curación ${sinCuracion}`, async () => {
    const f = prepararLecturas('DOCUMENTS_ONLY');
    // null aquí es una fila válida con política pendiente, no ausencia de settings.
    f.filas.course_source_settings[0].policy = politica;
    if (sinCuracion) f.filas.curation = [];
    const referencia = await readDeliveryContextReference(f.admin, f.id, ORGANIZACION);
    const completo = await repository.readDeliveryContext(f.admin, f.id, ORGANIZACION);
    const ligero = await repository.readDeliveryRunInputs(f.admin, f.id, ORGANIZACION, 'MATERIALS');
    assert.deepEqual(completo, referencia);
    for (const campo of ['modules', 'lessons', 'syllabusHash', 'nexusHash', 'sourcesHash', 'sources']) assert.deepEqual(ligero[campo], referencia[campo]);
    assert.equal(typeof ligero.nexusHash, 'string');
    assert.equal(typeof ligero.sourcesHash, 'string');
    assert.equal(f.rpcs.length, 3);
  });
}

for (const operation of ['PLAN', 'MATERIALS']) {
  for (const caso of ['error de lectura', 'workspace ausente', 'workspace de otra organización', 'artefacto de otra organización']) {
    test(`${operation}: ${caso} después del primer commit impide generar otra unidad`, async t => {
      const f = await prepararJob(t, operation);
      f.alConfirmar(() => {
        if (caso === 'error de lectura') f.errores.course_delivery_workspaces = true;
        else if (caso === 'workspace ausente') f.filas.course_delivery_workspaces = [];
        else if (caso === 'workspace de otra organización') f.workspace.organization_id = OTRA_ORGANIZACION;
        else f.filas.artifacts[0].organization_id = OTRA_ORGANIZACION;
      });
      assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, 'FAILED');
      assert.deepEqual(f.generadas, [f.id]);
      assert.equal(f.documentos.length, 1);
      const posteriores = f.consultas.slice(f.consultas.findIndex(c => c.tabla === 'course_delivery_workspaces') + 1);
      const revisiones = posteriores.filter(c => c.tabla === 'course_delivery_workspaces');
      for (const lectura of revisiones) {
        assert.equal(lectura.columnas, 'revision,mode:document->config->>mode');
        assert.ok(lectura.filtros.some(([k, v]) => k === 'artifact_id' && v === f.id));
        assert.ok(lectura.filtros.some(([k, v]) => k === 'organization_id' && v === ORGANIZACION));
      }
      if (caso === 'artefacto de otra organización') {
        const inicio = posteriores.findIndex(c => c.tabla === 'artifacts');
        assert.deepEqual(posteriores.slice(inicio).filter(c => c.tabla !== 'course_delivery_runs').map(c => c.tabla), ['artifacts']);
      } else assert.equal(revisiones.length, 1);
    });
  }
}

test('MATERIALS detecta evidencia documental cambiada entre unidades', async t => {
  const f = await prepararJob(t, 'MATERIALS');
  // El generador de la fixture referencia estas fuentes; conservarlas al cambiar política.
  f.documental.sources = structuredClone(f.run.snapshot.context.sources);
  f.filas.course_source_settings[0].policy = 'DOCUMENTS_ONLY';
  const rpcOriginal = f.database.rpc.bind(f.database);
  t.mock.method(f.database, 'rpc', (nombre, args) => nombre === 'read_course_source_delivery_evidence'
    ? f.admin.rpc(nombre, args) : rpcOriginal(nombre, args));
  f.run.snapshot.context = await repository.readDeliveryContext(f.database, f.id, ORGANIZACION);
  f.alConfirmar(() => { f.documental.revision++; });
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar)).status, 'FAILED');
  assert.match(f.run.last_error, /INPUT_CHANGED/);
  assert.deepEqual(f.generadas, [f.id]);
  assert.equal(f.documentos.length, 1);
});
