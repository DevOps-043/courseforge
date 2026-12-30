import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';

// Fixture aislada: solo componentes reales de avisos; ninguna ruta ni proveedor.
const root = path.resolve(import.meta.dirname, '../../../..');
const web = path.join(root, 'apps/web');
const output = path.resolve(root, process.env.WORKFLOW_ERRORS_QA_OUTPUT || 'openspec/changes/visible-workflow-errors/reports/captures');
const modulePath = process.env.WORKFLOW_ERRORS_PLAYWRIGHT;
const {chromium} = await import(modulePath ? pathToFileURL(path.resolve(modulePath, 'index.mjs')).href : 'playwright');
await mkdir(output, {recursive:true});
const bundle = await build({stdin:{resolveDir:web,loader:'tsx',contents:`
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkflowNotifications} from './src/shared/notifications/WorkflowNotifications';
import {WorkflowIdentityBoundary} from './src/shared/notifications/WorkflowIdentityBoundary';
import {getWorkflowIdentitySnapshot} from './src/shared/notifications/workflow-identity';
import * as api from './src/shared/notifications/workflow-notices';
window.qa={...api,context:getWorkflowIdentitySnapshot};
function Fixture(){const [identity,setIdentity]=useState({userId:'persona-a',organizationId:'empresa-a'});window.qa.identity=setIdentity;
return <><main><h1>Prueba local del panel de avisos</h1><p>Recursos ficticios. Sin conexión a proveedores.</p><button id="origin">Continuar trabajando</button></main>
<dialog id="first"><h2>Primer diálogo en el DOM</h2><button>Control del primer diálogo</button></dialog>
<dialog id="second"><h2>Segundo diálogo en el DOM</h2><button>Control del segundo diálogo</button></dialog>
{identity&&<WorkflowIdentityBoundary {...identity}/>}<WorkflowNotifications/></>}
createRoot(document.getElementById('root')).render(<Fixture/>);
`},outfile:'fixture.js',bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',tsconfig:path.join(web,'tsconfig.json')});
const js=bundle.outputFiles.find(file=>file.path.endsWith('.js')).text;
const css=bundle.outputFiles.find(file=>file.path.endsWith('.css')).text;
const tokens=await readFile(path.join(web,'src/app/engine-design-system.css'),'utf8');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
const results=[];
try {
  for(const theme of ['light','dark']) for(const width of [320,1280]) {
    const page=await browser.newPage({viewport:{width,height:800},colorScheme:theme,reducedMotion:'reduce'});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${tokens}\n${css}\nbody{margin:0;padding:16px;box-sizing:border-box;background:var(--engine-bg);color:var(--engine-text);font-family:system-ui}main{max-width:600px}dialog{max-width:70vw}button{min-height:44px}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`}));
    await page.goto('https://courseforge.test/');
    await page.waitForFunction(()=>window.qa?.context());
    await page.evaluate(()=>{
      window.liveEvents=[];
      new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.textContent)window.liveEvents.push(node.textContent)}).observe(document.querySelector('[aria-live]'),{childList:true,subtree:true});
      window.sealed=window.qa.context();
      window.failure={flow:'Creación',operation:'Guardar base',kind:'failure',message:'No se pudo guardar. <img src=x onerror=alert(1)>',resource:{type:'curso',id:'curso-a',title:'Curso de seguridad'},reference:'REF-LOCAL'};
      document.querySelector('#origin').focus();
      window.key=window.qa.reportWorkflowFailure(window.failure,window.sealed);
    });
    const panel=page.getByRole('region',{name:'Avisos del espacio de trabajo'});
    await panel.waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'origin','El reporte no roba foco');
    assert.equal(await panel.locator('img').count(),0,'HTML literal');
    assert.ok((await panel.innerText()).includes('<img src=x onerror=alert(1)>'));
    await page.evaluate(()=>{window.qa.reportWorkflowFailure(window.failure,window.sealed);window.qa.reportWorkflowFailure(window.failure,window.sealed)});
    await page.getByLabel('3 ocurrencias').waitFor();
    assert.equal(await page.evaluate(()=>window.liveEvents.length),1,'Solo un alta, sin anuncios de incrementos');
    await page.evaluate(()=>{document.querySelector('#second').showModal();document.querySelector('#first').showModal()});
    await page.waitForFunction(()=>document.querySelector('[role=region]')?.closest('dialog')?.id==='first');
    assert.equal(await page.evaluate(()=>document.querySelector('[aria-live]').closest('dialog').id),'first');
    assert.equal(await page.locator('[aria-live] span').count(),0,'Cambiar de anfitrión no vuelve a insertar anuncios anteriores');
    const modalFocus=await page.evaluate(()=>document.activeElement.textContent);
    await page.evaluate(()=>window.qa.reportWorkflowFailure({...window.failure,operation:'Validar borrador'},window.sealed));
    await page.getByRole('heading',{name:'Creación · Validar borrador'}).waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),modalFocus,'El reporte dentro de un modal tampoco roba foco');
    await page.evaluate(()=>{document.querySelector('#first').close();document.querySelector('#second').close()});
    await page.waitForFunction(()=>!document.querySelector('[role=region]')?.closest('dialog'));
    await page.evaluate(()=>{document.querySelector('#first').showModal();document.querySelector('#second').showModal()});
    await page.waitForFunction(()=>document.querySelector('[role=region]')?.closest('dialog')?.id==='second');
    await page.evaluate(()=>document.querySelector('#second').remove());
    await page.waitForFunction(()=>document.querySelector('[role=region]')?.closest('dialog')?.id==='first');
    await page.evaluate(()=>document.querySelector('#first').close());
    await page.waitForFunction(()=>!document.querySelector('[role=region]')?.closest('dialog'));
    const close=page.getByRole('button',{name:'Cerrar aviso de Curso de seguridad: Guardar base'});
    await close.focus();await page.keyboard.press('Enter');
    await page.evaluate(()=>window.qa.dismissAllWorkflowNotices());
    await panel.waitFor({state:'detached'});
    await page.evaluate(()=>window.qa.reportWorkflowFailure(window.failure,window.sealed));
    assert.equal(await panel.count(),0,'Cerrar suprime la racha');
    await page.evaluate(()=>{window.qa.resolveWorkflowOccurrence(window.key,window.sealed);window.qa.reportWorkflowFailure(window.failure,window.sealed)});
    await panel.waitFor({state:'visible'});
    await page.evaluate(()=>window.qa.identity(null));
    await panel.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>window.qa.reportWorkflowFailure(window.failure,window.sealed)),null);
    await page.evaluate(()=>window.qa.identity({userId:'persona-a',organizationId:'empresa-a'}));
    await panel.waitFor({state:'visible'});
    await page.evaluate(()=>window.qa.identity({userId:'persona-a',organizationId:'empresa-b'}));
    await panel.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>window.qa.reportWorkflowFailure(window.failure,window.sealed)),null);
    await page.evaluate(()=>{window.qa.identity({userId:'persona-b',organizationId:null})});
    await page.waitForFunction(()=>window.qa.context()?.userId==='persona-b');
    assert.equal(await panel.count(),0);
    await page.evaluate(()=>{
      const context=window.qa.context();
      window.qa.reportWorkflowFailure({...window.failure,message:'El borrador no pudo guardarse. Inténtalo de nuevo.',resource:{type:'curso',id:'nuevo',title:'Introducción a la seguridad'}},context);
      window.qa.reportWorkflowFailure({flow:'Avatar',operation:'Consultar resultado',kind:'unconfirmed',resource:{type:'avatar',id:'avatar-local',title:'Presentadora del curso'}},context);
    });
    await page.getByText('Resultado sin confirmar',{exact:false}).first().waitFor();
    assert.equal(await page.locator('[aria-live]').count(),1);
    assert.equal(await page.locator('[role=alert]').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await page.screenshot({path:path.join(output,`phase1-${theme}-${width}.png`),fullPage:true});
    await page.evaluate(()=>{for(let i=0;i<30;i++)window.qa.reportWorkflowFailure({...window.failure,resource:{type:'curso',id:'lote-'+i,title:'Curso del lote '+i}},window.qa.context())});
    assert.equal(await panel.locator('li').count(),32,'No se descartan avisos por capacidad');
    assert.equal(await panel.evaluate(el=>el.scrollHeight>el.clientHeight&&el.getBoundingClientRect().bottom<=innerHeight),true,'Scroll propio acotado al viewport');
    await page.getByRole('button',{name:'Cerrar todos',exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    await page.reload();await page.waitForFunction(()=>window.qa?.context());
    assert.equal(await panel.count(),0,'Una recarga completa vacía los avisos');
    results.push({theme,width,status:'correcto',checks:'altas, contador, HTML literal, foco, teclado, diálogos en ambos órdenes, cierre y eliminación de anfitrión, identidad, cierre total, recarga, overflow'});
    console.log(`PASS Chrome ${theme} ${width}px`);
    await page.close();
  }
} finally {await browser.close()}
await writeFile(path.join(output,'phase1-smoke.json'),JSON.stringify(results,null,2)+'\n');
