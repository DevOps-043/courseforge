import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '../..');

// Ejecuta las funciones reales con fronteras simuladas, sin React, red o proveedores.
function actualFunction(file, name, context) {
  const source = ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) {
      let value = node.initializer;
      if (ts.isCallExpression(value) && value.expression.getText(source) === 'useCallback') value = value.arguments[0];
      found = value.getText(source);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found, `Se encontró la función real ${name}`);
  const code = ts.transpileModule(`module.exports = ${found};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const loadedModule = { exports: {} };
  vm.runInNewContext(code, { module: loadedModule, console: { warn() {}, error() {} }, ...context });
  return loadedModule.exports;
}

function harness() {
  const events = [];
  const toast = Object.fromEntries(['error', 'success', 'info', 'warning'].map(kind => [kind, (message, options) => { events.push({ kind, message, id: options?.id }); }]));
  let failed = true;
  return { events, toast, get failed() { return failed; }, set failed(value) { failed = value; } };
}

async function streaks(run, h, id) {
  await Promise.all([run(), run(), run()]);
  assert.equal(h.events.filter(e => e.kind === 'error').length, 1, 'Una sola emisión por racha, incluso con consultas concurrentes');
  assert.equal(h.events[0].id, id, 'Identidad estable del recurso');
  const message = h.events[0].message;
  h.failed = false;
  await run();
  h.failed = true;
  await run();
  await run();
  const errors = h.events.filter(e => e.kind === 'error');
  assert.equal(errors.length, 2, 'La recuperación habilita el aviso de una nueva racha');
  assert.equal(errors[1].id, id);
  assert.equal(errors[1].message, message, 'Una racha nueva puede tener el mismo texto');
}

test('Curación: una emisión por racha y recuperación sin cambiar el texto', async () => {
  const h = harness();
  const noop = () => {};
  const context = {
    artifactId: 'curso-a', toast: h.toast,
    hasShownAuthToast: { current: false }, hasShownSnapshotErrorToast: { current: false },
    getCurationSnapshotAction: async () => h.failed ? { success: false, error: 'Fallo de consulta' } : { success: true, curation: null },
    isUnauthorizedError: error => error === 'Unauthorized' || error?.message === 'Unauthorized',
  };
  for (const name of ['setSnapshotAuthUnavailable', 'setIsGenerating', 'setCuration', 'setLessonRequirements', 'setConfiguredPrompt', 'setRows', 'setLoading']) context[name] = noop;
  const run = actualFunction('src/domains/curation/hooks/useCuration.ts', 'fetchCurationData', context);
  await streaks(run, h, 'curation-snapshot-curso-a');
  assert.equal(h.events[0].message, 'Fallo de consulta');
  context.getCurationSnapshotAction = async () => ({ success: false, error: 'Unauthorized' });
  const auth = actualFunction('src/domains/curation/hooks/useCuration.ts', 'fetchCurationData', context);
  await auth(); await auth();
  assert.equal(h.events.filter(e => e.kind === 'warning').length, 1, 'Se conserva la guarda de sesión existente');
});

test('Dashboard de HeyGen: la consulta recuperada reinicia la racha', async () => {
  const h = harness();
  const context = {
    toast: h.toast, hasShownDashboardErrorToast: { current: false },
    fetch: async url => url.endsWith('/connection') ? { ok: true, body: { data: { connected: true } } } : { ok: !h.failed, body: h.failed ? { error: 'No se pudo cargar HeyGen.' } : { success: true, data: {} } },
    readApiResponse: async response => response.body,
  };
  for (const name of ['setLoading', 'setConnected', 'setDashboard', 'setDefaultLocale', 'setDefaultGlossaryId', 'setDefaultBrandKitId', 'setMonthlyBudget', 'setPerCourseBudget']) context[name] = () => {};
  const run = actualFunction('src/app/admin/heygen/HeygenPlatformTools.tsx', 'loadDashboard', context);
  await streaks(run, h, 'heygen-platform-dashboard');
});

test('HyperFrames: solo se deduplica el catch de consulta; el éxito conserva su mensaje', async () => {
  const h = harness();
  let action = 'WAIT';
  const context = {
    toast: h.toast, APP_CONFIG: { name: 'Curso de prueba' }, renderRequest: { id: 'render-a' },
    hasShownRenderPollErrorToast: { current: false }, setBusy() {}, setRenderRequest() {},
    fetch: async () => ({ ok: !h.failed, json: async () => h.failed ? { error: 'No se pudo consultar el render.' } : { data: { action, providerStatus: 'rendering' } } }),
  };
  const run = actualFunction('src/domains/materials/components/HyperframesCompositionPanel.tsx', 'pollRender', context);
  await streaks(run, h, 'hyperframes-render-poll-render-a');
  h.failed = false; action = 'IMPORT_QUEUED';
  await run();
  assert.equal(h.events.at(-1).kind, 'success');
  assert.equal(h.events.at(-1).message, 'Render terminado; Curso de prueba importará el video en segundo plano.');
});

test('Producción: respuestas nuevas de Materiales no repiten el error de lectura', async () => {
  const h = harness();
  const context = {
    toast: h.toast, artifactId: 'curso-a', cancelled: false, academyIds: null,
    materials: { artifact_id: 'curso-a', lessons: [] }, knownProductionLessonIdsRef: { current: new Set() },
    hasShownProductionReadErrorToast: { current: false },
    getArtifactComponents: async () => { if (h.failed) throw new Error('simulado'); return []; },
    setProductionItems() {}, setIsLoading() {}, setExpandedLessonIds() {}, setMountedLessonIds() {},
  };
  const run = actualFunction('src/domains/materials/components/VisualProductionContainer.tsx', 'fetchProductionItems', context);
  await streaks(run, h, 'production-lessons-curso-a');
  assert.equal(h.events[0].message, 'No se pudieron actualizar las lecciones de producción.');
});
