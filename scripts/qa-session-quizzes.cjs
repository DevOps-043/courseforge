// Componentes reales y servidor de QA local; sin credenciales ni generación pagada.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { readFileSync, mkdirSync } = require('node:fs');
const { documentFixture } = require('../apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/__tests__/delivery-documents.fixture.js');
const { build } = require('esbuild');
const { compile } = require('@tailwindcss/node');
const { Scanner } = require('@tailwindcss/oxide');
const puppeteer = createRequire(resolve('apps/web/tools/controlled-hyperframes/package.json'))('puppeteer');

async function main() {
  const output = resolve('.tmp/session-quizzes-qa'); mkdirSync(output, { recursive: true });
  const compiler = await compile(readFileSync('apps/web/src/app/globals.css', 'utf8'), { base: resolve('apps/web/src/app'), onDependency() {} });
  const css = compiler.build(new Scanner({ sources: [{ base: resolve('apps/web/src/domains/course-delivery/components'), pattern: '*.tsx', negated: false }, { base: resolve('apps/web/src/components/ui'), pattern: 'EngineSelect.tsx', negated: false }] }).scan());
  const bundle = await build({ bundle: true, write: false, outdir: resolve('.tmp/session-quizzes-bundle'), format: 'iife', platform: 'browser', jsx: 'automatic', tsconfig: resolve('apps/web/tsconfig.json'), stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react';import{createRoot}from'react-dom/client';
    import{DeliveryProductionReview}from'./apps/web/src/domains/course-delivery/components/DeliveryProductionReview';
    import{DeliveryContentEditor}from'./apps/web/src/domains/course-delivery/components/DeliveryContentEditor';
    import{sessionMaterialsSchema}from'./apps/web/src/domains/course-delivery/types/delivery.schemas';
    import styles from './apps/web/src/domains/course-delivery/components/delivery-ui.module.css';
    const id='10000000-0000-4000-8000-000000000001';
    const document=${JSON.stringify(documentFixture().workspace.document)};
    const material=document.materials[id];
    delete material.quizzes;
    document.agenda[0].title='Sesión de QA';
    let render;window.qa={calls:0,fail:false,saved:null,showSecond:()=>{const second='10000000-0000-4000-8000-000000000002';document.agenda.push({...document.agenda[0],id:second,title:'Otra sesión de QA'});document.plans[second]=document.plans[id];document.materials[second]=structuredClone(window.qa.saved);render()}};
    const controller={busy:false,snapshot:{workspace:{revision:1,document},sourceOptions:[{id:'source',title:'Guía de evidencia',lessonId:'lesson'}]},command:async command=>{window.qa.calls++;if(window.qa.fail)throw Error('Guardado simulado no disponible. Reintenta.');sessionMaterialsSchema.parse(command.value);window.qa.saved=command.value;document.materials[id]=command.value;controller.snapshot.workspace.revision++;render();return{revision:controller.snapshot.workspace.revision}}};
    window.qa.preview=()=>{
      document.agenda=[{...document.agenda[0],objectives:['Aplicar criterios'],evidence:'Informe'}];
      document.plans[id].blocks=[{id:'block',purpose:'Aplicar evidencia',minutes:60,explanation:'Práctica',activity:'Justifica tu elección',resources:['Ficha'],criteria:['Criterio']}];
      document.plans[id].blocks=['Encuadre','Aplicar evidencia','Cierre'].map((purpose,i)=>({
        ...document.plans[id].blocks[0],purpose,id:['opening','block','close'][i],minutes:[10,35,15][i],
        explanation:['Presenta el caso','Práctica','Compara las decisiones'][i],
        activity:['Lee el caso','Justifica tu elección','Revisa una muestra'][i]
      }));
      document.materials[id].slides[0].blockId='block';
      controller.snapshot.readiness={materialsReady:false};window.qa.review=true;render();
    };
    function App(){const[,update]=React.useState(0);render=()=>update(x=>x+1);if(window.qa.review)return <section className={styles.panel}><DeliveryProductionReview controller={controller}/></section>;return <section className={styles.panel}><h1>Materiales síncronos · Quizzes</h1><DeliveryContentEditor controller={controller} kind='MATERIALS'/></section>};createRoot(window.document.getElementById('root')).render(<App/>);
  ` } });
  const server = createServer((req, res) => {
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles.find(file => file.path.endsWith('.js')).text); return; }
    if (req.url === '/style.css') { res.setHeader('Content-Type', 'text/css'); res.end(css + bundle.outputFiles.filter(file => file.path.endsWith('.css')).map(file => file.text).join('\n')); return; }
    res.end('<!doctype html><html lang="es" class="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><body style="--font-system-ui:system-ui;background:var(--engine-canvas);color:var(--engine-text);font-family:system-ui"><main id="root" style="max-width:1080px;margin:auto;padding:16px"></main><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); let browser;
  try {
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-background-networking'] });
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error('Error de interfaz de QA:', error.message); });
    await page.setRequestInterception(true); page.on('request', request => new URL(request.url()).hostname === '127.0.0.1' ? request.continue() : request.abort());
    await page.setViewport({ width: 1280, height: 1000 }); await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForFunction(() => document.body.textContent.includes('Quizzes pendientes'));
    await page.click('details > summary');
    const click = text => page.evaluate(text => { const button = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === text); if (!button) throw Error(text); button.click(); }, text);
    const instructorSummary = 'details details > summary';
    await page.focus(instructorSummary);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => [...document.querySelectorAll('article')].some(article => article.textContent.includes('NOTA_RESERVADA')));
    const preview = await page.evaluate(() => [...document.querySelectorAll('article')].map(article => article.textContent).join(' '));
    for (const marker of ['NOTA_RESERVADA', 'SOLUCION_RESERVADA', 'RESPUESTA_RESERVADA', 'Falla de red']) {
      assert.ok(preview.includes(marker), marker);
    }
    assert.equal(await page.evaluate(() => window.qa.calls), 0);
    await page.setViewport({ width: 375, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: resolve(output, 'instructor-preview-mobile.png'), fullPage: true });
    await page.setViewport({ width: 1280, height: 1000 });
    await page.screenshot({ path: resolve(output, 'instructor-preview.png'), fullPage: true });
    await page.focus(instructorSummary);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => ![...document.querySelectorAll('article')].some(article => article.textContent.includes('NOTA_RESERVADA')));
    await page.screenshot({ path: resolve(output, 'historico.png'), fullPage: true });
    await click('Agregar pregunta'); await click('Guardar cambios de sesión');
    await page.waitForFunction(() => document.querySelector('[role=alert]')?.textContent.includes('Revisa los quizzes'));
    assert.equal(await page.evaluate(() => window.qa.calls), 0);
    async function fill(label, value) {
      await page.evaluate(({ label, value }) => {
        const field = [...document.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input[type=text],textarea');
        if (!field) throw Error(label);
        const proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true }));
      }, { label, value });
    }
    await fill('Enunciado', '¿Qué permite justificar el caso?'); await fill('Opción 1', 'Evidencia revisable'); await fill('Opción 2', 'Una opinión sin respaldo'); await fill('Explicación reservada', 'La fuente permite revisar y justificar.');
    await page.click('input[type=checkbox]');
    await fill('Opción 3', 'Una hipótesis'); await fill('Opción 4', 'Una preferencia');
    assert.equal(await page.$$eval('input[type=radio]', inputs => inputs.length), 4);
    assert.equal(await page.$eval('[aria-label="Retirar opción 3 de la pregunta 1"]', button => button.disabled), true);
    await page.evaluate(() => [...document.querySelectorAll('input[type=radio]')][2].click());
    await page.evaluate(() => document.querySelector('input[type=radio]').click());
    assert.equal(await page.$eval('input[type=radio]', input => input.checked), true);
    await page.evaluate(() => { window.qa.fail = true; }); await click('Guardar cambios de sesión');
    await page.waitForFunction(() => document.querySelector('[role=alert]')?.textContent.includes('Guardado simulado'));
    assert.equal(await page.$eval('textarea[maxlength="300"]', field => field.value), '¿Qué permite justificar el caso?');
    await page.evaluate(() => { window.qa.fail = false; }); await click('Guardar cambios de sesión');
    await page.waitForFunction(() => window.qa.saved?.quizzes?.[0]?.correct === 0);
    assert.deepEqual(await page.evaluate(() => window.qa.saved.quizzes[0].sourceRefs), ['source']);
    await page.screenshot({ path: resolve(output, 'editor-dark.png'), fullPage: true });
    await page.setViewport({ width: 375, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: resolve(output, 'editor-mobile.png'), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.remove('dark')); await page.setViewport({ width: 1280, height: 1000 });
    await page.screenshot({ path: resolve(output, 'editor-light.png'), fullPage: true });
    await page.focus('textarea[maxlength="300"]'); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.type), 'radio');
    await page.evaluate(() => window.qa.showSecond());
    await page.waitForFunction(() => [...document.querySelectorAll('details > summary')].some(item => item.textContent.includes('Otra sesión de QA')));
    await page.evaluate(() => [...document.querySelectorAll('details > summary')].find(item => item.textContent.includes('Otra sesión de QA')).click());
    await page.waitForFunction(() => document.querySelectorAll('input[type=radio]').length === 8);
    await page.evaluate(() => [...document.querySelectorAll('input[type=radio]')][7].click());
    assert.deepEqual(await page.$$eval('input[type=radio]', inputs => inputs.map(input => input.checked)), [true, false, false, false, false, false, false, true]);
    await click('Retirar pregunta 1'); await click('Guardar cambios de sesión');
    await page.waitForFunction(() => window.qa.saved?.quizzes?.length === 0);
    await page.evaluate(() => window.qa.preview());
    await page.waitForSelector('[aria-label="Revisión de materiales síncronos"]');
    await page.click('details > summary');
    await click('Guía del facilitador');
    await page.waitForFunction(() => document.body.innerText.includes('Qué comprender'));
    await click('Consola en vivo');
    await page.waitForFunction(() => document.body.innerText.includes('00:45–01:00'));
    await page.click('article details summary');
    await page.waitForFunction(() => document.body.innerText.includes('NOTA_RESERVADA'));
    await page.setViewport({ width: 375, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: resolve(output, 'consola-mobile.png'), fullPage: true });
    await click('Post-sesión');
    await page.waitForFunction(() => document.body.innerText.includes('Evidencia y criterios'));
    await click('Material del participante');
    await page.waitForFunction(() => document.body.innerText.includes('Objetivos de la sesión'));
    assert.equal(await page.evaluate(() => /RESERVAD/i.test(document.body.textContent)), false);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ guidePhases: true, historicalNotice: true, invalidBlocked: true, correctZero: true, fourOptionsRequired: true, saveFailureRetainsDraft: true, retrySaves: true, removeLastSavesDraft: true, keyboard: true, sessionsHaveIndependentRadios: true, mobileNoOverflow: true, screenshots: output }));
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
