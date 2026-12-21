const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { load } = require('cheerio');
const { resolve } = require('node:path');
const { readFileSync, writeFileSync } = require('node:fs');
const { documentFixture } = require('../apps/web/.tmp/course-delivery-tests/src/domains/course-delivery/__tests__/delivery-documents.fixture.js');

async function main() {
  await build({ bundle:true, outfile:resolve('.tmp/hybrid-assignment-view.cjs'), format:'cjs', platform:'node', jsx:'automatic',
    tsconfig:'apps/web/tsconfig.json', external:['react','react-dom/server'], stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
      import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server';
      import {AgendaEditor} from './apps/web/src/domains/course-delivery/components/AgendaEditor';
      export function render(controller){return renderToStaticMarkup(<AgendaEditor controller={controller} active={false} onBase={()=>{}}/>)}
    `}});
  const { render } = require(resolve('.tmp/hybrid-assignment-view.cjs'));
  const {workspace,id,context}=documentFixture();
  workspace.document.config.mode='HYBRID';
  workspace.document.agenda[0].coverage.push({lessonId:'live-only',scope:'Caso en vivo',review:false});
  workspace.document.hybridRoute=[{kind:'ASYNCHRONOUS',id:'10000000-0000-4000-8000-000000000002',title:'Preparación individual',minutes:60,lessonIds:['lesson','async-only']},{kind:'SYNCHRONOUS',sessionId:id}];
  const lessons=[context.lessons[0],{id:'live-only',title:'Caso de aplicación en equipo',module:'Módulo de práctica',objective:'Aplicar criterios'},
    {id:'async-only',title:'Preparación individual de conceptos',module:'Módulo de fundamentos',objective:'Comprender conceptos'}];
  const controller={snapshot:{workspace,settings:[],lessons,syllabusApproved:true,syllabusHash:workspace.document.syllabusHash},busy:false};
  let $=load(render(controller));
  // El editor usa EngineSelect (combobox) por lección; el valor visible es la etiqueta del destino.
  const destino=title=>$('[role=combobox]').filter((_,element)=>$(element).attr('aria-label')==='Destino de '+title);
  const destinos=lessons.map(lesson=>destino(lesson.title));
  assert.deepEqual(destinos.map(choice=>choice.length),[1,1,1]);
  assert.deepEqual(destinos.map(choice=>choice.text().trim()),['Compartida','Solo Hub','Solo Academy']);
  const resumen=Object.fromEntries($('[aria-label="Resumen de destinos"] > div').toArray().map(stat=>[$(stat).find('span').last().text(),Number($(stat).find('strong').text())]));
  assert.deepEqual(resumen,{'Solo Hub':1,'Solo Academy':1,'Compartidas':1,'Sin asignar':0});
  const guardar=page=>page('button').filter((_,element)=>page(element).text().trim()==='Guardar recorrido híbrido');
  assert.equal(guardar($).prop('disabled'),true);
  const markup=$('body').html();
  const css=readFileSync(resolve('.tmp/hybrid-assignment-view.css'),'utf8');
  writeFileSync(resolve('.tmp/hybrid-assignment-visual.html'),`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA local · Asignación de modalidades</title><style>
    :root{--engine-border:#ced9e2;--engine-text:#10243a;--engine-canvas:#f6f9fa;--engine-surface-solid:white;--engine-text-muted:#456;--engine-accent-strong:#008a7e}
    *{box-sizing:border-box}body{font:16px system-ui;background:#edf4f6;margin:0;padding:24px;color:#10243a}main{max-width:1050px;margin:auto;background:white;padding:24px;border-radius:16px}button,input,select,textarea{font:inherit}select{height:auto}button{padding:10px;border:1px solid #ced9e2;border-radius:8px}fieldset{min-width:0} ${css}
    </style><main><h1>Temario · Distribución del curso híbrido</h1><p>Prueba local con datos ficticios; no modifica cursos ni inicia generación.</p>${markup}</main></html>`);
  $=load(render({...controller,busy:true}));
  // Durante el guardado ningún destino ni el botón de guardado aceptan cambios.
  // El filtro solo cambia la vista; los selectores de destino y tramo sí escriben.
  const combos=$('[role=combobox]').toArray().filter(el=>/^(Destino de|Tramo de Academy de)/.test($(el).attr('aria-label')||''));
  assert.ok(combos.length>0);
  assert.ok(combos.every(el=>$(el).prop('disabled')||$(el).closest('fieldset[disabled]').length>0));
  assert.equal(guardar($).prop('disabled'),true);
  const changed = { ...controller.snapshot, syllabusHash: 'nueva-version' };
  const review = snapshot => load(render({snapshot,busy:false}))('button').filter((_, el) => el.children.some(child => child.type === 'text' && child.data === 'Revisar y conservar recorrido'));
  assert.equal(review(changed).length, 1);
  assert.equal(review({...changed, lessons:lessons.slice(0,2)}).length, 0);
  assert.equal(review({...changed, syllabusApproved:false}).prop('disabled'), true);
  assert.equal(review(controller.snapshot).length, 0);
  console.log('PASS UI: destinos explícitos, resumen, sesiones/tramos y edición bloqueada durante guardado');
}
main().catch(error=>{console.error(error);process.exitCode=1});
