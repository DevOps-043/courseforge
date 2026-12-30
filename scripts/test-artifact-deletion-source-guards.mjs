import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// PostgreSQL aislado; reutiliza el runtime temporal existente, sin .env ni red.
const runtime = resolve(process.env.COURSE_SOURCES_PGLITE_PATH || ['.tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js','apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js'].find(existsSync) || '.tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(runtime).href);
const migration = await readFile('supabase/migrations/20261105010000_course_owned_document_sources.sql', 'utf8');
const organization = '10000000-0000-4000-8000-000000000001';
const actor = '20000000-0000-4000-8000-000000000001';
const otherActor = '20000000-0000-4000-8000-000000000002';
const key = '30000000-0000-4000-8000-000000000001';
const otherOrganization = '10000000-0000-4000-8000-000000000002';
let sequence = 10;
const identifier = () => `40000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`;

async function database(generation = false) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table profiles(id uuid primary key);
    create table artifacts(id uuid primary key, organization_id uuid not null, created_by uuid references profiles(id),
      idea_central text not null, course_id text, state text not null default 'DRAFT',production_complete boolean default false,generation_metadata jsonb default '{}',nombres jsonb default '[]',objetivos jsonb default '[]',descripcion jsonb default '{}',validation_report jsonb default '{}');
    create table syllabus(artifact_id uuid primary key references artifacts(id),modules jsonb default '[]',state text default 'STEP_DRAFT',upstream_dirty boolean default false,upstream_dirty_source text);
    create table instructional_plans(artifact_id uuid primary key references artifacts(id),lesson_plans jsonb default '[]',state text default 'STEP_DRAFT',upstream_dirty boolean default false,upstream_dirty_source text);
    create table curation(id uuid primary key default gen_random_uuid(),artifact_id uuid unique references artifacts(id),state text default 'PHASE2_DRAFT',attempt_number integer default 1,qa_decision jsonb,upstream_dirty boolean default false,upstream_dirty_source text);
    create table curation_rows(id uuid primary key default gen_random_uuid(),curation_id uuid references curation(id),lesson_id text,apta boolean,source_ref text,validation_report jsonb);
    create table materials(id uuid primary key default gen_random_uuid(),artifact_id uuid unique references artifacts(id),state text default 'PHASE3_DRAFT',version integer default 1,upstream_dirty boolean default false,upstream_dirty_source text,prompt_version text,qa_decision jsonb,updated_at timestamptz default now());
    create table publication_requests(artifact_id uuid primary key references artifacts(id),status text default 'DRAFT',upstream_dirty boolean default false,upstream_dirty_source text);
    create table material_lessons(id uuid primary key default gen_random_uuid(),materials_id uuid references materials(id),lesson_id text,
      state text default 'PENDING',iteration_count integer default 0,max_iterations integer default 4,dod jsonb,updated_at timestamptz default now(),created_at timestamptz default now());
    create table material_components(id uuid primary key default gen_random_uuid(),material_lesson_id uuid references material_lessons(id),content jsonb,assets jsonb default '{}',
      type text not null default 'DIALOGUE',source_refs text[],validation_status text,validation_errors text[],iteration_number integer,generated_at timestamptz);
    grant select,insert,update on material_lessons,material_components to service_role;
    grant select,insert,update on artifacts,syllabus,instructional_plans,curation,curation_rows,materials,publication_requests to service_role;
    grant delete on curation_rows to service_role;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    create policy historical_permissive on storage.objects for all to anon,authenticated using(true) with check(true);
    grant usage on schema storage to anon,authenticated,service_role;
    grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
    grant usage on schema public to service_role,anon,authenticated;
    grant select,insert on artifacts to service_role;
    insert into profiles values ('${actor}'),('${otherActor}');`);
  await db.exec(migration);
  await db.exec(await readFile('supabase/migrations/20261106010000_course_source_extraction.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261106020000_course_source_lifecycle.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261106030000_course_source_policy_review.sql', 'utf8'));
  if (generation) {
    await db.exec(`alter table syllabus add column content_version integer default 0;
      alter table curation add column syllabus_content_version integer default 0;
      create table production_jobs(id uuid primary key default gen_random_uuid(),artifact_id uuid,material_component_id uuid,status text default 'PENDING',input_snapshot jsonb default '{}');
      create table production_assets(id uuid primary key default gen_random_uuid(),artifact_id uuid,material_component_id uuid,production_job_id uuid);
      grant select,insert,update on production_jobs,production_assets to service_role;
      create table organizations(id uuid primary key);
      insert into organizations values ('${organization}'), ('${otherOrganization}');
      create table model_settings(setting_type text);
      create table system_prompts(code text);`);
    await db.exec(await readFile('supabase/migrations/20260515120000_enforce_single_material_component_per_type.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20260915120000_pipeline_generation_commits.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261026160000_synchronous_course_delivery.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261106040000_course_source_generation.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261107010000_course_source_extraction_diagnostics.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261107020000_course_source_batch_runs.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261107030000_course_source_staged_extraction.sql', 'utf8'));
  }
  await db.exec('set role service_role');
  return db;
}
async function draft(db, request = key, org = organization, title = 'Curso documental') {
  return (await db.query('select public.create_course_source_draft($1,$2,$3,$4) as id', [org, actor, request, title])).rows[0].id;
}

async function reserve(db, course, overrides = {}) {
  const input = { org: organization, actor, key: identifier(), filename: 'manual.txt', mime: 'text/plain', bytes: 100,
    hash: sequence.toString(16).padStart(64, '0'), ...overrides };
  return (await db.query('select public.reserve_course_source_upload($1,$2,$3,$4,$5,$6,$7,$8) as entry',
    [course, input.org, input.actor, input.key, input.filename, input.mime, input.bytes, input.hash])).rows[0].entry;
}
async function confirm(db, entry, overrides = {}) {
  const input = { org: organization, actor, hash: entry.expected_sha256, bytes: entry.size_bytes, ...overrides };
  return (await db.query('select public.confirm_course_source_upload($1,$2,$3,$4,$5,$6) as entry',
    [entry.artifact_id, input.org, input.actor, entry.id, input.hash, input.bytes])).rows[0].entry;
}

async function installArtifactDeletion(db) {
  await db.exec(`reset role;
    grant delete on artifacts to anon, authenticated;
    create table pipeline_events(artifact_id uuid references artifacts(id));
    create table syllabus_source_documents(artifact_id uuid references artifacts(id) on delete cascade);`);
  await db.exec(await readFile('supabase/migrations/20261109010000_atomic_artifact_deletion.sql', 'utf8'));
}

async function generationFixture(db) {
  const course=await draft(db);
  const hash=async()=>(await db.query('select course_source_curriculum($1) as context',[course])).rows[0].context.hash;
  const change=async(action,payload={})=>{const revision=(await db.query('select revision from course_source_settings where artifact_id=$1',[course])).rows[0].revision;
    return db.query('select change_course_source_review($1,$2,$3,$4,$5,$6,$7::jsonb)',[course,organization,actor,revision,await hash(),action,JSON.stringify(payload)]);};
  await change('policy',{policy:'DOCUMENTS_ONLY'});
  const document=await reserve(db,course);await confirm(db,document);
  const text='El manual exige verificar la identidad antes de conceder acceso al curso.';
  const fragment=identifier(),sha=createHash('sha256').update(text).digest('hex');
  const locator={characterStart:0,characterEnd:text.length};
  await db.query('insert into course_source_fragments(id,artifact_id,document_id,ordinal,text_content,content_sha256,locator) values($1,$2,$3,0,$4,$5,$6::jsonb)',[fragment,course,document.id,text,sha,JSON.stringify(locator)]);
  await db.query("update course_source_documents set status='READY' where id=$1",[document.id]);
  return {course};
}


// Carga el cuerpo y el trigger histórico sin copiar su lógica al test.
async function funcion(db, archivo, nombre) {
  const sql = await readFile(`supabase/migrations/${archivo}`, 'utf8');
  const inicio = sql.search(new RegExp(`create (?:or replace )?function public\\.${nombre}\\(`, 'i'));
  assert.ok(inicio >= 0, nombre);
  const fin = sql.indexOf('$$;', sql.indexOf('as $$', inicio)) + 3;
  await db.exec(sql.slice(inicio, fin));
}
const correccion = 'supabase/migrations/20261230010000_artifact_deletion_source_guards.sql';
async function fixture(t, politica = 'DOCUMENTS_ONLY') {
  const db = await database(true);
  t.after(() => db.close());
  const { course } = await generationFixture(db);
  await db.exec(`reset role;
    alter table curation_rows add column source_title text, add column source_kind text;
    alter table syllabus add column input_mode text default 'IDEA';
    alter table instructional_plans add column syllabus_content_version integer default 0;
    alter table materials add column syllabus_content_version integer default 0;
    alter table publication_requests add column syllabus_content_version integer default 0;
    alter table curation add column updated_at timestamptz default now();`);
  // Sembrar filas históricas; reinstalar los triggers reales antes de probar.
  await db.exec('drop trigger course_source_material_generation on materials; drop trigger course_source_curation_approval on curation');
  await db.query("update course_source_settings set policy='WEB_ONLY' where artifact_id=$1", [course]);
  await db.query(`insert into syllabus(artifact_id,modules,content_version) values($1,'[{"lessons":[{"id":"lesson-1"}]}]',1)`, [course]);
  await db.query("insert into instructional_plans(artifact_id) values($1)", [course]);
  await db.query("insert into curation(artifact_id,state) values($1,'PHASE2_APPROVED')", [course]);
  await db.query("insert into materials(artifact_id,state) values($1,'PHASE3_APPROVED')", [course]);
  await db.query("insert into material_lessons(materials_id,lesson_id,state) select id,'lesson-1','GENERATED' from materials where artifact_id=$1", [course]);
  await db.query("insert into material_components(material_lesson_id,content) select l.id,'{}' from material_lessons l join materials m on m.id=l.materials_id where m.artifact_id=$1", [course]);
  await db.query("insert into publication_requests(artifact_id) values($1)", [course]);
  if (politica === null) {
    // El caso sin fuentes no conserva registros de configuración/documentos.
    await db.query('delete from course_source_fragments where artifact_id=$1', [course]);
    await db.query('delete from course_source_documents where artifact_id=$1', [course]);
    await db.query('delete from course_source_drafts where artifact_id=$1', [course]);
    await db.query('delete from course_source_policy_changes where artifact_id=$1', [course]);
    await db.query('delete from course_source_settings where artifact_id=$1', [course]);
  } else await db.query('update course_source_settings set policy=$2 where artifact_id=$1', [course, politica]);
  await db.query("update curation set state='PHASE2_APPROVED',upstream_dirty=false where artifact_id=$1",[course]);
  await db.query("update materials set state='PHASE3_APPROVED',upstream_dirty=false where artifact_id=$1",[course]);
  const triggersFuentes = await readFile('supabase/migrations/20261106030000_course_source_policy_review.sql','utf8');
  for (const trigger of triggersFuentes.match(/create trigger course_source_(?:material_generation|curation_approval)[^;]+;/g)) await db.exec(trigger);
  await db.exec(await readFile('supabase/migrations/20261120010000_all_validated_material_sources.sql', 'utf8'));
  const historico = '20261009010000_provided_syllabus_imports.sql';
  await funcion(db, historico, 'invalidate_syllabus_dependents');
  await funcion(db, historico, 'guard_provided_syllabus_dependency');
  const sql = await readFile(`supabase/migrations/${historico}`, 'utf8');
  for (const trigger of sql.match(/create trigger (?:syllabus_dependents_invalidation|\w+_provided_syllabus_version)[^;]+;/g)) await db.exec(trigger);
  await installArtifactDeletion(db);
  await db.exec(`alter table syllabus_source_documents add column id uuid primary key, add column filename text;
    create table syllabus_imports(id uuid primary key, artifact_id uuid references artifacts(id));`);
  await db.exec(await readFile('supabase/migrations/20261110010000_confirm_artifact_document_deletion.sql', 'utf8'));
  await funcion(db, '20261121010000_coordinated_material_retries.sql', 'claim_material_generation');
  await funcion(db, '20261210010000_reopen_material_lesson_corrections.sql', 'reserve_material_lesson_retry');
  if (process.env.ARTIFACT_GUARDS_HISTORICO !== '1') await db.exec(await readFile(correccion, 'utf8'));
  await db.exec('set role service_role');
  return { db, course };
}
async function eliminar(db, course) {
  return db.query(`select confirm_artifact_deletion($1,$2,preview_artifact_deletion($1,$2)->>'confirmation') as resultado`, [course, organization]);
}
for (const politica of ['DOCUMENTS_ONLY', 'DOCUMENTS_AND_WEB', 'WEB_ONLY', null]) {
  test(`borrado confirmado: ${politica ?? 'sin fuentes'} elimina dependencias`, async t => {
    const { db, course } = await fixture(t, politica);
    assert.equal((await eliminar(db, course)).rows[0].resultado, 'DELETED');
    for (const tabla of ['artifacts','syllabus','instructional_plans','curation','materials','publication_requests','course_source_settings','course_source_documents','course_source_fragments']) {
      const columna = tabla === 'artifacts' ? 'id' : 'artifact_id';
      assert.equal((await db.query(`select count(*)::int as total from ${tabla} where ${columna}=$1`, [course])).rows[0].total, 0, tabla);
    }
    assert.equal((await db.query('select count(*)::int as total from material_lessons')).rows[0].total, 0);
    assert.equal((await db.query('select count(*)::int as total from material_components')).rows[0].total, 0);
  });
}
test('materiales en generación y aprobados no bloquean el borrado aunque curación no esté aprobada', async t => {
  for (const estado of ['PHASE3_GENERATING','PHASE3_APPROVED']) {
    const {db,course}=await fixture(t);
    await db.query("update curation set state='PHASE2_DRAFT' where artifact_id=$1",[course]);
    if (estado==='PHASE3_GENERATING') await db.query('update materials set state=$2 where artifact_id=$1',[course,estado]);
    assert.equal((await eliminar(db,course)).rows[0].resultado,'DELETED');
  }
});
test('invalidación repetida de filas ya marcadas también permite eliminar', async t => {
  const {db,course}=await fixture(t);
  for (const tabla of ['curation','materials']) await db.query(`update ${tabla} set upstream_dirty=true,upstream_dirty_source='Temario' where artifact_id=$1`,[course]);
  assert.equal((await eliminar(db,course)).rows[0].resultado,'DELETED');
});
test('las marcas exclusivas pasan con contexto inválido; las transiciones, INSERT y reinicios siguen protegidos', async t => {
  const { db, course } = await fixture(t);
  // Invalida el alcance sin ejecutar el trigger del temario: no sustituye guards.
  await db.exec('reset role');
  await db.query('delete from course_source_fragments where artifact_id=$1',[course]);
  await db.exec('set role service_role');
  for (const tabla of ['curation', 'materials']) {
    await db.query(`update ${tabla} set upstream_dirty=true,upstream_dirty_source='Temario' where artifact_id=$1`, [course]);
    await db.query(`update ${tabla} set upstream_dirty=false,upstream_dirty_source=null,updated_at=now() where artifact_id=$1`, [course]);
  }
  for (const [tabla,estado,borrador] of [['curation','PHASE2_APPROVED','PHASE2_DRAFT'], ['materials','PHASE3_GENERATING','PHASE3_DRAFT'], ['materials','PHASE3_APPROVED','PHASE3_DRAFT']]) {
    await db.query(`update ${tabla} set state=$2 where artifact_id=$1`, [course,borrador]);
    await assert.rejects(db.query(`update ${tabla} set state=$2,upstream_dirty=true where artifact_id=$1`, [course,estado]), e => e.code === 'P0001' && e.message === 'SOURCE_SET_INCOMPLETE');
    await db.exec('reset role; begin');
    await db.query(`delete from ${tabla === 'curation' ? 'curation_rows' : 'material_components'} where ${tabla === 'curation' ? 'curation_id in (select id from curation where artifact_id=$1)' : 'material_lesson_id in (select l.id from material_lessons l join materials m on m.id=l.materials_id where m.artifact_id=$1)'}`, [course]);
    if (tabla === 'materials') await db.query('delete from material_lessons where materials_id in (select id from materials where artifact_id=$1)', [course]);
    await db.query(`delete from ${tabla} where artifact_id=$1`, [course]);
    await assert.rejects(db.query(`insert into ${tabla}(artifact_id,state) values($1,$2)`,[course,estado]), e => e.code === 'P0001' && e.message === 'SOURCE_SET_INCOMPLETE');
    await db.exec('rollback; set role service_role');
  }
});
test('reinicio de materiales en el mismo estado y reserva real siguen validando', async t => {
  const {db,course}=await fixture(t);
  await db.query("update materials set state='PHASE3_GENERATING',qa_decision=null where artifact_id=$1",[course]);
  await db.query("update materials set upstream_dirty=true,upstream_dirty_source='Temario' where artifact_id=$1",[course]);
  await db.exec('reset role');
  await db.query('delete from course_source_fragments where artifact_id=$1',[course]);
  await db.exec('set role service_role');
  await assert.rejects(db.query("update materials set state='PHASE3_GENERATING',qa_decision=null,updated_at=updated_at where artifact_id=$1",[course]), /SOURCE_SET_INCOMPLETE/);
  await assert.rejects(db.query('update materials set version=version+1 where artifact_id=$1',[course]), /SOURCE_SET_INCOMPLETE/);
  await assert.rejects(db.query(`select reserve_material_lesson_retry(m.id,m.version,l.id,l.iteration_count) from materials m join material_lessons l on l.materials_id=m.id where m.artifact_id=$1`,[course]), /SOURCE_SET_INCOMPLETE/);
  assert.equal((await db.query('select state from material_lessons')).rows[0].state,'GENERATED');
  await db.query("update material_lessons set state='PENDING' where materials_id in (select id from materials where artifact_id=$1)",[course]);
  await assert.rejects(db.query('select claim_material_generation(id,version) from materials where artifact_id=$1',[course]), /SOURCE_SET_INCOMPLETE/);
  assert.equal((await db.query('select state from material_lessons')).rows[0].state,'PENDING');
});
test('aprobar materiales conserva la comprobación de recibos aunque el contexto exista', async t => {
  const {db,course}=await fixture(t);
  await db.query("update materials set state='PHASE3_DRAFT' where artifact_id=$1",[course]);
  await assert.rejects(db.query("update materials set state='PHASE3_APPROVED' where artifact_id=$1",[course]), /SOURCE_UPSTREAM_REVIEW_REQUIRED/);
});
test('una FK protegida revierte el borrado completo y conserva ACL invoker', async t => {
  const { db, course } = await fixture(t);
  await db.exec('reset role; create table referencia_protegida(artifact_id uuid references artifacts(id));');
  await db.query('insert into referencia_protegida values($1)',[course]);
  await db.exec('set role service_role');
  await assert.rejects(eliminar(db,course), e => e.code === '23503');
  assert.equal((await db.query('select count(*)::int as total from syllabus')).rows[0].total,1);
  assert.equal((await db.query('select upstream_dirty from curation')).rows[0].upstream_dirty,false);
  assert.equal((await db.query('select count(*)::int as total from artifact_source_storage_cleanup')).rows[0].total,0);
  for (const nombre of ['guard_course_source_curation_approval','guard_course_source_material_generation']) {
    const row=(await db.query('select prosecdef,proconfig from pg_proc where oid=$1::regprocedure',[`public.${nombre}()`])).rows[0];
    assert.equal(row.prosecdef,false);assert.ok(row.proconfig.includes('search_path=""'));
    for (const rol of ['anon','authenticated']) assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') as permitido",[rol,`public.${nombre}()`])).rows[0].permitido,false);
  }
});

