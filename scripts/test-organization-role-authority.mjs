import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// PostgreSQL aislado; los grants de navegador se simulan de forma explícita.
const candidatos = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const ruta = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || candidatos.find(candidato => existsSync(resolve(candidato))) || candidatos[0]);
const { PGlite } = await import(pathToFileURL(ruta).href);
const autoridadAnterior = await readFile("supabase/migrations/20260621123000_create_organization_user_roles.sql", "utf8");
const autoridadProtegida = await readFile("supabase/migrations/20261221010000_protect_organization_role_writes.sql", "utf8");
const ayudante = (await readFile("supabase/migrations/20260325000001_add_org_rls_child_tables.sql", "utf8"))
  .match(/CREATE OR REPLACE FUNCTION public\.get_active_org_id\(\)[\s\S]*?\$\$;/)?.[0];
assert.ok(ayudante, "Debe probarse la función vigente de organización activa.");

const organizacion = "10000000-0000-4000-8000-000000000001";
const otraOrganizacion = "10000000-0000-4000-8000-000000000002";
const actor = "20000000-0000-4000-8000-000000000001";
const otroActor = "20000000-0000-4000-8000-000000000002";
const nuevoActor = "20000000-0000-4000-8000-000000000003";
const rolesNavegador = ["anon", "authenticated"];
const privilegiosEscritura = ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "TRIGGER"];

async function crearFixture(t, aplicarProteccion = true) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type app_role as enum ('CONSTRUCTOR', 'ARQUITECTO', 'ADMIN', 'SUPERADMIN');
    create table organizations(id uuid primary key);
    create table profiles(id uuid primary key);
    insert into organizations values ('${organizacion}'), ('${otraOrganizacion}');
    insert into profiles values ('${actor}'), ('${otroActor}'), ('${nuevoActor}');
  `);
  await db.exec(ayudante);
  await db.exec(autoridadAnterior);
  await db.exec(`
    grant select, insert, update, delete, truncate, trigger on organization_user_roles to anon, authenticated;
    insert into organization_user_roles(organization_id, user_id, platform_role)
      values ('${organizacion}', '${actor}', 'CONSTRUCTOR'), ('${otraOrganizacion}', '${otroActor}', 'ARQUITECTO');
  `);
  if (aplicarProteccion) {
    await db.exec(autoridadProtegida);
    await db.exec(autoridadProtegida);
  }
  return db;
}

async function comoRol(db, rol, sql, parametros = []) {
  assert.ok([...rolesNavegador, "service_role"].includes(rol));
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ active_organization_id: organizacion, sub: actor })]);
  await db.exec(`set role ${rol}`);
  try { return await db.query(sql, parametros); }
  finally { await db.exec("reset role"); }
}

const actualizarRol = "update organization_user_roles set platform_role='ADMIN' where organization_id=$1 and user_id=$2 returning platform_role";
const insertarRol = "insert into organization_user_roles(organization_id,user_id,platform_role) values($1,$2,'ADMIN') returning platform_role";
const borrarRol = "delete from organization_user_roles where organization_id=$1 and user_id=$2 returning id";

test("reproduce la elevación dentro del tenant con las políticas anteriores y grants de navegador", async t => {
  const db = await crearFixture(t, false);
  const resultado = await comoRol(db, "authenticated", actualizarRol, [organizacion, actor]);
  assert.equal(resultado.rows[0].platform_role, "ADMIN");
});

test("la migración retira privilegios de escritura pero conserva lectura tenant y backend", async t => {
  const db = await crearFixture(t);
  for (const rol of rolesNavegador) {
    for (const permiso of privilegiosEscritura) {
      const resultado = await db.query("select has_table_privilege($1, 'public.organization_user_roles', $2) as permitido", [rol, permiso]);
      assert.equal(resultado.rows[0].permitido, false, `${rol} conserva ${permiso}`);
    }
    const lecturas = await comoRol(db, rol, "select user_id,platform_role from organization_user_roles order by user_id");
    assert.deepEqual(lecturas.rows, [{ user_id: actor, platform_role: "CONSTRUCTOR" }]);
    await assert.rejects(comoRol(db, rol, actualizarRol, [organizacion, actor]), /permission denied/);
    await assert.rejects(comoRol(db, rol, insertarRol, [organizacion, nuevoActor]), /permission denied/);
    await assert.rejects(comoRol(db, rol, borrarRol, [organizacion, actor]), /permission denied/);
  }
  for (const permiso of ["SELECT", "INSERT", "UPDATE"]) {
    const backend = await db.query("select has_table_privilege('service_role', 'public.organization_user_roles', $1) as permitido", [permiso]);
    assert.equal(backend.rows[0].permitido, true, `El backend perdió ${permiso}`);
  }
});

test("RLS bloquea escritores de navegador incluso si reaparecen grants y una política permisiva", async t => {
  const db = await crearFixture(t);
  await db.exec(`
    grant insert, update, delete on organization_user_roles to anon, authenticated;
    create policy fixture_permisiva on organization_user_roles for all to anon, authenticated using (true) with check (true);
  `);
  for (const rol of rolesNavegador) {
    assert.equal((await comoRol(db, rol, actualizarRol, [organizacion, actor])).rows.length, 0);
    assert.equal((await comoRol(db, rol, borrarRol, [organizacion, actor])).rows.length, 0);
    await assert.rejects(comoRol(db, rol, insertarRol, [organizacion, nuevoActor]), /row-level security/);
  }
  const resultado = await db.query("select user_id,platform_role from organization_user_roles order by user_id");
  assert.deepEqual(resultado.rows, [{ user_id: actor, platform_role: "CONSTRUCTOR" }, { user_id: otroActor, platform_role: "ARQUITECTO" }]);
});

test("el escritor de servidor mantiene el upsert de rol y el aislamiento de las lecturas", async t => {
  const db = await crearFixture(t);
  const guardar = `insert into organization_user_roles(organization_id,user_id,platform_role,source)
    values($1,$2,$3,'courseforge') on conflict(organization_id,user_id)
    do update set platform_role=excluded.platform_role,updated_at=now() returning platform_role`;
  assert.equal((await comoRol(db, "service_role", guardar, [organizacion, nuevoActor, "ARQUITECTO"])).rows[0].platform_role, "ARQUITECTO");
  assert.equal((await comoRol(db, "service_role", guardar, [organizacion, actor, "ADMIN"])).rows[0].platform_role, "ADMIN");
  const lecturas = await comoRol(db, "authenticated", "select user_id,platform_role from organization_user_roles order by user_id");
  assert.deepEqual(lecturas.rows, [{ user_id: actor, platform_role: "ADMIN" }, { user_id: nuevoActor, platform_role: "ARQUITECTO" }]);
});
