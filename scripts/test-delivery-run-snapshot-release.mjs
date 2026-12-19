import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// PostgreSQL local en memoria, sin .env ni conexión remota.
// Runtime PGlite: variable explícita, el de CI (.tmp/sql-verification) o el local de web.
const pgliteCandidates = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const modulePath = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || pgliteCandidates.find(candidate => existsSync(resolve(candidate))) || pgliteCandidates[0]);
const { PGlite } = await import(pathToFileURL(modulePath).href);
const base = await readFile("supabase/migrations/20261026160000_synchronous_course_delivery.sql", "utf8");
const retries = await readFile("supabase/migrations/20261121010000_coordinated_material_retries.sql", "utf8");
const release = await readFile("supabase/migrations/20261219120000_release_finished_delivery_run_snapshots.sql", "utf8");
const course = "10000000-0000-4000-8000-000000000001";
const org = "20000000-0000-4000-8000-000000000001";
const token = "40000000-0000-4000-8000-000000000001";
const document = { config: { mode: "SYNCHRONOUS" }, agenda: [], plans: {}, materials: {}, planApproval: null, materialsApproval: null };
const snapshot = { document, context: { title: "Curso privado" }, settings: { model: { model_name: "modelo" } } };

async function fixture(t, { applyRelease = true } = {}) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE organizations(id uuid PRIMARY KEY);
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE artifacts(id uuid PRIMARY KEY,organization_id uuid REFERENCES organizations(id));
    CREATE TABLE syllabus(artifact_id uuid PRIMARY KEY,modules jsonb,state text);
    CREATE TABLE instructional_plans(artifact_id uuid PRIMARY KEY,lesson_plans jsonb,state text,approvals jsonb,updated_at timestamptz);
    CREATE TABLE materials(id uuid PRIMARY KEY,artifact_id uuid UNIQUE,state text,qa_decision jsonb,updated_at timestamptz,version integer);
    CREATE TABLE material_lessons(id uuid PRIMARY KEY,materials_id uuid,state text,iteration_count integer,max_iterations integer,updated_at timestamptz);
    CREATE TABLE curation(id uuid PRIMARY KEY,artifact_id uuid UNIQUE,state text);
    CREATE TABLE curation_rows(id uuid PRIMARY KEY,curation_id uuid,apta boolean);
    CREATE TABLE model_settings(id serial PRIMARY KEY,organization_id uuid,setting_type text,scope text,is_active boolean,model_name text,fallback_model text,temperature numeric,thinking_level text,
      CONSTRAINT model_settings_setting_type_check CHECK (setting_type IN ('SYLLABUS','INSTRUCTIONAL_PLAN','MATERIALS')));
    CREATE TABLE system_prompts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,code text,scope text,version text,content text,description text,is_active boolean,created_by uuid,source text,
      UNIQUE(code,version,organization_id));
    -- Privilegios de backend acotados al fixture, como en test-course-delivery-sql.
    GRANT SELECT,UPDATE ON artifacts,syllabus,instructional_plans,materials,material_lessons,curation,curation_rows TO service_role;
    INSERT INTO organizations VALUES ('${org}');
    INSERT INTO artifacts VALUES ('${course}','${org}');
  `);
  await db.exec(base);
  await db.exec(retries);
  if (applyRelease) { await db.exec(release); await db.exec(release); }
  return db;
}
// Las mutaciones del backend se ejecutan como service_role, sin superusuario ni ownership.
async function asBackend(db, sql, args = []) {
  await db.exec("SET ROLE service_role");
  try { return await db.query(sql, args); } finally { await db.exec("RESET ROLE"); }
}
async function reserveRun(db, revision, operation = "MATERIALS") {
  return (await asBackend(db, "SELECT reserve_course_delivery_run($1,$2,$3,$4,$5::jsonb,$6::jsonb) AS id",
    [course, org, revision, operation, JSON.stringify(snapshot), JSON.stringify([{ id: "unit", ready: false }])])).rows[0].id;
}
const save = (db, revision) => asBackend(db, "SELECT save_course_delivery($1,$2,$3,$4::jsonb) AS revision", [course, org, revision, JSON.stringify(document)]);
const runSnapshot = async (db, id) => (await db.query("SELECT status,snapshot,units,expected_revision FROM course_delivery_runs WHERE id=$1", [id])).rows[0];

test("una ejecución activa conserva su snapshot y la terminada lo libera al cerrarse", async t => {
  const db = await fixture(t);
  await save(db, 0);
  const id = await reserveRun(db, 1);
  assert.equal((await asBackend(db, "SELECT claim_course_delivery_run($1,$2) AS claimed", [id, token])).rows[0].claimed, true);
  assert.deepEqual((await runSnapshot(db, id)).snapshot, snapshot, "RUNNING conserva la instantánea");
  await asBackend(db, "UPDATE course_delivery_runs SET status='PAUSED',lease_token=NULL WHERE id=$1", [id]);
  assert.deepEqual((await runSnapshot(db, id)).snapshot, snapshot, "PAUSED se puede reanudar y conserva la instantánea");
  await asBackend(db, "UPDATE course_delivery_runs SET status='FAILED' WHERE id=$1", [id]);
  assert.deepEqual((await runSnapshot(db, id)).snapshot, snapshot, "FAILED se puede reintentar y conserva la instantánea");
  await asBackend(db, "UPDATE course_delivery_runs SET status='QUEUED' WHERE id=$1", [id]);
  await asBackend(db, "SELECT claim_course_delivery_run($1,$2)", [id, token]);
  const units = [{ id: "unit", ready: true }];
  await asBackend(db, "UPDATE course_delivery_runs SET units=$2::jsonb WHERE id=$1", [id, JSON.stringify(units)]);
  assert.equal((await asBackend(db, "SELECT finish_delivery_material_run($1,$2,'COMPLETED',NULL) AS status", [id, token])).rows[0].status, "COMPLETED");
  const finished = await runSnapshot(db, id);
  assert.equal(finished.status, "COMPLETED");
  assert.deepEqual(finished.snapshot, {});
  assert.deepEqual(finished.units, units, "Se conservan unidades y estado");
});

test("con reintentos pendientes el cierre vuelve a la cola y conserva la instantánea", async t => {
  const db = await fixture(t);
  await save(db, 0);
  const id = await reserveRun(db, 1);
  await asBackend(db, "SELECT claim_course_delivery_run($1,$2)", [id, token]);
  await asBackend(db, "UPDATE course_delivery_runs SET retry_units='[\"unit\"]'::jsonb WHERE id=$1", [id]);
  assert.equal((await asBackend(db, "SELECT finish_delivery_material_run($1,$2,'COMPLETED',NULL) AS status", [id, token])).rows[0].status, "QUEUED");
  assert.deepEqual((await runSnapshot(db, id)).snapshot, snapshot);
});

test("la cancelación por edición y la cancelación explícita liberan la instantánea", async t => {
  const db = await fixture(t);
  await save(db, 0);
  const edited = await reserveRun(db, 1);
  await save(db, 1);
  assert.equal((await runSnapshot(db, edited)).status, "CANCELLED");
  assert.deepEqual((await runSnapshot(db, edited)).snapshot, {});
  const cancelled = await reserveRun(db, 2, "PLAN");
  await asBackend(db, "UPDATE course_delivery_runs SET status='CANCELLED',lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND status IN ('QUEUED','RUNNING','PAUSED','FAILED')", [cancelled]);
  assert.deepEqual((await runSnapshot(db, cancelled)).snapshot, {});
  // Un resultado tardío sigue rechazado y la revisión del documento no cambia.
  await assert.rejects(asBackend(db, "SELECT commit_course_delivery_unit($1,$2,$3,'[]')", [cancelled, token, JSON.stringify(document)]), /DELIVERY_STALE_RUN/);
  assert.equal((await db.query("SELECT revision FROM course_delivery_workspaces")).rows[0].revision, 2);
});

test("el backfill libera ejecuciones terminadas previas y no toca las activas", async t => {
  const db = await fixture(t, { applyRelease: false });
  await save(db, 0);
  const completed = await reserveRun(db, 1, "PLAN");
  await db.query("UPDATE course_delivery_runs SET status='COMPLETED' WHERE id=$1", [completed]);
  const failed = await reserveRun(db, 1);
  await db.query("UPDATE course_delivery_runs SET status='FAILED' WHERE id=$1", [failed]);
  assert.deepEqual((await runSnapshot(db, completed)).snapshot, snapshot, "Antes de la migración se conservaba");
  await db.exec(release);
  assert.deepEqual((await runSnapshot(db, completed)).snapshot, {});
  assert.deepEqual((await runSnapshot(db, failed)).snapshot, snapshot);
  await db.exec(release);
  assert.deepEqual((await runSnapshot(db, failed)).snapshot, snapshot, "La migración es repetible");
});

test("los roles de navegador no ejecutan la función del trigger", async t => {
  const db = await fixture(t);
  for (const role of ["anon", "authenticated"]) {
    const allowed = (await db.query("SELECT has_function_privilege($1,'public.release_finished_delivery_run_snapshot()','EXECUTE') AS allowed", [role])).rows[0].allowed;
    assert.equal(allowed, false, role);
  }
});
