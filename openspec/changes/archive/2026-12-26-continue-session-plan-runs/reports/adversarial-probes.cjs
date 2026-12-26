// Sondas locales de revisión: no usan proveedores, secretos ni bases remotas.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { execFileSync } = require('node:child_process');

const raiz = resolve(__dirname, '../../../../..');
const compilada = resolve(raiz, 'apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/__tests__/delivery-generation.test.js');
const cargar = createRequire(compilada);
const { executeDeliveryRun } = cargar('../services/delivery-generation');
const fuente = readFileSync(resolve(raiz, 'apps/web/src/domains/course-delivery/__tests__/delivery-generation.test.ts'), 'utf8');
const inicio = fuente.indexOf('function prepararPlanes(');
const fin = fuente.indexOf('\ntest("PLAN reencola', inicio);
assert.ok(inicio >= 0 && fin > inicio, 'Debe existir el doble revisado en la suite del dominio');
// Reutilizar solo el doble, sin registrar ni simular las pruebas de la suite.
const doble = ts.transpileModule(fuente.slice(inicio, fin), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const modulo = { exports: {} };
vm.runInThisContext(`(function(require, module, __filename) {
  const assert = require('node:assert/strict');
  const { createRequire } = require('node:module');
  const { documentFixture } = require('./delivery-documents.fixture');
  ${doble}
  module.exports = prepararPlanes;
})`, { filename: compilada })(cargar, modulo, compilada);
const prepararPlanes = modulo.exports;

test('la cadena de 24 sesiones termina en 24 invocaciones sin repetir unidades', async t => {
  const f = prepararPlanes(t);
  const sesion = f.workspace.document.agenda[0];
  f.workspace.document.agenda = Array.from({ length: 24 }, (_, indice) => ({
    ...sesion, id: `10000000-0000-4000-8000-${String(indice + 1).padStart(12, '0')}`,
    title: `Sesión ${indice + 1}`,
  }));
  f.run.units = f.workspace.document.agenda.map(item => ({ id: item.id, ready: false }));
  f.run.snapshot.document = structuredClone(f.workspace.document);
  f.alGuardar(() => f.avanzar(330_000));
  let restante;
  for (let invocacion = 1; invocacion <= 24; invocacion++) {
    const resultado = await executeDeliveryRun(f.database, f.id, f.generar, restante);
    assert.equal(f.run.units.filter(item => item.ready).length, invocacion);
    assert.equal(resultado.status, invocacion < 24 ? 'QUEUED' : 'COMPLETED');
    restante = resultado.remaining;
    if (invocacion < 24) assert.equal(restante.length, 24 - invocacion);
  }
  assert.equal(new Set(f.generadas).size, 24);
  assert.equal(f.generadas.length, 24);
});

test('RA-01 corregido: conserva last_error tras un fallo y una continuación automática', async t => {
  const f = prepararPlanes(t);
  const segunda = f.run.units[1].id;
  const primero = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    const salida = await f.generar(admin, run, unit);
    if (unit.id === segunda) {
      f.avanzar(330_000);
      throw new DOMException('Contenido simulado', 'TimeoutError');
    }
    return salida;
  });
  assert.equal(primero.status, 'QUEUED');
  assert.match(f.run.units[1].error, /TIMEOUT/);
  assert.equal((await executeDeliveryRun(f.database, f.id, f.generar, primero.remaining)).status, 'FAILED');
  assert.equal(f.run.last_error, f.run.units[1].error);
  assert.match(f.run.units[1].error, /TIMEOUT/);
  t.diagnostic('RA-01 corregido: FAILED conserva el diagnóstico de la sesión fallida tras continuar.');
});

test('dos invocaciones solapadas solo generan con un claim ganador', async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  const resultados = await Promise.all([
    executeDeliveryRun(f.database, f.id, f.generar),
    executeDeliveryRun(f.database, f.id, f.generar),
  ]);
  assert.deepEqual(resultados.map(item => item.status), ['QUEUED', 'NOT_CLAIMED']);
  assert.deepEqual(f.generadas, [f.id]);
});

test('cancelar después del reencolado impide generar en el siguiente despacho', async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  const primero = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(primero.status, 'QUEUED');
  f.run.status = 'CANCELLED';
  const siguiente = await executeDeliveryRun(f.database, f.id, f.generar, primero.remaining);
  assert.equal(siguiente.status, 'NOT_CLAIMED');
  assert.deepEqual(f.generadas, [f.id]);
});

test('una edición durante la generación conserva la edición y evita la sesión siguiente', async t => {
  const f = prepararPlanes(t);
  const resultado = await executeDeliveryRun(f.database, f.id, async (admin, run, unit) => {
    const salida = await f.generar(admin, run, unit);
    f.workspace.revision++;
    f.workspace.document.agenda[0].title = 'Edición concurrente';
    f.run.status = 'CANCELLED';
    f.run.lease_token = null;
    return salida;
  });
  assert.equal(resultado.status, 'FAILED');
  assert.equal(f.run.status, 'CANCELLED');
  assert.equal(f.workspace.document.agenda[0].title, 'Edición concurrente');
  assert.deepEqual(f.workspace.document.plans, {});
  assert.deepEqual(f.generadas, [f.id]);
  t.diagnostic('El cierre heredado devuelve FAILED aunque la fila quedó CANCELLED; no sobrescribe la edición.');
});

test('lease vencido antes del reencolado conserva pendientes sin nueva invocación', async t => {
  const f = prepararPlanes(t);
  f.alGuardar(() => f.avanzar(330_000));
  f.antesDeEncolar(() => { f.run.lease_expires_at = '2000-01-01T00:00:00.000Z'; });
  const resultado = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(resultado.status, 'NOT_CLAIMED');
  assert.equal(f.run.status, 'RUNNING');
  assert.deepEqual(f.generadas, [f.id]);
  assert.deepEqual(f.run.units.map(item => item.ready), [true, false, false]);
});

test('desactivar la habilitación después de una sesión deja PAUSED sin reencolar', async t => {
  const f = prepararPlanes(t);
  let habilitada = true;
  t.mock.method(cargar('../config/delivery-enabled'), 'deliveryEnabled', () => habilitada);
  f.alGuardar(() => { habilitada = false; });
  const resultado = await executeDeliveryRun(f.database, f.id, f.generar);
  assert.equal(resultado.status, 'PAUSED');
  assert.deepEqual(f.generadas, [f.id]);
  assert.ok(!f.escrituras.some(item => item.valores.status === 'QUEUED'));
});

test('rollback a la revisión anterior vuelve a generar una sesión fallida aunque remaining solo incluya la tercera', async t => {
  const f = prepararPlanes(t);
  const rutaServicio = 'apps/web/src/domains/course-delivery/services/delivery-generation.ts';
  const revisionAnterior = 'f6751269d9db6bee0451c7e63ba8a5b9f2bd9fd2';
  const anterior = execFileSync('git', ['show', `${revisionAnterior}:${rutaServicio}`], { cwd: raiz, encoding: 'utf8' });
  assert.ok(anterior.includes('if (run.operation !== "MATERIALS") throw failure;'), 'La revisión comparada debe ser anterior al cambio');
  const archivoAnterior = resolve(raiz, 'apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/services/delivery-generation.js');
  const codigoAnterior = ts.transpileModule(anterior, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const moduloAnterior = { exports: {} };
  vm.runInThisContext(`(function(require, module, exports) { ${codigoAnterior}\n})`, { filename: archivoAnterior })(
    createRequire(archivoAnterior), moduloAnterior, moduloAnterior.exports,
  );
  f.run.units[0].ready = true;
  f.workspace.document.plans[f.id] = structuredClone(f.plan);
  f.run.units[1].error = 'Generación · TIMEOUT: Error anterior';
  const resultado = await moduloAnterior.exports.executeDeliveryRun(f.database, f.id, f.generar, [f.run.units[2].id]);
  assert.equal(resultado.status, 'COMPLETED');
  assert.deepEqual(f.generadas, f.run.units.slice(1).map(item => item.id));
  t.diagnostic('Rollback confirmado: el código anterior ignora remaining en PLAN y reintenta la fallida sin nueva acción humana.');
});
