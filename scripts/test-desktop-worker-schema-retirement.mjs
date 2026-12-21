import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// PostgreSQL local en memoria, sin .env ni conexión remota.
const pgliteCandidates = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const modulePath = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || pgliteCandidates.find(candidate => existsSync(resolve(candidate))) || pgliteCandidates[0]);
const { PGlite } = await import(pathToFileURL(modulePath).href);
const retirement = await readFile("supabase/migrations/20261221030000_retire_desktop_worker_schema.sql", "utf8");
const columnCleanup = await readFile("supabase/migrations/20261221040000_drop_desktop_worker_job_columns.sql", "utf8");

const org = "20000000-0000-4000-8000-000000000001";
const course = "10000000-0000-4000-8000-000000000001";
const worker = "30000000-0000-4000-8000-000000000001";
const batch = "50000000-0000-4000-8000-000000000001";
const job = "60000000-0000-4000-8000-000000000001";
const RETIRED = ["render_workers", "render_worker_link_codes", "render_worker_job_runs", "render_worker_job_metric_samples", "render_worker_job_recovery_states", "production_render_batches", "production_render_batch_items", "remotion_template_builds", "remotion_template_previews"];

// Relaciones tomadas de las migraciones 20260627020000 a 20260727230000.
async function fixture(t, jobStatus = "SUCCEEDED") {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE TABLE organizations(id uuid PRIMARY KEY);
    CREATE TABLE artifacts(id uuid PRIMARY KEY, organization_id uuid REFERENCES organizations(id));
    CREATE TABLE material_components(id uuid PRIMARY KEY);
    CREATE TABLE remotion_templates(id uuid PRIMARY KEY);
    CREATE TABLE remotion_template_versions(id uuid PRIMARY KEY, template_id uuid REFERENCES remotion_templates(id), build_status text);
    CREATE TABLE render_workers(id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id), status text);
    CREATE TABLE production_render_batches(id uuid PRIMARY KEY, organization_id uuid REFERENCES organizations(id), default_template_id uuid REFERENCES remotion_templates(id));
    CREATE TABLE production_jobs(id uuid PRIMARY KEY, organization_id uuid REFERENCES organizations(id), artifact_id uuid NOT NULL REFERENCES artifacts(id),
      status text NOT NULL, job_type text NOT NULL, lease_expires_at timestamptz, assigned_strategy text NOT NULL DEFAULT 'AUTO'
        CONSTRAINT production_jobs_assigned_strategy_check CHECK (assigned_strategy IN ('AUTO','MANUAL','LEGACY')),
      claimed_at timestamptz, worker_heartbeat_at timestamptz, output_checksum text, logs_ref text,
      worker_id uuid REFERENCES render_workers(id) ON DELETE SET NULL, preferred_worker_id uuid REFERENCES render_workers(id) ON DELETE SET NULL,
      render_batch_id uuid REFERENCES production_render_batches(id) ON DELETE SET NULL);
    CREATE INDEX idx_production_jobs_worker_id ON production_jobs(worker_id) WHERE worker_id IS NOT NULL;
    CREATE INDEX idx_production_jobs_render_batch ON production_jobs(render_batch_id) WHERE render_batch_id IS NOT NULL;
    CREATE INDEX idx_production_jobs_desktop_worker_claim ON production_jobs(organization_id, status, job_type) WHERE job_type = 'REMOTION_RENDER';
    CREATE INDEX idx_production_jobs_desktop_worker_lease ON production_jobs(organization_id, status, job_type, lease_expires_at) WHERE job_type = 'REMOTION_RENDER';
    CREATE TABLE render_worker_link_codes(id uuid PRIMARY KEY, consumed_by_worker_id uuid REFERENCES render_workers(id));
    CREATE TABLE production_render_batch_items(id uuid PRIMARY KEY, batch_id uuid NOT NULL REFERENCES production_render_batches(id),
      material_component_id uuid REFERENCES material_components(id), preferred_worker_id uuid REFERENCES render_workers(id), production_job_id uuid REFERENCES production_jobs(id));
    CREATE TABLE remotion_template_builds(id uuid PRIMARY KEY, template_version_id uuid NOT NULL REFERENCES remotion_template_versions(id), worker_id uuid REFERENCES render_workers(id));
    CREATE TABLE remotion_template_previews(id uuid PRIMARY KEY, template_build_id uuid NOT NULL REFERENCES remotion_template_builds(id), worker_id uuid REFERENCES render_workers(id));
    CREATE TABLE render_worker_job_runs(id uuid PRIMARY KEY, worker_id uuid NOT NULL REFERENCES render_workers(id), production_job_id uuid REFERENCES production_jobs(id),
      template_build_id uuid REFERENCES remotion_template_builds(id), template_preview_id uuid REFERENCES remotion_template_previews(id), render_batch_id uuid REFERENCES production_render_batches(id));
    CREATE TABLE render_worker_job_metric_samples(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES render_worker_job_runs(id), worker_id uuid NOT NULL REFERENCES render_workers(id));
    CREATE TABLE render_worker_job_recovery_states(id uuid PRIMARY KEY, worker_id uuid NOT NULL REFERENCES render_workers(id));
    CREATE FUNCTION claim_desktop_render_jobs(p_worker_id uuid, p_organization_id uuid, p_limit integer DEFAULT 1, p_lease_seconds integer DEFAULT 180)
      RETURNS SETOF production_jobs LANGUAGE plpgsql AS $$ BEGIN RETURN QUERY SELECT * FROM production_jobs WHERE worker_id = p_worker_id LIMIT p_limit; END $$;

    INSERT INTO organizations VALUES ('${org}');
    INSERT INTO artifacts VALUES ('${course}', '${org}');
    INSERT INTO remotion_templates VALUES ('70000000-0000-4000-8000-000000000001');
    INSERT INTO remotion_template_versions VALUES ('71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'BUILT');
    INSERT INTO render_workers VALUES ('${worker}', '${org}', 'OFFLINE');
    INSERT INTO production_render_batches VALUES ('${batch}', '${org}', NULL);
    INSERT INTO production_jobs(id, organization_id, artifact_id, status, job_type, lease_expires_at, assigned_strategy, worker_id, preferred_worker_id, render_batch_id, output_checksum)
      VALUES ('${job}', '${org}', '${course}', '${jobStatus}', 'REMOTION_RENDER', now(), 'MANUAL', '${worker}', '${worker}', '${batch}', 'sha-audio');
    INSERT INTO remotion_template_builds VALUES ('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', '${worker}');
    INSERT INTO remotion_template_previews VALUES ('73000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '${worker}');
    INSERT INTO render_worker_job_runs VALUES ('74000000-0000-4000-8000-000000000001', '${worker}', '${job}', NULL, NULL, '${batch}');
    INSERT INTO render_worker_job_metric_samples(run_id, worker_id) VALUES ('74000000-0000-4000-8000-000000000001', '${worker}');
    INSERT INTO render_worker_job_recovery_states VALUES ('75000000-0000-4000-8000-000000000001', '${worker}');
    INSERT INTO render_worker_link_codes VALUES ('76000000-0000-4000-8000-000000000001', '${worker}');
    INSERT INTO production_render_batch_items VALUES ('77000000-0000-4000-8000-000000000001', '${batch}', NULL, '${worker}', '${job}');
  `);
  return db;
}

const existingTables = async db => (await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows.map(row => row.tablename);
const jobColumns = async db => (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'production_jobs'")).rows.map(row => row.column_name);
const claimFunctionCount = async db => (await db.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'claim_desktop_render_jobs'")).rows[0].n;

test("retira tablas, columnas y función del worker y conserva los trabajos y las plantillas", async t => {
  const db = await fixture(t);
  await db.exec(retirement);
  await db.exec(retirement);

  const tables = await existingTables(db);
  assert.equal(RETIRED.filter(name => tables.includes(name)).length, 0, "no queda ninguna tabla del worker");
  for (const kept of ["production_jobs", "remotion_templates", "remotion_template_versions", "artifacts"]) assert.ok(tables.includes(kept), `${kept} se conserva`);

  const columns = await jobColumns(db);
  for (const dropped of ["worker_id", "preferred_worker_id", "render_batch_id"]) assert.equal(columns.includes(dropped), false, `${dropped} se retira`);
  for (const kept of ["lease_expires_at", "assigned_strategy", "output_checksum", "status"]) assert.ok(columns.includes(kept), `${kept} se conserva hasta la segunda migración`);

  const row = (await db.query("SELECT status, assigned_strategy FROM production_jobs WHERE id = $1", [job])).rows[0];
  assert.deepEqual({ ...row }, { status: "SUCCEEDED", assigned_strategy: "MANUAL" }, "el historial de trabajos queda intacto");
  assert.equal(await claimFunctionCount(db), 0);
});

test("se detiene sin borrar nada si hay trabajos en curso asignados a un worker", async t => {
  const db = await fixture(t, "RUNNING");
  await assert.rejects(db.exec(retirement), /DESKTOP_WORKER_JOBS_IN_FLIGHT/);
  await db.exec("ROLLBACK");
  const tables = await existingTables(db);
  assert.equal(RETIRED.filter(name => tables.includes(name)).length, RETIRED.length, "las tablas siguen presentes");
  assert.ok((await jobColumns(db)).includes("worker_id"));
  assert.equal(await claimFunctionCount(db), 1);
});

test("una dependencia ajena al repositorio detiene la migración en vez de borrarse en cascada", async t => {
  const db = await fixture(t);
  await db.exec("CREATE VIEW reporte_workers AS SELECT id, status FROM render_workers");
  await assert.rejects(db.exec(retirement), /depend/i);
  await db.exec("ROLLBACK");
  const tables = await existingTables(db);
  assert.ok(tables.includes("render_workers"));
  assert.ok((await jobColumns(db)).includes("worker_id"), "la transacción revierte también las columnas");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_views WHERE viewname = 'reporte_workers'")).rows[0].n, 1);
});

const jobIndexes = async db => (await db.query("SELECT indexname FROM pg_indexes WHERE tablename = 'production_jobs'")).rows.map(row => row.indexname);

test("la segunda migración quita las columnas e índices del worker y conserva output_checksum del audio", async t => {
  const db = await fixture(t);
  await db.exec(retirement);
  await db.exec(columnCleanup);
  await db.exec(columnCleanup);

  const columns = await jobColumns(db);
  for (const dropped of ["claimed_at", "worker_heartbeat_at", "logs_ref", "lease_expires_at", "assigned_strategy"]) assert.equal(columns.includes(dropped), false, `${dropped} se retira`);
  for (const kept of ["output_checksum", "status", "job_type"]) assert.ok(columns.includes(kept), `${kept} se conserva`);
  const indexes = await jobIndexes(db);
  for (const dropped of ["idx_production_jobs_desktop_worker_claim", "idx_production_jobs_desktop_worker_lease"]) assert.equal(indexes.includes(dropped), false, `${dropped} se retira`);
  const row = (await db.query("SELECT status, output_checksum FROM production_jobs WHERE id = $1", [job])).rows[0];
  assert.deepEqual({ ...row }, { status: "SUCCEEDED", output_checksum: "sha-audio" }, "el checksum del audio y el historial quedan intactos");
  await assert.rejects(db.query("INSERT INTO production_jobs(id, artifact_id, status, job_type, assigned_strategy) VALUES (gen_random_uuid(), $1, 'QUEUED', 'AUDIO', 'AUTO')", [course]), /assigned_strategy/);
});

test("una vista ajena sobre una columna retirada detiene la segunda migración sin cambios", async t => {
  const db = await fixture(t);
  await db.exec(retirement);
  await db.exec("CREATE VIEW reporte_leases AS SELECT id, lease_expires_at FROM production_jobs");
  await assert.rejects(db.exec(columnCleanup), /depend/i);
  await db.exec("ROLLBACK");
  const columns = await jobColumns(db);
  for (const kept of ["claimed_at", "lease_expires_at", "assigned_strategy"]) assert.ok(columns.includes(kept), `${kept} sigue presente tras revertir`);
  assert.ok((await jobIndexes(db)).includes("idx_production_jobs_desktop_worker_claim"), "el índice también se revierte");
});
