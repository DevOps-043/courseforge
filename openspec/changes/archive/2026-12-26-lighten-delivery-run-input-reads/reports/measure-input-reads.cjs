// Evidencia estructural local: mismos datos y generador simulado en ambos workers.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test, after } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const raiz = resolve(__dirname, '../../../../..');
const compilada = resolve(raiz, 'apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/services/delivery-generation.js');
const cargar = createRequire(compilada);
const { executeDeliveryRun: despues } = cargar(compilada);
const { prepararJob } = cargar('../__tests__/delivery-run-job.fixture');
const revision = 'aa05c5cd3c5b77863a49fb58eabf83a05fe99bcb';
const anterior = execFileSync('git', ['show', `${revision}:apps/web/src/domains/course-delivery/services/delivery-generation.ts`], { cwd: raiz, encoding: 'utf8' });
const codigo = ts.transpileModule(anterior, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const modulo = { exports: {} };
vm.runInThisContext(`(function(require, module, exports) { ${codigo}\n})`, { filename: compilada })(cargar, modulo, modulo.exports);
const antes = modulo.exports.executeDeliveryRun;
const reporte = { revisionAnterior: revision, politica: 'WEB_ONLY', sesiones: 3, operaciones: {} };

function contar(valores) {
  return Object.fromEntries([...new Set(valores)].map(valor => [valor, valores.filter(item => item === valor).length]));
}
function sumar(lecturas) { return lecturas.reduce((total, lectura) => total + lectura.bytes, 0); }
function medir(f) {
  const unidades = f.run.units.map((unit, indice) => {
    const lecturas = f.lecturas.filter(item => item.unidad === unit.id);
    return { sesion: indice + 1, consultas: lecturas.length, bytes: sumar(lecturas), tablas: contar(lecturas.map(item => item.tabla)) };
  });
  const reserva = f.lecturas.filter(item => item.unidad === null);
  const workspace = f.lecturas.filter(item => item.tabla === 'course_delivery_workspaces');
  return {
    unidades,
    reserva: { consultas: reserva.length, bytes: sumar(reserva) },
    total: { consultas: f.lecturas.length, bytes: sumar(f.lecturas), escrituras: f.consultas.filter(item => item.valores).length },
    tablas: contar(f.lecturas.map(item => item.tabla)),
    rpcs: contar(f.rpcs.map(item => item.nombre)),
    workspace: { completas: workspace.filter(item => item.columnas === 'artifact_id,organization_id,revision,document').length,
      revisiones: workspace.filter(item => item.columnas === 'revision,mode:document->config->>mode').length },
  };
}

for (const operation of ['PLAN', 'MATERIALS']) test(`comparación estructural de ${operation}`, async t => {
  const mediciones = {};
  const documentos = {};
  for (const [nombre, ejecutar] of [['antes', antes], ['despues', despues]]) await t.test(nombre, async sub => {
    const f = await prepararJob(sub, operation);
    assert.equal((await ejecutar(f.database, f.id, f.generar)).status, 'COMPLETED');
    assert.equal(f.documentos.length, 3);
    mediciones[nombre] = medir(f);
    documentos[nombre] = structuredClone(f.documentos);
  });
  assert.deepEqual(documentos.despues, documentos.antes, 'Los tres commits conservan el mismo contenido');
  assert.deepEqual(mediciones.antes.workspace, { completas: 3, revisiones: 0 });
  assert.deepEqual(mediciones.despues.workspace, { completas: 1, revisiones: 2 });
  assert.equal(mediciones.antes.tablas.materials, 3);
  assert.equal(mediciones.despues.tablas.materials, undefined);
  assert.deepEqual(mediciones.despues.rpcs, mediciones.antes.rpcs, 'No cambia la secuencia de RPC');
  assert.equal(mediciones.despues.total.escrituras, mediciones.antes.total.escrituras);
  assert.ok(mediciones.despues.total.bytes < mediciones.antes.total.bytes);
  reporte.operaciones[operation] = mediciones;
  t.diagnostic(JSON.stringify({ operation, ...mediciones }));
});
after(() => writeFileSync(resolve(raiz, '.tmp/lighten-delivery-run-input-reads-structure.json'), JSON.stringify(reporte, null, 2) + '\n'));
