import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const candidates = ['.tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js', 'apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js'];
const { PGlite } = await import(pathToFileURL(resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || candidates.find(existsSync) || candidates[0])).href);
const migration = await readFile('supabase/migrations/20261231120000_synchronize_material_lesson_plan.sql', 'utf8');
const alignment = await readFile('supabase/migrations/20261231130000_align_material_lesson_plan_match.sql', 'utf8');
const commitSql = (await readFile('supabase/migrations/20260915120000_pipeline_generation_commits.sql','utf8'))
  .match(/create or replace function public\.commit_material_generation\([\s\S]*?end \$\$;/)[0];
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const plan = { lesson_id: 'lesson-1', lesson_title: 'Lección', module_id: 'module-1', module_title: 'Módulo', oa_text: 'Aplicar el procedimiento',
  quiz_spec: { min_questions: 3, max_questions: 5, types: ['MULTIPLE_CHOICE','TRUE_FALSE'] },
  components: [{ type: 'READING', summary: 'Lectura' }, { type: 'QUIZ', summary: 'Evaluación' }, { type: 'VIDEO_DEMO', summary: 'Video' }] };
async function fixture(t) {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table artifacts(id uuid primary key); create table profiles(id uuid primary key);
    create function update_updated_at_column() returns trigger language plpgsql as $$ begin NEW.updated_at=now(); return NEW; end $$;`);
  for (const table of ['materials','material_lessons','material_components']) await db.exec(await readFile(`supabase/Scripts/${table}.sql`,'utf8'));
  await db.exec(`alter table material_components add column assets jsonb default '{}';
    create unique index on material_components(material_lesson_id,type);
    create table instructional_plans(artifact_id uuid primary key,state text,lesson_plans jsonb);
    grant select,update,insert on all tables in schema public to service_role;`);
  await db.exec(commitSql);
  await db.exec(migration); await db.exec(migration);
  await db.exec(alignment); await db.exec(alignment);
  await db.query('insert into artifacts values($1)',[id(1)]);
  await db.query(`insert into materials(id,artifact_id,state,qa_decision) values($1,$2,'PHASE3_GENERATING','{"decision":"APPROVED"}')`,[id(2),id(1)]);
  await db.query(`insert into instructional_plans values($1,'STEP_APPROVED',$2::jsonb)`,[id(1),JSON.stringify([plan])]);
  await db.query(`insert into material_lessons(id,materials_id,lesson_id,lesson_title,module_id,module_title,oa_text,expected_components,quiz_spec,state)
    values($1,$2,'lesson-1-G1','Lección','module-1','Módulo',$3,$4,$5::jsonb,'APPROVABLE')`,[id(3),id(2),plan.oa_text,plan.components.map(c=>c.type),JSON.stringify(plan.quiz_spec)]);
  for (let index=0;index<plan.components.length;index++) await db.query(`insert into material_components(id,material_lesson_id,type,content,assets,validation_status)
    values($1,$2,$3,'{"title":"Contenido conservado"}',$4::jsonb,'PASS')`,[id(10+index),id(3),plan.components[index].type,JSON.stringify({final_video_storage_path:'sinteticos/demo.mp4',course_source_evidence_id:id(90)})]);
  const sync = (current=plan,iteration=null,version=1) => db.query('select synchronize_material_lesson_plan($1,$2,$3,$4,$5::jsonb) as lesson',[id(2),version,id(3),iteration,JSON.stringify(current)]);
  const setPlan = current => db.query('update instructional_plans set lesson_plans=$1::jsonb',[JSON.stringify([current])]);
  const components = async () => (await db.query('select * from material_components order by type')).rows;
  return {db,sync,setPlan,components};
}

test('sincronizar un plan idéntico conserva componentes, assets, estado e intentos',async t=>{
  const {db,sync,components}=await fixture(t); const before=await components();
  await sync(); await sync();
  assert.deepEqual(await components(),before);
  const lesson=(await db.query('select * from material_lessons')).rows[0];
  assert.equal(lesson.state,'APPROVABLE'); assert.equal(lesson.iteration_count,0);
  assert.deepEqual(lesson.plan_snapshot,plan);
});

test('tras regenerar el plan actualiza el objetivo, marca contenido afectado y conserva IDs y archivos',async t=>{
  const {db,sync,setPlan,components}=await fixture(t); const before=await components();
  const next={...plan,oa_text:'Analizar y comparar el procedimiento',components:[plan.components[0],plan.components[1]]};
  await setPlan(next); const lesson=(await sync(next)).rows[0].lesson;
  assert.equal(lesson.oa_text,next.oa_text); assert.deepEqual(lesson.expected_components,['READING','QUIZ']);
  assert.equal(lesson.state,'PENDING'); assert.equal(lesson.iteration_count,0);
  const after=await components();
  for (let i=0;i<before.length;i++) {
    assert.equal(after[i].id,before[i].id); assert.deepEqual(after[i].content,before[i].content);
    assert.equal(after[i].assets.final_video_storage_path,before[i].assets.final_video_storage_path);
    assert.equal(after[i].assets.material_plan_requires_generation,after[i].type==='VIDEO_DEMO'?undefined:true);
  }
  assert.equal((await db.query('select qa_decision from materials')).rows[0].qa_decision,null);
});

test('un cambio de quiz conserva lectura y MP4 válidos y la marca sobrevive al siguiente intento',async t=>{
  const {db,sync,setPlan,components}=await fixture(t); await sync(); const before=await components();
  const next={...plan,quiz_spec:{...plan.quiz_spec,min_questions:5}};
  await setPlan(next); await sync(next);
  const after=await components();
  for(const row of after) {
    if(row.type==='QUIZ') assert.equal(row.assets.material_plan_requires_generation,true);
    else assert.deepEqual(row,before.find(item=>item.type===row.type));
  }
  await db.exec(`update material_lessons set state='GENERATING',iteration_count=1`);
  await sync(next,1);
  assert.equal((await components()).find(row=>row.type==='QUIZ').assets.material_plan_requires_generation,true);
});

test('reintento individual y commit rechazan otra versión, iteración, plan o estado aprobado',async t=>{
  const {db,sync,setPlan,components}=await fixture(t);
  await db.exec(`update material_lessons set state='GENERATING',iteration_count=1`);
  await assert.rejects(sync(plan,1,2),/MATERIAL_PLAN_CHANGED/);
  await assert.rejects(sync(plan,2),/MATERIAL_PLAN_CHANGED/);
  await sync(plan,1);
  const before=await components();
  const next={...plan,oa_text:'Objetivo nuevo'}; await setPlan(next);
  await assert.rejects(db.query(`select commit_material_generation_for_plan($1,1,$2,1,'[]',true,null,$3::jsonb)`,[id(2),id(3),JSON.stringify(plan)]),/MATERIAL_PLAN_CHANGED/);
  assert.deepEqual(await components(),before);
  await db.exec(`update instructional_plans set state='STEP_DRAFT'`);
  await assert.rejects(sync(next,1),/MATERIAL_PLAN_CHANGED/);
  assert.deepEqual(await components(),before);
});

test('el guardado confirmado limpia la marca solo del componente regenerado',async t=>{
  const {db,sync,setPlan,components}=await fixture(t); await sync();
  const next={...plan,quiz_spec:{...plan.quiz_spec,min_questions:5}}; await setPlan(next);
  await db.exec(`update material_lessons set state='GENERATING',iteration_count=1`); await sync(next,1);
  const before=await components();
  const rows=[{type:'QUIZ',content:{title:'Quiz actualizado'},assets:{},source_refs:[],validation_status:'PENDING',validation_errors:[],iteration_number:1,generated_at:new Date().toISOString()}];
  const result=await db.query(`select commit_material_generation_for_plan($1,1,$2,1,$3::jsonb,true,null,$4::jsonb) as ok`,[id(2),id(3),JSON.stringify(rows),JSON.stringify(next)]);
  assert.equal(result.rows[0].ok,true);
  const after=await components();
  assert.equal(after.find(row=>row.type==='QUIZ').assets.material_plan_requires_generation,undefined);
  assert.deepEqual(after.find(row=>row.type==='VIDEO_DEMO'),before.find(row=>row.type==='VIDEO_DEMO'));
});

test('los RPC no son ejecutables por roles públicos',async t=>{
  const {db,sync}=await fixture(t); await db.exec('set role authenticated');
  await assert.rejects(sync(),/permission denied/);
  await assert.rejects(db.query(`select commit_material_generation_for_plan($1,1,$2,1,'[]',true,null,$3::jsonb)`,[id(2),id(3),JSON.stringify(plan)]),/permission denied/);
});

test('no sincroniza una lección de otro paquete ni una copia desactualizada del plan',async t=>{
  const {db,sync,components}=await fixture(t); const before=await components();
  await assert.rejects(sync({...plan,oa_text:'Entrada anterior'}),/MATERIAL_PLAN_CHANGED/);
  await assert.rejects(db.query('select synchronize_material_lesson_plan($1,1,$2,null,$3::jsonb)',[id(2),id(999),JSON.stringify(plan)]),/MATERIAL_PLAN_CHANGED/);
  assert.deepEqual(await components(),before);
});

test('la guarda documental de publicación excluye retirados y rechaza un componente activo pendiente',async t=>{
  const {db}=await fixture(t);
  // Aislar la selección activa; las guardas de evidencia anteriores conservan su contrato.
  await db.exec(`alter table artifacts add column generation_metadata jsonb,add column source_evidence_id uuid,
      add column nombres jsonb,add column objetivos jsonb,add column descripcion jsonb;
    alter table instructional_plans add column upstream_dirty boolean default false,add column source_evidence_id uuid;
    create table syllabus(artifact_id uuid,upstream_dirty boolean,source_evidence_id uuid,modules jsonb);
    create table course_source_settings(artifact_id uuid,organization_id uuid,policy text);
    create function course_source_all_material_context(uuid,uuid,text[]) returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function course_source_receipt_valid(uuid,uuid,text,jsonb,text default null) returns boolean language sql as $$ select $1 is not null $$;`);
  await db.query(`insert into course_source_settings values($1,$2,'DOCUMENTS_ONLY')`,[id(1),id(99)]);
  await db.query(`update artifacts set source_evidence_id=$1`,[id(90)]);
  await db.query(`update instructional_plans set source_evidence_id=$1`,[id(90)]);
  await db.exec(`update material_lessons set expected_components=ARRAY['READING'];
    update material_components set assets='{}' where type<>'READING'`);
  await db.query('select assert_course_source_publication($1)',[id(1)]);
  await db.exec(`update material_components set assets=assets||'{"material_plan_requires_generation":true}' where type='READING'`);
  await assert.rejects(db.query('select assert_course_source_publication($1)',[id(1)]),/SOURCE_GENERATION_STALE/);
});

test('empareja la lección con el plan igual que findPlanDetails: ID normalizado y, sin ID, título',async t=>{
  const {db,sync,setPlan}=await fixture(t);
  const padded={...plan,lesson_id:' lesson-1 '}; await setPlan(padded);
  assert.equal((await sync(padded)).rows[0].lesson.oa_text,plan.oa_text);
  const untitled={...plan,lesson_id:null,lesson_title:'  LECCIÓN  ',oa_text:'Objetivo por título'};
  await setPlan(untitled); await db.exec(`update material_lessons set lesson_title='Leccion'`);
  const lesson=(await sync(untitled)).rows[0].lesson;
  assert.equal(lesson.oa_text,'Objetivo por título'); assert.equal(lesson.lesson_id,'lesson-1-G1');
});

test('con varias coincidencias usa la primera del plan y no empareja otra lección',async t=>{
  const {db,sync,setPlan}=await fixture(t);
  const first={...plan,oa_text:'Primera coincidencia'}, second={...plan,oa_text:'Segunda coincidencia'};
  await db.query('update instructional_plans set lesson_plans=$1::jsonb',[JSON.stringify([first,second])]);
  await assert.rejects(sync(second),/MATERIAL_PLAN_CHANGED/);
  assert.equal((await sync(first)).rows[0].lesson.oa_text,'Primera coincidencia');
  const other={...plan,lesson_id:'lesson-2',lesson_title:'Lección'}; await setPlan(other);
  await assert.rejects(sync(other),/MATERIAL_PLAN_CHANGED/);
  const reference=(await db.query(`select material_lesson_reference('undefined-G3') as a, material_lesson_reference(' lesson-4-g12 ') as b`)).rows[0];
  assert.equal(reference.a,null); assert.equal(reference.b,'lesson-4');
});
