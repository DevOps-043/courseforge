// Modal y hook reales, transporte simulado y red limitada a loopback.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { readFileSync, mkdirSync } = require('node:fs');
const { build } = require('esbuild');
const { compile } = require('@tailwindcss/node');
const { Scanner } = require('@tailwindcss/oxide');
const puppeteer = createRequire(resolve('apps/web/tools/controlled-hyperframes/package.json'))('puppeteer');

async function main() {
  const output = resolve('.tmp/material-lesson-retry-qa');
  mkdirSync(output, { recursive: true });
  const compiler = await compile(readFileSync('apps/web/src/app/globals.css', 'utf8'), {
    base: resolve('apps/web/src/app'), onDependency() {},
  });
  const css = compiler.build(new Scanner({ sources: [
    { base: resolve('apps/web/src/domains/materials/components'), pattern: '*.tsx', negated: false },
  ] }).scan());
  const mocks = {
    'materials.service': `export const materialsService={
      getMaterialsByArtifactId:async()=>structuredClone(window.qa.snapshot),
      subscribeToMaterials:()=>({unsubscribe(){}}),
      runFixIteration:async(id,instructions,types)=>{
        window.qa.calls.push({id,instructions,types});
        await new Promise(resolve=>setTimeout(resolve,200));
        window.qa.snapshot.state='PHASE3_GENERATING';window.qa.snapshot.qa_decision=null;
        window.qa.snapshot.lessons[0].state='GENERATING';window.qa.snapshot.lessons[0].iteration_count++;
        return {success:true};
      }};`,
    'ComponentViewer': `export function ComponentViewer(){return null}`,
    'MaterialDownloadsPanel': `export function MaterialDownloadsPanel(){return null}`,
    'VideoDurationReviewPanel': `export function VideoDurationReviewPanel(){return null}`,
  };
  const bundle = await build({
    bundle: true, write: false, outdir: resolve('.tmp/material-lesson-retry-bundle'), format: 'iife',
    platform: 'browser', jsx: 'automatic', tsconfig: resolve('apps/web/tsconfig.json'),
    plugins: [{ name: 'transporte-sintetico', setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => {
        const key = Object.keys(mocks).find(key => args.path.endsWith(key));
        return key ? { path: key, namespace: 'qa' } : undefined;
      });
      builder.onLoad({ filter: /.*/, namespace: 'qa' }, args => ({ contents: mocks[args.path], resolveDir: process.cwd() }));
    } }],
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import React from 'react';import{createRoot}from'react-dom/client';
      import{MaterialDetailsModal}from'./apps/web/src/domains/materials/components/MaterialDetailsModal';
      import{useMaterials}from'./apps/web/src/domains/materials/hooks/useMaterials';
      const lesson={id:'lesson-1-1',lesson_title:'Lección 1.1: Clasificación inicial de usos y límites',
        module_title:'Módulo 1',state:'APPROVABLE',iteration_count:1,max_iterations:5,
        expected_components:['DIALOGUE','VIDEO_DEMO'],dod:{errors:[]}};
      const components=[{id:'dialogue',type:'DIALOGUE',content:{}},{id:'demo',type:'VIDEO_DEMO',content:{},
        assets:{final_video_storage_path:'sinteticos/demo.mp4',video_assignment_id:'video-demo'}}];
      window.qa={calls:[],snapshot:{id:'materials',state:'PHASE3_APPROVED',qa_decision:{decision:'APPROVED'},lessons:[lesson]}};
      function App(){const state=useMaterials('artifact');if(!state.materials)return <p>Cargando</p>;
        return <><p data-qa-state={state.materials.state}>{state.isApproved?'QA aprobado':'Nueva revisión QA pendiente'}</p>
        <MaterialDetailsModal lesson={state.materials.lessons[0]} components={components} isOpen onClose={()=>{}}
          onIterationStart={state.runFixIteration}/></>}
      createRoot(document.getElementById('root')).render(<App/>);
    ` },
  });
  const server = createServer((request, response) => {
    if (request.url === '/bundle.js') {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(bundle.outputFiles.find(file => file.path.endsWith('.js')).text);
    } else if (request.url === '/style.css') {
      response.setHeader('Content-Type', 'text/css');
      response.end(css + bundle.outputFiles.filter(file => file.path.endsWith('.css')).map(file => file.text).join('\n'));
    } else {
      response.end('<!doctype html><html lang="es" class="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><body style="background:var(--engine-canvas);color:var(--engine-text)"><main id="root"></main><script src="/bundle.js"></script></body></html>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
      args: ['--disable-background-networking'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', request => new URL(request.url()).hostname === '127.0.0.1' ? request.continue() : request.abort());
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const click = text => page.evaluate(text => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === text).click(), text);
    await page.waitForSelector('[role=dialog]');
    await click('Iterar');
    await page.waitForFunction(() => document.body.textContent.includes('4 intentos restantes'));
    await click('Diálogo con SofLIA');
    assert.ok(await page.evaluate(() => document.body.textContent.includes('nueva revisión QA')));
    await page.screenshot({ path: resolve(output, 'dialogue-selected-desktop.png'), fullPage: true });
    await page.setViewport({ width: 375, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => [...document.querySelectorAll('button')]
      .find(button => button.textContent.trim() === 'Regenerar 1 componente').scrollIntoView({ block: 'end' }));
    assert.ok(await page.evaluate(() => {
      const bounds = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Regenerar 1 componente').getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight;
    }), 'el botón debe poder alcanzarse en móvil');
    await page.screenshot({ path: resolve(output, 'dialogue-selected-mobile.png'), fullPage: true });
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('[role=dialog]'))));
    await page.setViewport({ width: 1280, height: 900 });
    await click('Regenerar 1 componente');
    await click('Regenerar 1 componente');
    await page.waitForFunction(() => document.querySelector('[data-qa-state=PHASE3_GENERATING]'));
    const calls = await page.evaluate(() => window.qa.calls);
    assert.deepEqual(calls, [{ id: 'lesson-1-1', instructions: '', types: ['DIALOGUE'] }]);
    await page.waitForFunction(() => document.body.textContent.includes('La lección está en proceso'));
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Regenerar'))), false);
    assert.equal(await page.evaluate(() => window.qa.snapshot.qa_decision), null);
    await page.screenshot({ path: resolve(output, 'dialogue-generating.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ approvedLessonRetry: true, dialogueOnly: true, duplicatePrevented: true,
      qaWarning: true, generatingGuard: true, mobileNoOverflow: true, keyboardFocus: true,
      externalRequestsBlocked: true, syntheticTransport: true }));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
