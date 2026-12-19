import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// Runtime PGlite: variable explícita, el de CI (.tmp/sql-verification) o el local de web.
const pgliteCandidates = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const modulePath = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || pgliteCandidates.find(candidate => existsSync(resolve(candidate))) || pgliteCandidates[0]);
const { PGlite } = await import(pathToFileURL(modulePath).href);
const sql = await readFile('supabase/migrations/20261121010000_coordinated_material_retries.sql','utf8');
const reopenSql = await readFile('supabase/migrations/20261210010000_reopen_material_lesson_corrections.sql','utf8');
const commitSql = (await readFile('supabase/migrations/20260915120000_pipeline_generation_commits.sql','utf8'))
  .match(/create or replace function public\.commit_material_generation\([\s\S]*?end \$\$;/)[0];
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function fixture(t, reopen = true) {
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table materials(id uuid primary key,version integer,state text,qa_decision jsonb,updated_at timestamptz);
    create table material_lessons(id uuid primary key,materials_id uuid,state text,iteration_count integer not null default 1,max_iterations integer not null default 4,created_at timestamptz default now(),updated_at timestamptz,dod jsonb not null default '{}');
    create table material_components(id uuid primary key default gen_random_uuid(),material_lesson_id uuid,type text,content jsonb not null,source_refs text[],assets jsonb,validation_status text,validation_errors text[],iteration_number integer,generated_at timestamptz,unique(material_lesson_id,type));
    create table course_delivery_workspaces(artifact_id uuid primary key,organization_id uuid,revision integer);
    create table course_delivery_runs(id uuid primary key,artifact_id uuid,organization_id uuid,expected_revision integer,operation text,status text,units jsonb,lease_token uuid,lease_expires_at timestamptz,updated_at timestamptz,last_error text);
    grant select,update on all tables in schema public to service_role;`);
  await db.exec(sql); await db.exec(sql);
  await db.exec(commitSql);
  if (reopen) { await db.exec(reopenSql); await db.exec(reopenSql); }
  await db.query(`insert into materials values($1,1,'PHASE3_GENERATING',null,now())`,[id(1)]);
  await db.query(`insert into course_delivery_workspaces values($1,$2,1)`,[id(2),id(3)]);
  await db.query(`insert into course_delivery_runs(id,artifact_id,organization_id,expected_revision,operation,status,units,lease_token,lease_expires_at) values($1,$2,$3,1,'MATERIALS','RUNNING',$4::jsonb,$5,now()+interval '12 minutes')`,[id(4),id(2),id(3),JSON.stringify([{id:id(5),ready:false,error:'fallo',attempts:1}]),id(6)]);
  return db;
}
test('reproduce el bloqueo anterior con paquete aprobado y lección lista o marcada',async t=>{
  const db=await fixture(t,false);
  await db.query(`update materials set state='PHASE3_APPROVED',qa_decision='{"decision":"APPROVED"}'`);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$2,'APPROVABLE')`,[id(10),id(1)]);
  const reserve=()=>db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(10)]);
  await assert.rejects(reserve(),/MATERIAL_RETRY_CONFLICT/);
  await db.query(`update material_lessons set state='NEEDS_FIX'`);
  await assert.rejects(reserve(),/MATERIAL_RETRY_CONFLICT/);
});

test('reserva Academy sin alterar versión y rechaza duplicados y capacidad',async t=>{
  const db=await fixture(t);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$3,'GENERATING'),($2,$3,'NEEDS_FIX')`,[id(10),id(11),id(1)]);
  const retry=()=>db.query(`select reserve_material_lesson_retry($1,1,$2,1) as iteration`,[id(1),id(11)]);
  assert.equal((await retry()).rows[0].iteration,2);
  await assert.rejects(retry(),/MATERIAL_RETRY_CONFLICT/);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$3,'NEEDS_FIX'),($2,$3,'PENDING')`,[id(12),id(13),id(1)]);
  await assert.rejects(db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(12)]),/CAPACITY/);
  assert.equal((await db.query(`select claim_material_generation($1,1) as lesson`,[id(1)])).rows[0].lesson,null);
  assert.equal((await db.query(`select version from materials`)).rows[0].version,1);
});

test('reserva desde aprobación, guarda solo DIALOGUE y conserva tres lecciones, MP4 y asignaciones',async t=>{
  const db=await fixture(t);
  await db.query(`update materials set state='PHASE3_APPROVED',qa_decision='{"decision":"APPROVED"}'`);
  for (let n=10;n<14;n++) {
    await db.query(`insert into material_lessons(id,materials_id,state,dod) values($1,$2,'APPROVABLE','{"control3_consistency":"PASS"}')`,[id(n),id(1)]);
    await db.query(`insert into material_components(material_lesson_id,type,content,assets,iteration_number) values($1,'VIDEO_DEMO','{"title":"Demo conservada"}',$2::jsonb,1)`,[id(n),JSON.stringify({delivery_route_hash:'vigente',final_video_storage_path:`sinteticos/${n}.mp4`,video_assignment_id:id(n+100)})]);
  }
  await db.query(`insert into material_components(material_lesson_id,type,content,assets,iteration_number) values($1,'DIALOGUE','{"title":"Diálogo anterior"}','{"delivery_route_hash":"anterior"}',1)`,[id(10)]);
  const beforeVideos=(await db.query(`select * from material_components where type='VIDEO_DEMO' order by id`)).rows;
  const beforeLessons=(await db.query(`select * from material_lessons where id<>$1 order by id`,[id(10)])).rows;
  await db.exec('set role service_role');
  assert.equal((await db.query(`select reserve_material_lesson_retry($1,1,$2,1) as iteration`,[id(1),id(10)])).rows[0].iteration,2);
  const parent=(await db.query('select * from materials')).rows[0];
  assert.equal(parent.state,'PHASE3_GENERATING'); assert.equal(parent.qa_decision,null); assert.equal(parent.version,1);
  assert.equal((await db.query(`update materials set state='PHASE3_APPROVED' where id=$1 and version=1 and state='PHASE3_APPROVED' returning id`,[id(1)])).rows.length,0,
    'una decisión QA previa no puede restaurar la aprobación después de reservar');
  assert.deepEqual((await db.query('select dod from material_lessons where id=$1',[id(10)])).rows[0].dod,
    {control3_consistency:'PENDING',control4_sources:'PENDING',control5_quiz:'PENDING',errors:[]});
  await db.exec('reset role');
  const rows=[{type:'DIALOGUE',content:{title:'Diálogo vigente'},assets:{delivery_route_hash:'vigente'},iteration_number:2}];
  assert.equal((await db.query(`select commit_material_generation($1,1,$2,2,$3,true,null) as saved`,[id(1),id(10),JSON.stringify(rows)])).rows[0].saved,true);
  assert.equal((await db.query(`select commit_material_generation($1,1,$2,1,$3,true,null) as saved`,[id(1),id(10),JSON.stringify(rows)])).rows[0].saved,false);
  assert.deepEqual((await db.query(`select * from material_components where type='VIDEO_DEMO' order by id`)).rows,beforeVideos);
  assert.deepEqual((await db.query(`select * from material_lessons where id<>$1 order by id`,[id(10)])).rows,beforeLessons);
  assert.equal((await db.query(`select finish_material_generation($1,1) as done`,[id(1)])).rows[0].done,true);
  assert.equal((await db.query('select state from materials')).rows[0].state,'PHASE3_VALIDATING');
});

test('marcar retira QA sin consumir intentos y no interrumpe otra generación',async t=>{
  const db=await fixture(t);
  await db.query(`update materials set state='PHASE3_APPROVED',qa_decision='{"decision":"APPROVED"}'`);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$3,'APPROVABLE'),($2,$3,'GENERATING')`,[id(10),id(11),id(1)]);
  const mark=iteration=>db.query(`select mark_material_lesson_for_fix($1,1,$2,$3)`,[id(1),id(10),iteration]);
  await mark(1);
  assert.equal((await db.query('select state from materials')).rows[0].state,'PHASE3_GENERATING');
  assert.equal((await db.query('select qa_decision from materials')).rows[0].qa_decision,null);
  assert.equal((await db.query('select iteration_count from material_lessons where id=$1',[id(10)])).rows[0].iteration_count,1);
  await db.query(`update material_lessons set state='GENERATED' where id=$1`,[id(11)]);
  await mark(1);
  assert.equal((await db.query('select state from materials')).rows[0].state,'PHASE3_NEEDS_FIX');
  await db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(10)]);
  await assert.rejects(mark(1),/MATERIAL_RETRY_CONFLICT/);
  assert.equal((await db.query('select state from material_lessons where id=$1',[id(10)])).rows[0].state,'GENERATING');
});

test('guardas rechazan estados, límite, relación, versión e iteración sin efectos parciales',async t=>{
  const db=await fixture(t);
  await db.query(`update materials set state='PHASE3_APPROVED',qa_decision='{"decision":"APPROVED"}'`);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$2,'APPROVABLE')`,[id(10),id(1)]);
  const snapshot=async()=>({parents:(await db.query('select * from materials order by id')).rows,lessons:(await db.query('select * from material_lessons order by id')).rows});
  const reject=async(params)=>{const before=await snapshot(); await assert.rejects(db.query('select reserve_material_lesson_retry($1,$2,$3,$4)',params),/MATERIAL_RETRY_CONFLICT/);assert.deepEqual(await snapshot(),before);};
  await reject([id(1),2,id(10),1]); await reject([id(1),1,id(10),2]); await reject([id(1),1,id(99),1]);
  await db.query(`insert into materials values($1,1,'PHASE3_APPROVED',null,now())`,[id(2)]);
  await reject([id(2),1,id(10),1]);
  for (const state of ['PHASE3_DRAFT','PHASE3_VALIDATING']) {
    await db.query('update materials set state=$1 where id=$2',[state,id(1)]); await reject([id(1),1,id(10),1]);
  }
  await db.query(`update materials set state='PHASE3_APPROVED' where id=$1`,[id(1)]);
  for (const state of ['GENERATING','PENDING','VALIDATING']) {
    await db.query('update material_lessons set state=$1',[state]); await reject([id(1),1,id(10),1]);
  }
  await db.query(`update material_lessons set state='APPROVABLE',iteration_count=max_iterations`);
  await reject([id(1),1,id(10),4]);
});

test('reservas simultáneas solo consumen un intento; capacidad fallida conserva QA',async t=>{
  const db=await fixture(t);
  await db.query(`update materials set state='PHASE3_READY_FOR_QA',qa_decision='{"decision":"APPROVED"}'`);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$2,'GENERATED')`,[id(10),id(1)]);
  const results=await Promise.allSettled([1,2].map(()=>db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(10)])));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.equal((await db.query('select iteration_count from material_lessons')).rows[0].iteration_count,2);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$3,'GENERATING'),($2,$3,'APPROVABLE')`,[id(11),id(12),id(1)]);
  await db.query(`update materials set qa_decision='{"decision":"APPROVED"}'`);
  const before=(await db.query('select * from materials')).rows;
  await assert.rejects(db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(12)]),/CAPACITY/);
  assert.deepEqual((await db.query('select * from materials')).rows,before);
});

test('reapertura y marcado no son ejecutables por clientes anónimos o autenticados',async t=>{
  const db=await fixture(t);
  for (const role of ['anon','authenticated']) {
    await db.exec(`set role ${role}`);
    for (const operation of ['reserve_material_lesson_retry','mark_material_lesson_for_fix']) {
      await assert.rejects(db.query(`select ${operation}($1,1,$2,1)`,[id(1),id(10)]),/permission denied/);
    }
    await db.exec('reset role');
  }
});
test('cierre Academy espera pendientes/activos y no cierra una versión nueva',async t=>{
  const db=await fixture(t);
  await db.query(`insert into material_lessons(id,materials_id,state) values($1,$2,'PENDING')`,[id(10),id(1)]);
  const finish=()=>db.query(`select finish_material_generation($1,1) as done`,[id(1)]);
  assert.equal((await finish()).rows[0].done,false);
  await db.query(`update material_lessons set state='GENERATING'`);
  assert.equal((await finish()).rows[0].done,false);
  await db.query(`update material_lessons set state='GENERATED'`);
  assert.equal((await db.query(`select finish_material_generation($1,2) as done`,[id(1)])).rows[0].done,false);
  assert.equal((await finish()).rows[0].done,true);
  await assert.rejects(db.query(`select reserve_material_lesson_retry($1,1,$2,1)`,[id(1),id(10)]),/CONFLICT/);
});
test('cola Hub idempotente, consume bajo lease y sobrevive al cierre',async t=>{
  const db=await fixture(t);
  const request=()=>db.query(`select request_delivery_material_retry($1,$2,$3,$4) as dispatch`,[id(2),id(3),id(4),id(5)]);
  assert.equal((await request()).rows[0].dispatch,false); await request();
  assert.deepEqual((await db.query(`select retry_units from course_delivery_runs`)).rows[0].retry_units,[id(5)]);
  await assert.rejects(db.query(`select take_delivery_material_retry($1,$2)`,[id(4),id(99)]),/STALE/);
  assert.equal((await db.query(`select finish_delivery_material_run($1,$2,'FAILED','fallo') as status`,[id(4),id(6)])).rows[0].status,'QUEUED');
  await db.query(`update course_delivery_runs set status='RUNNING',lease_token=$1`,[id(6)]);
  assert.equal((await db.query(`select take_delivery_material_retry($1,$2) as unit`,[id(4),id(6)])).rows[0].unit,id(5));
  assert.deepEqual((await db.query(`select retry_units from course_delivery_runs`)).rows[0].retry_units,[]);
  await assert.rejects(request(),/CONFLICT/);
});
test('Hub rechaza unidad ajena, tenant ajeno, límite de intentos y cancelación',async t=>{
  const db=await fixture(t);
  await assert.rejects(db.query(`select request_delivery_material_retry($1,$2,$3,$4)`,[id(2),id(99),id(4),id(5)]),/CONFLICT/);
  await assert.rejects(db.query(`select request_delivery_material_retry($1,$2,$3,$4)`,[id(2),id(3),id(4),id(99)]),/CONFLICT/);
  await db.query(`update course_delivery_runs set units=jsonb_set(units,'{0,attempts}','4')`);
  await assert.rejects(db.query(`select request_delivery_material_retry($1,$2,$3,$4)`,[id(2),id(3),id(4),id(5)]),/CONFLICT/);
  await db.query(`update course_delivery_runs set status='CANCELLED'`);
  assert.equal((await db.query(`select finish_delivery_material_run($1,$2,'COMPLETED',null) as status`,[id(4),id(6)])).rows[0].status,'NOT_CLAIMED');
});
test('RPC nuevas niegan ejecución a clientes autenticados y anónimos',async t=>{
  const db=await fixture(t);
  for(const role of ['authenticated','anon']) {
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query(`select finish_material_generation($1,1)`,[id(1)]),/permission denied/);
    await assert.rejects(db.query(`select request_delivery_material_retry($1,$2,$3,$4)`,[id(2),id(3),id(4),id(5)]),/permission denied/);
    await db.exec('reset role');
  }
});
test('un fallo fatal no vuelve a despachar reintentos pendientes de Hub',async t=>{
  const db=await fixture(t);
  await db.query(`select request_delivery_material_retry($1,$2,$3,$4)`,[id(2),id(3),id(4),id(5)]);
  assert.equal((await db.query(`select finish_delivery_material_run($1,$2,'FAILED','entradas cambiaron',true) as status`,[id(4),id(6)])).rows[0].status,'FAILED');
  assert.deepEqual((await db.query(`select retry_units from course_delivery_runs`)).rows[0].retry_units,[]);
});
