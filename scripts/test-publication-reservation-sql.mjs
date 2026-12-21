import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const candidatos = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const ruta = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || candidatos.find(candidato => existsSync(resolve(candidato))) || candidatos[0]);
const { PGlite } = await import(pathToFileURL(ruta).href);
const leerMigracion = nombre => readFile(`supabase/migrations/${nombre}`, "utf8");
const anteriores = await Promise.all([
  "20260128120000_create_publication_requests.sql",
  "20260305220000_add_selected_lessons_to_publication_requests.sql",
  "20260305230000_add_upstream_dirty_tracking.sql",
  "20260910130000_durable_publication_outbox.sql",
  "20260910140000_add_operational_correlation_ids.sql",
  "20261128123000_hybrid_publication_outbox_revision.sql",
].map(leerMigracion));
const rls = await leerMigracion("20260325000001_add_org_rls_child_tables.sql");
const helper = rls.match(/CREATE OR REPLACE FUNCTION public\.get_active_org_id\(\)[\s\S]*?\$\$;/)?.[0];
const inicioPoliticas = rls.indexOf("ALTER TABLE public.publication_requests ENABLE ROW LEVEL SECURITY;");
const politicas = rls.slice(inicioPoliticas, rls.indexOf("-- ============================================================================", inicioPoliticas));
const temario = await leerMigracion("20261009010000_provided_syllabus_imports.sql");
const columnaTemario = temario.match(/alter table public\.publication_requests add column if not exists syllabus_content_version integer;/i)?.[0];
const guardiaTemario = temario.match(/create function public\.guard_provided_syllabus_dependency\(\)[\s\S]*?end \$\$;/i)?.[0];
const triggerTemario = temario.match(/create trigger publication_provided_syllabus_version[^;]+;/i)?.[0];
assert.ok(helper && inicioPoliticas >= 0 && politicas && columnaTemario && guardiaTemario && triggerTemario);
const proteccion = await leerMigracion("20261221020000_guard_publication_draft_reservation.sql");

const curso = "10000000-0000-4000-8000-000000000001";
const otroCurso = "10000000-0000-4000-8000-000000000002";
const organizacion = "20000000-0000-4000-8000-000000000001";
const otraOrganizacion = "20000000-0000-4000-8000-000000000002";
const correlacion = "30000000-0000-4000-8000-000000000001";
const borrador = { category: "categoria", level: "beginner", instructor_email: "actor@example.invalid", slug: "curso-original",
  price: 0, thumbnail_url: "", lesson_videos: {}, selected_lessons: null, status: "READY" };

async function fixture(t, aplicar = true) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table artifacts(id uuid primary key,organization_id uuid not null);
    create table instructional_plans(artifact_id uuid primary key);
    create table curation(artifact_id uuid primary key);
    create table materials(artifact_id uuid primary key,syllabus_content_version integer);
    create table syllabus(artifact_id uuid primary key,input_mode text,content_version integer,state text);
    create table scorm_imports(id uuid primary key);
    insert into artifacts values ('${curso}','${organizacion}'), ('${otroCurso}','${otraOrganizacion}');
    grant select,update on artifacts to service_role;
    grant select on artifacts to anon, authenticated;
    grant select on syllabus,materials to service_role;
  `);
  for (const sql of anteriores) await db.exec(sql);
  await db.exec(helper);
  await db.exec(politicas);
  await db.exec(columnaTemario);
  await db.exec(guardiaTemario);
  await db.exec(triggerTemario);
  await db.exec("grant select,insert,update,delete on publication_requests to service_role, anon, authenticated;");
  if (aplicar) { await db.exec(proteccion); await db.exec(proteccion); }
  return db;
}

async function comoRol(db, rol, sql, parametros = []) {
  assert.ok(["service_role", "anon", "authenticated"].includes(rol));
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ active_organization_id: organizacion })]);
  await db.exec(`set role ${rol}`);
  try { return await db.query(sql, parametros); }
  finally { await db.exec("reset role"); }
}

const backend = (db, sql, parametros = []) => comoRol(db, "service_role", sql, parametros);
const guardar = async (db, datos = borrador, artifactId = curso, org = organizacion) =>
  (await backend(db, "select save_publication_draft($1,$2,$3::jsonb) as resultado", [artifactId, org, JSON.stringify(datos)])).rows[0].resultado;
const leer = async (db, artifactId = curso) => (await db.query(`select id,slug,status,publish_step,lesson_videos,outbox_payload,outbox_payload_hash,
  idempotency_key,publish_attempt,soflia_response,response_at,publish_lease_expires_at,
  draft_revision::integer as draft_revision,hybrid_publication_revision::integer as hybrid_publication_revision,
  updated_at::text as observado,syllabus_content_version,upstream_dirty from publication_requests where artifact_id=$1`, [artifactId])).rows[0];
const reservar = async (db, snapshot, { artifactId = curso, org = organizacion, hybrid = false, payload, clave } = {}) => {
  const paquete = payload ?? (hybrid
    ? { kind: "HYBRID_V2", publication: { source: { revision: snapshot.hybrid_publication_revision + 1 } } }
    : { source: { artifact_id: artifactId }, course: { slug: snapshot.slug } });
  return (await backend(db, "select reserve_publication_outbox($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) as resultado",
    [artifactId, org, snapshot.id, snapshot.draft_revision, hybrid ? snapshot.hybrid_publication_revision : null,
      snapshot.observado, JSON.stringify(paquete), `hash-${snapshot.draft_revision}`, clave ?? (hybrid ? `hybrid:publicacion-${snapshot.hybrid_publication_revision + 1}` : snapshot.slug), correlacion])).rows[0].resultado;
};
const reclamar = (db, id) => backend(db, "select id from claim_publication_outbox($1,300)", [id]);

async function insertarAnterior(db) {
  return (await backend(db, "insert into publication_requests(artifact_id,category,level,instructor_email,slug,status) values($1,'categoria','beginner','actor@example.invalid','curso-original','READY') returning id", [curso])).rows[0].id;
}
async function colaAnterior(db, id) {
  return backend(db, "update publication_requests set publish_step='QUEUED',outbox_payload=$2::jsonb,outbox_payload_hash='hash',idempotency_key='curso-original' where id=$1 and status='READY' and (publish_step is null or publish_step='SENT') returning id", [id, JSON.stringify({ slug: "curso-original" })]);
}
async function guardarAnterior(db, slug, status) {
  return backend(db, "insert into publication_requests(artifact_id,category,level,instructor_email,slug,status) values($1,'categoria','beginner','actor@example.invalid',$2,$3) on conflict(artifact_id) do update set slug=excluded.slug,status=excluded.status", [curso, slug, status]);
}

test("reproduce ambos órdenes de carrera con las migraciones y escrituras anteriores", async t => {
  const db = await fixture(t, false);
  const id = await insertarAnterior(db);
  assert.equal((await colaAnterior(db, id)).rows.length, 1);
  await guardarAnterior(db, "curso-editado", "DRAFT");
  const bloqueada = (await db.query("select status,publish_step from publication_requests where id=$1", [id])).rows[0];
  assert.deepEqual(bloqueada, { status: "DRAFT", publish_step: "QUEUED" });
  assert.equal((await reclamar(db, id)).rows.length, 0);
  await backend(db, "update publication_requests set status='READY',publish_step=null,slug='curso-original',outbox_payload=null,outbox_payload_hash=null,idempotency_key=null where id=$1", [id]);
  await guardarAnterior(db, "curso-nuevo", "READY");
  assert.equal((await colaAnterior(db, id)).rows.length, 1);
  assert.deepEqual((await db.query("select slug,outbox_payload->>'slug' as reservado from publication_requests where id=$1", [id])).rows[0],
    { slug: "curso-nuevo", reservado: "curso-original" });
});

test("un guardado previo invalida la reserva obsoleta y la reserva previa impide editar el borrador", async t => {
  const db = await fixture(t);
  assert.equal(await guardar(db), "SAVED");
  const anterior = await leer(db);
  assert.equal(await guardar(db, { ...borrador, slug: "curso-nuevo" }), "SAVED");
  const vigente = await leer(db);
  assert.equal(vigente.draft_revision, anterior.draft_revision + 1);
  assert.equal(await reservar(db, anterior), "STALE");
  assert.equal((await leer(db)).publish_step, null);
  assert.equal(await reservar(db, vigente), "QUEUED");
  const enCola = await leer(db);
  assert.equal(enCola.outbox_payload.course.slug, "curso-nuevo");
  assert.equal(await reservar(db, vigente), "ALREADY_QUEUED");
  for (const status of ["READY", "DRAFT"]) assert.equal(await guardar(db, { ...borrador, status }), "IN_PROGRESS");
  await assert.rejects(backend(db, "update publication_requests set lesson_videos='{}'::jsonb || '{\"leccion\":{}}'::jsonb where id=$1", [vigente.id]), /PUBLICATION_IN_PROGRESS/);
  assert.deepEqual(await leer(db), enCola);
  assert.equal((await reclamar(db, vigente.id)).rows.length, 1);
  await assert.rejects(backend(db, "update publication_requests set status='DRAFT' where id=$1", [vigente.id]), /PUBLICATION_IN_PROGRESS/);
  await backend(db, "update publication_requests set status='DRAFT',publish_step=null,publish_heartbeat_at=null,publish_lease_expires_at=null where id=$1", [vigente.id]);
  assert.equal((await leer(db)).status, "DRAFT");
  assert.equal(await guardar(db, { ...borrador, slug: "curso-revisado" }), "SAVED");
  assert.equal(await reservar(db, await leer(db)), "QUEUED");
});

test("la secuencia híbrida conserva la reserva, la recepción de Academy y la republicación", async t => {
  const db = await fixture(t);
  await guardar(db);
  const inicial = await leer(db);
  await assert.rejects(reservar(db, inicial, { hybrid: true, payload: { kind: "HYBRID_V2", publication: { source: { revision: 2 } } } }), /PUBLICATION_INVALID_REVISION/);
  assert.equal(await reservar(db, inicial, { hybrid: true }), "QUEUED");
  const enCola = await leer(db);
  assert.equal(enCola.hybrid_publication_revision, 1);
  assert.equal(await reservar(db, inicial, { hybrid: true }), "ALREADY_QUEUED");
  assert.equal((await leer(db)).outbox_payload_hash, enCola.outbox_payload_hash);
  assert.equal((await reclamar(db, inicial.id)).rows.length, 1);
  await backend(db, "update publication_requests set status='SENT',publish_step='SENT',publish_heartbeat_at=null,publish_lease_expires_at=null,soflia_response='{\"status\":\"RECEIVED\"}' where id=$1", [inicial.id]);
  assert.equal(await guardar(db), "RECEIVED");
  await assert.rejects(backend(db, "update publication_requests set slug='otro' where id=$1", [inicial.id]), /PUBLICATION_RECEIVED/);
  await backend(db, "update publication_requests set status='APPROVED',soflia_response='{\"status\":\"APPROVED\"}',response_at=now() where id=$1", [inicial.id]);
  assert.equal(await guardar(db, { ...borrador, slug: "segunda-revision" }), "SAVED");
  const nueva = await leer(db);
  assert.equal(await reservar(db, nueva, { hybrid: true }), "QUEUED");
  const segunda = await leer(db);
  assert.equal(segunda.hybrid_publication_revision, 2);
  assert.equal(segunda.publish_attempt, 0);
  assert.equal(segunda.soflia_response, null);
  assert.equal(segunda.response_at, null);
});

test("las escrituras de producción y las marcas de vigencia invalidan una preparación previa", async t => {
  const db = await fixture(t);
  await guardar(db);
  const anterior = await leer(db);
  await backend(db, "update publication_requests set lesson_videos='{\"leccion\":{}}' where id=$1", [anterior.id]);
  const conVideo = await leer(db);
  assert.equal(conVideo.draft_revision, anterior.draft_revision + 1);
  await backend(db, "update publication_requests set draft_revision=999 where id=$1", [anterior.id]);
  assert.equal((await leer(db)).draft_revision, conVideo.draft_revision);
  assert.equal(await reservar(db, anterior), "STALE");
  await backend(db, "update publication_requests set upstream_dirty=true,upstream_dirty_source='Temario' where id=$1", [anterior.id]);
  assert.equal(await reservar(db, conVideo), "STALE");
  assert.equal(await reservar(db, await leer(db)), "QUEUED");
  await backend(db, "update publication_requests set upstream_dirty_source='Fuentes' where id=$1", [anterior.id]);
  assert.equal((await leer(db)).publish_step, "QUEUED");
});

test("una fila históricamente incoherente no se reencola ni se desbloquea sin reconciliar", async t => {
  const db = await fixture(t, false);
  const id = await insertarAnterior(db);
  await colaAnterior(db, id);
  await guardarAnterior(db, "curso-editado", "DRAFT");
  await db.exec(proteccion);
  const anterior = await leer(db);
  assert.equal(await guardar(db), "IN_PROGRESS");
  assert.equal(await reservar(db, anterior), "STALE");
  assert.equal((await reclamar(db, id)).rows.length, 0);
  assert.deepEqual(await leer(db), anterior);
});

test("la escritura exige el artefacto de la organización y el rol de servicio", async t => {
  const db = await fixture(t);
  assert.equal(await guardar(db, borrador, curso, otraOrganizacion), "NOT_FOUND");
  assert.equal(await guardar(db), "SAVED");
  const snapshot = await leer(db);
  assert.equal(await reservar(db, snapshot, { org: otraOrganizacion }), "NOT_FOUND");
  assert.equal(await reservar(db, snapshot, { artifactId: otroCurso, org: otraOrganizacion }), "NOT_FOUND");
  assert.deepEqual(await leer(db), snapshot);
  for (const rol of ["anon", "authenticated"]) {
    for (const funcion of ["save_publication_draft(uuid,uuid,jsonb)", "reserve_publication_outbox(uuid,uuid,uuid,bigint,bigint,timestamptz,jsonb,text,text,uuid)"]) {
      assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') as permitido", [rol, funcion])).rows[0].permitido, false);
    }
    await assert.rejects(comoRol(db, rol, "update publication_requests set slug='ajeno' where id=$1", [snapshot.id]), /permission denied/);
    assert.equal((await comoRol(db, rol, "select id from publication_requests")).rows.length, 1);
  }
  await db.exec(`grant insert,update,delete on publication_requests to anon,authenticated;
    create policy fixture_publicacion_permisiva on publication_requests for all to anon,authenticated using (true) with check (true);`);
  for (const rol of ["anon", "authenticated"]) {
    assert.equal((await comoRol(db, rol, "update publication_requests set slug='ajeno' where id=$1 returning id", [snapshot.id])).rows.length, 0);
    assert.equal((await comoRol(db, rol, "delete from publication_requests where id=$1 returning id", [snapshot.id])).rows.length, 0);
    await assert.rejects(comoRol(db, rol, "insert into publication_requests(artifact_id,category,level,instructor_email,slug) values($1,'categoria','beginner','actor@example.invalid','ajeno')", [otroCurso]), /row-level security/);
  }
  assert.deepEqual(await leer(db), snapshot);
});

test("guardar DRAFT y luego READY conserva el sello real de temario proporcionado", async t => {
  const db = await fixture(t);
  await db.query("insert into syllabus values($1,'PROVIDED_SYLLABUS',4,'STEP_APPROVED')", [curso]);
  await db.query("insert into materials(artifact_id,syllabus_content_version) values($1,4)", [curso]);
  assert.equal(await guardar(db, { ...borrador, status: "DRAFT" }), "SAVED");
  assert.equal((await leer(db)).syllabus_content_version, 4);
  assert.equal(await guardar(db), "SAVED");
  const listo = await leer(db);
  assert.equal(listo.syllabus_content_version, 4);
  assert.equal(listo.status, "READY");
  assert.equal(await reservar(db, listo), "QUEUED");
});
