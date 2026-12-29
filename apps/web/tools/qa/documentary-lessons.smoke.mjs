import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const webRoot = path.resolve(import.meta.dirname, '../..');
const require = createRequire(path.join(webRoot, 'package.json'));
const runtimeModules = process.argv[2];
const { chromium } = await import(runtimeModules ? pathToFileURL(path.join(runtimeModules, 'playwright/index.mjs')).href : 'playwright');
const output = path.join(webRoot, '.tmp/documentary-lessons-qa');
await mkdir(output, { recursive: true });
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const outline = [1, 2].map(n => ({
  id: id(n), title: `Módulo ${n}: herramientas para interpretar documentos`, objective_general_ref: 'Interpretar el contenido de un documento con criterio.', sourceQuote: '',
  lessons: [1, 2].map(l => ({ id: id(n * 10 + l), title: `Lección ${n}.${l}: lectura y análisis de documentos`, objective_specific: 'Identificar y contrastar los conceptos principales.', topics: ['Lectura crítica', 'Evidencia documental'], sourceQuote: 'Un fragmento del documento original conserva su contenido.' })),
}));
const document = { fileId: id(80), filename: 'manual-de-lectura-y-evidencia-documental-con-un-nombre-extenso.txt', mimeType: 'text/plain', sizeBytes: 128, characterCount: 128, text: 'Contenido documental de prueba. '.repeat(4) };
const snapshot = {
  policy: 'DOCUMENTS_AND_WEB', configured: true, revision: 7, curriculumHash: 'a'.repeat(32), planReady: true, approved: false, canApprove: true,
  lessons: [1, 2].map(n => ({id: `lesson-${n}`, title: `Lección ${n}: interpretación y contraste de evidencia documental`, webRequired: 1, requirements: [{id: `goal-${n}`,label: `Objetivo de la lección ${n}`}]})),
  evidence: [
    {id: id(81),type:'DOCUMENT',title:'Manual compartido del curso',text:'Contenido documental para todas las lecciones.'},
    {id: id(82),type:'WEB',title:'Referencia exclusiva de la lección uno',text:'Referencia uno con contenido verificable.',lessonId:'lesson-1'},
    {id: id(83),type:'WEB',title:'Referencia exclusiva de la lección dos',text:'Referencia dos con contenido verificable.',lessonId:'lesson-2'},
  ], associations: [],
};
const bundle = await build({
  stdin: {resolveDir:webRoot,loader:'tsx',contents:`
    import { useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import { SyllabusImportOutlineEditor } from './src/domains/syllabus/components/SyllabusImportOutlineEditor';
    import { SyllabusDocumentUploader } from './src/domains/syllabus/components/SyllabusDocumentUploader';
    import { SyllabusImportPanel } from './src/domains/syllabus/components/SyllabusImportPanel';
    import { CourseSourceCuration } from './src/domains/course-sources/CourseSourceCuration';
    import { CourseSourceReviewPanel } from './src/domains/course-sources/CourseSourceReviewPanel';
    function Fixture() {
      const [outline,setOutline]=useState(${JSON.stringify(outline)});
      const [blocked,setBlocked]=useState(false);
      const [documents,setDocuments]=useState([]);
      const [uploading,setUploading]=useState(false);
      window.__qaOutline=outline;
      window.__qaDocuments=documents;
      return <main className="qa-documentary soflia-engine-shell">
        <h1>Lecciones desde tus documentos</h1>
        {location.pathname==='/import' ? <SyllabusImportPanel artifactId="import-course" onCompleted={async()=>{}} /> : <>
          <section aria-label="Editor de lecciones">
            <label><input type="checkbox" checked={blocked} onChange={event=>setBlocked(event.target.checked)} /> Bloquear edición</label>
            <SyllabusImportOutlineEditor outline={outline} onChange={setOutline} disabled={blocked} />
          </section>
          <section aria-label="Carga documental"><SyllabusDocumentUploader artifactId="upload-course" documents={documents} onChange={setDocuments} onUploadingChange={setUploading} persistDocuments /><output aria-label="Estado de subida">{uploading?'ocupado':'listo'}</output></section>
          <CourseSourceCuration artifactId="sources-course" onNext={()=>{window.__qaNext=true;}}><p>Ruta web histórica</p></CourseSourceCuration>
          <CourseSourceReviewPanel artifactId="review-course" />
        </>}
      </main>;
    }
    createRoot(document.getElementById('root')).render(<Fixture />);
  `},
  tsconfig:path.join(webRoot,'tsconfig.json'),bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',outfile:path.join(output,'fixture.js'),
  plugins:[{name:'navegacion-local-qa',setup(build){
    build.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'qa'}));
    build.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:'export const useRouter=()=>({refresh:()=>{}});'}));
    build.onResolve({filter:/curation\/actions\/curation\.actions$/},()=>({path:'curation-actions',namespace:'qa-actions'}));
    build.onLoad({filter:/.*/,namespace:'qa-actions'},()=>({contents:`export const getCurationSnapshotAction=async()=>({success:true,curation:null,rows:[]});export const startCurationAction=async()=>{throw new Error('La QA documental no inicia búsquedas reales.');};`}));
  }}],
});
const globalsPath=path.join(webRoot,'src/app/globals.css');
const globals=await readFile(globalsPath,'utf8');
const tailwind=await require('postcss')([require('@tailwindcss/postcss')()]).process(
  globals.replace('@import "tailwindcss";','@import "tailwindcss" source(none);') +
  '\n@source "../domains/syllabus/components/SyllabusImportOutlineEditor.tsx";\n@source "../domains/syllabus/components/SyllabusImportPanel.tsx";' +
  '\n@source "../domains/syllabus/components/SyllabusDocumentUploader.tsx";\n@source "../domains/course-sources";', {from:globalsPath});
let fonts='';
for(const [file,family,weight] of [['newsreader-roman.ttf','QA Display','300 400'],['inter-tight.ttf','QA UI','400 700'],['ibm-plex-sans.ttf','QA Label','400 600']]) {
  const data=await readFile(path.join(webRoot,'src/app/fonts',file));
  fonts+=`@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${data.toString('base64')});font-weight:${weight};font-display:swap}`;
}
const css=fonts+tailwind.css+bundle.outputFiles.find(f=>f.path.endsWith('.css')).text+`
 :root,body{--font-newsreader:'QA Display';--font-inter-tight:'QA UI';--font-ibm-plex:'QA Label'}
 *{box-sizing:border-box}.qa-documentary{display:grid;gap:24px;max-width:1000px;margin:auto;padding:24px;min-width:0}.qa-documentary h1{font-size:40px;margin:0}
 @media(max-width:640px){.qa-documentary{padding:12px}.qa-documentary h1{font-size:32px}}
`;
const javascript=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text;
const browser=await chromium.launch({channel:'chrome',headless:true});
const results=[];
try {
  for(const theme of ['light','dark']) for(const width of [1280,320]) {
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    let review=structuredClone(snapshot),curationSnapshot={...snapshot,policy:'DOCUMENTS_ONLY'},uploads=0;
    const posts=[];
    let releaseUseAll,releaseSave;
    const useAllReady=new Promise(resolve=>{releaseUseAll=resolve;});
    const saveReady=new Promise(resolve=>{releaseSave=resolve;});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es" class="${theme}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><div id="root"></div></body></html>`});
      if(url.pathname==='/api/syllabus/documents') {
        uploads++;
        assert.match(request.headers()['content-type'],/multipart\/form-data/);
        assert.match(request.postDataBuffer().toString(),/persistDocuments/);
        return json({documents:[document]});
      }
      if(url.pathname.includes('/sources/review')) {
        const isCuration=url.pathname.includes('/sources-course/');
        if(request.method()==='POST') {
          const payload=request.postDataJSON();posts.push(payload);
          if(payload.action==='use-all') {await useAllReady;return json({});}
          if(payload.action==='save') {await saveReady;review={...review,associations:payload.associations,revision:8};}
        }
        return json(isCuration?curationSnapshot:review);
      }
      return route.abort();
    });
    await page.goto('https://courseforge.test/');await page.addScriptTag({content:javascript});
    assert.equal(await page.evaluate(()=>isSecureContext),true);
    const editor=page.getByRole('region',{name:'Editor de lecciones',exact:true});
    const title=editor.getByRole('textbox',{name:'Lección 1.1',exact:true});
    await title.fill('Lección revisada por la persona autora');
    assert.equal(await page.evaluate(()=>window.__qaOutline[0].lessons[0].title),'Lección revisada por la persona autora');
    assert.equal(await title.getAttribute('maxlength'),'500');
    const lesson=editor.getByRole('group',{name:'Lección 1.1',exact:true});
    await lesson.getByRole('textbox',{name:'Objetivo específico',exact:false}).fill('Un objetivo revisado sin perder el identificador.');
    await lesson.getByRole('textbox',{name:'Temas incluidos, uno por línea',exact:true}).fill('Tema A\nTema B');
    assert.deepEqual(await page.evaluate(()=>window.__qaOutline[0].lessons[0].topics),['Tema A','Tema B']);
    assert.equal(await page.evaluate(()=>window.__qaOutline[0].lessons[0].id),id(11));
    await lesson.getByRole('button',{name:'Bajar lección',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__qaOutline[0].lessons[1].id),id(11));
    const moduleCard=editor.getByRole('region',{name:'Módulo 1',exact:true});
    await moduleCard.getByRole('button',{name:'Bajar módulo',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__qaOutline[1].id),id(1));
    await moduleCard.getByRole('button',{name:'Agregar lección',exact:true}).click();
    await page.waitForFunction(()=>window.__qaOutline[0].lessons.length===3).catch(async error=>{
      console.log('Diagnóstico de ordenación local:',await page.evaluate(()=>window.__qaOutline.map(item=>({id:item.id,lessons:item.lessons.length}))));
      await page.screenshot({path:path.join(output,'ordering-diagnostic.png'),fullPage:true});
      throw error;
    });
    assert.equal(await page.evaluate(()=>window.__qaOutline[0].lessons.length),3);
    await editor.getByRole('group',{name:'Lección 1.3',exact:true}).getByRole('button',{name:'Eliminar lección',exact:true}).click();
    await page.waitForFunction(()=>window.__qaOutline[0].lessons.length===2);
    assert.equal(await page.evaluate(()=>window.__qaOutline[0].lessons.length),2);
    await page.getByLabel('Bloquear edición',{exact:true}).check();
    assert.equal(await moduleCard.getByRole('textbox',{name:'Título del módulo 1',exact:true}).isDisabled(),true);
    assert.equal(await moduleCard.getByRole('button',{name:'Agregar lección',exact:true}).isDisabled(),true);
    await page.getByLabel('Bloquear edición',{exact:true}).uncheck();
    await title.focus();
    assert.equal(await title.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
    await page.evaluate(()=>document.fonts.ready);
    await moduleCard.screenshot({path:path.join(output,`outline-${theme}-${width}.png`)});
    const file=page.getByLabel('Subir documentos fuente',{exact:true});
    await file.setInputFiles({name:'archivo.exe',mimeType:'application/octet-stream',buffer:Buffer.from('prueba')});
    await page.getByRole('alert').filter({hasText:'usa PDF, DOCX, PPTX o TXT'}).waitFor();assert.equal(uploads,0);
    await file.setInputFiles({name:document.filename,mimeType:'text/plain',buffer:Buffer.from(document.text)});
    await page.getByRole('list',{name:'Documentos fuente procesados'}).waitFor();
    assert.equal(uploads,1);assert.equal(await page.evaluate(()=>window.__qaDocuments[0].fileId),document.fileId);
    await page.getByRole('button',{name:`Quitar ${document.filename}`,exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__qaDocuments.length),0);
    const sources=page.getByRole('region',{name:'Conjunto completo de fuentes',exact:true});
    await sources.locator('summary').first().click();
    assert.match(await sources.locator('ul').last().innerText(),/Manual compartido/);
    assert.doesNotMatch(await sources.locator('ul').last().innerText(),/Referencia exclusiva/);
    const reviewPanel=page.getByRole('region',{name:'Política y cobertura documental',exact:true}).filter({has:page.getByRole('heading',{name:'Revisión de respaldo por lección'})});
    const select=reviewPanel.getByRole('combobox',{name:`Evidencia: ${snapshot.lessons[0].title} / Objetivo de la lección 1`,exact:true});
    await select.press('Enter');
    const list=page.getByRole('listbox');
    assert.equal(await list.getByRole('option').count(),3);
    assert.doesNotMatch(await list.innerText(),/Referencia exclusiva de la lección dos/);
    await list.getByRole('option').filter({hasText:'Referencia exclusiva de la lección uno'}).click();
    await reviewPanel.getByRole('checkbox',{name:'He revisado el contenido y respalda este objetivo/tema',exact:true}).check();
    const savingRequest=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/sources/review')&&req.postDataJSON().action==='save');
    await reviewPanel.getByRole('button',{name:'Guardar revisión',exact:true}).click();await savingRequest;
    await page.waitForFunction(()=>document.querySelector('[role="combobox"]:disabled'));
    assert.equal(await select.isDisabled(),true);
    assert.equal(posts.at(-1).action,'save');assert.equal(posts.at(-1).expectedRevision,7);
    assert.equal(posts.at(-1).associations[0].evidenceId,id(82));assert.equal(posts.at(-1).associations[0].verified,true);
    releaseSave();await reviewPanel.getByText('Configuración guardada.',{exact:true}).waitFor();
    review={...review,policy:'DOCUMENTS_ONLY'};
    await reviewPanel.getByRole('button',{name:'Actualizar revisión',exact:true}).click();
    await page.waitForFunction(()=>[...document.querySelectorAll('input[type="radio"][value="DOCUMENTS_ONLY"]')].filter(el=>el.checked).length===2);
    await select.press('Enter');
    assert.equal(await list.getByRole('option').count(),2);assert.doesNotMatch(await list.innerText(),/Referencia exclusiva/);
    await page.keyboard.press('Escape');
    const proceed=sources.getByRole('button').last();
    const useAllRequest=page.waitForRequest(req=>req.method()==='POST'&&req.url().includes('/sources/review')&&req.postDataJSON().action==='use-all');
    await proceed.click();await useAllRequest;assert.equal(await proceed.isDisabled(),true);assert.equal(await proceed.getAttribute('aria-busy'),'true');
    assert.equal(posts.at(-1).action,'use-all');assert.equal(posts.at(-1).curriculumHash,snapshot.curriculumHash);
    releaseUseAll();await page.waitForFunction(()=>window.__qaNext===true);
    curationSnapshot={...curationSnapshot,planReady:false};
    await sources.getByRole('button',{name:'Actualizar fuentes disponibles',exact:true}).click();
    await sources.getByText('Aprueba el plan vigente antes de continuar a Materiales.',{exact:true}).waitFor();
    assert.equal(await proceed.isDisabled(),true);
    assert.equal(posts.filter(item=>item.action==='use-all').length,1);
    await sources.screenshot({path:path.join(output,`evidence-${theme}-${width}.png`)});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    results.push({theme,width,editing:true,ordering:true,disabled:true,upload:true,filtering:true,save:true,continue:true});
    await page.close();
  }
  for(const theme of ['light','dark']) for(const width of [1280,320]) {
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    let entry={id:id(90),revision:3,status:'REVIEW_REQUIRED',candidate_outline:structuredClone(outline),extracted_outline:outline,issues:[],unassigned_topics:[],proposals:[],attempt_count:1,lease_expires_at:null};
    const posts=[];const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/import')return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es" class="${theme}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><div id="root"></div></body></html>`});
      if(url.pathname==='/api/syllabus/imports') {
        if(route.request().method()==='POST') {
          const payload=route.request().postDataJSON();posts.push(payload);
          if(payload.action==='revise')entry={...entry,candidate_outline:payload.outline,revision:4};
          if(payload.action==='confirm')entry={...entry,status:'CONFIRMED',revision:5};
        }
        return route.fulfill({contentType:'application/json',body:JSON.stringify({enabled:true,import:entry,documents:[{id:document.fileId,filename:document.filename}],original:null})});
      }
      return route.abort();
    });
    await page.goto('https://courseforge.test/import');await page.addScriptTag({content:javascript});
    const save=page.getByRole('button',{name:'Guardar correcciones',exact:true});
    await save.waitFor();assert.equal(await save.isDisabled(),true);
    const confirm=page.getByRole('button',{name:'Confirmar estructura',exact:true});
    assert.equal(await confirm.isDisabled(),true);
    await page.getByRole('textbox',{name:'Lección 1.1',exact:true}).fill('Lección corregida desde el documento');
    const acknowledgement=page.getByRole('checkbox',{name:'Revisé el documento, resolví los temas pendientes y confirmo esta estructura.',exact:true});
    await acknowledgement.check();assert.equal(await confirm.isDisabled(),true);
    await save.click();await page.waitForFunction(()=>document.querySelector('button')&&[...document.querySelectorAll('button')].some(el=>el.textContent.includes('Guardar correcciones')&&el.disabled));
    assert.equal(posts[0].action,'revise');assert.equal(posts[0].expectedRevision,3);
    assert.equal(posts[0].outline[0].lessons[0].title,'Lección corregida desde el documento');
    assert.equal(posts[0].outline[0].lessons[0].id,id(11));
    await acknowledgement.uncheck();assert.equal(await confirm.isDisabled(),true);
    await acknowledgement.check();assert.equal(await confirm.isDisabled(),false);
    await confirm.click();await page.getByRole('button',{name:'Completar objetivos y preparar temario',exact:true}).waitFor();
    assert.equal(posts.at(-1).action,'confirm');assert.equal(posts.at(-1).expectedRevision,4);
    assert.equal(posts.at(-1).acknowledgeIssues,true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    results.push({theme,width,importPanel:true,revision:true,confirmationGuard:true});
    await page.close();
  }
  await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));
  console.log('QA documental: claro/oscuro a 1280/320 px; edición, orden, bloqueo, subida simulada, filtrado por lección, guardado y continuación aprobados.');
} finally {await browser.close();}
