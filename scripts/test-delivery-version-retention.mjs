import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// PostgreSQL local en memoria, sin .env, conexión remota ni variantes en migrations/.
const candidatos = [".tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js", "apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"];
const rutaRuntime = resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || candidatos.find(ruta => existsSync(resolve(ruta))) || candidatos[0]);
const { PGlite } = await import(pathToFileURL(rutaRuntime).href);
const base = await readFile("supabase/migrations/20261026160000_synchronous_course_delivery.sql", "utf8");
const retencion = (await readFile("supabase/migrations/20261228120000_retain_delivery_versions.sql", "utf8")).replace(/\r\n/g, "\n");
const cursos = ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002"];
const organizaciones = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"];
const token = "40000000-0000-4000-8000-000000000001";
const documento = { config: { mode: "HYBRID" }, agenda: [], plans: {}, materials: {}, planApproval: null, materialsApproval: null };
const aprobado = { ...documento, planApproval: { syllabus: "temario" }, materialsApproval: { syllabus: "temario" } };

async function fixture(t, { aplicar = true, migracion = retencion, funcionPublica = false } = {}) {
  const db = new PGlite();
  t.after(() => db.close());
  // Esquema mínimo para las RPC reales de guardado, reserva, claim y commit.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.organizations(id uuid PRIMARY KEY);
    CREATE TABLE public.artifacts(id uuid PRIMARY KEY, organization_id uuid REFERENCES public.organizations(id));
    CREATE TABLE public.model_settings(setting_type text);
    CREATE TABLE public.system_prompts(code text);
    GRANT SELECT,UPDATE ON public.artifacts TO service_role;
  `);
  for (let indice = 0; indice < cursos.length; indice++) {
    await db.query("INSERT INTO public.organizations VALUES ($1)", [organizaciones[indice]]);
    await db.query("INSERT INTO public.artifacts VALUES ($1,$2)", [cursos[indice], organizaciones[indice]]);
  }
  await db.exec(base);
  if (funcionPublica) {
    // Simula ACL permisivas previas únicamente en la fixture. CREATE OR REPLACE
    // conserva ACL, y la migración base ya revocaba EXECUTE: así se prueba el REVOKE nuevo.
    await db.exec("GRANT EXECUTE ON FUNCTION public.preserve_course_delivery_version() TO public, anon, authenticated");
  }
  if (aplicar) await db.exec(migracion);
  return db;
}

async function comoBackend(db, sql, argumentos = []) {
  await db.exec("SET ROLE service_role");
  try { return await db.query(sql, argumentos); } finally { await db.exec("RESET ROLE"); }
}

const guardar = (db, revision, contenido = documento, indice = 0) => comoBackend(db,
  "SELECT public.save_course_delivery($1,$2,$3,$4::jsonb) AS revision",
  [cursos[indice], organizaciones[indice], revision, JSON.stringify(contenido)]);
const historial = async (db, indice = 0) => (await comoBackend(db,
  "SELECT revision,document,approved FROM public.course_delivery_versions WHERE artifact_id=$1 ORDER BY revision", [cursos[indice]])).rows;

async function poblar(db, cantidad = 30, indice = 0, revisionAprobada = -1) {
  for (let revision = 0; revision < cantidad; revision++) {
    const resultado = await guardar(db, revision, revision + 1 === revisionAprobada ? aprobado : documento, indice);
    assert.equal(resultado.rows[0].revision, revision + 1);
  }
}

async function comprobarAprobada(db) {
  await poblar(db, 30, 0, 3);
  const filas = await historial(db);
  assert.deepEqual(filas.map(fila => fila.revision), [3, ...Array.from({ length: 20 }, (_, indice) => indice + 10)]);
  assert.deepEqual(filas[0].document, aprobado);
  assert.equal(filas[0].approved, true);
}

async function comprobarAislamiento(db) {
  await poblar(db, 12, 1);
  const antes = await historial(db, 1);
  await poblar(db, 30);
  assert.deepEqual(await historial(db, 1), antes, "La poda debe limitarse al curso actualizado.");
}

async function comprobarPermisos(db) {
  const funcion = (await db.query(`SELECT p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) AS propietario
    FROM pg_proc p WHERE p.oid='public.preserve_course_delivery_version()'::regprocedure`)).rows[0];
  assert.equal(funcion.prosecdef, true);
  assert.equal(funcion.propietario, "postgres");
  assert.ok(funcion.proconfig.includes('search_path=""'));
  for (const rol of ["service_role", "anon", "authenticated"]) {
    assert.equal((await db.query("SELECT has_table_privilege($1,'public.course_delivery_versions','DELETE') AS permitido", [rol])).rows[0].permitido, false, rol);
  }
  for (const rol of ["anon", "authenticated"]) {
    assert.equal((await db.query("SELECT has_function_privilege($1,'public.preserve_course_delivery_version()','EXECUTE') AS permitido", [rol])).rows[0].permitido, false, rol);
  }
}

test("1: treinta guardados conservan exactamente las veinte revisiones históricas más recientes", async t => {
  const db = await fixture(t);
  const triggerAntes = (await db.query("SELECT oid,tgfoid FROM pg_trigger WHERE tgname='preserve_course_delivery_version'")).rows;
  await poblar(db);
  assert.deepEqual((await historial(db)).map(fila => fila.revision), Array.from({ length: 20 }, (_, indice) => indice + 10));
  await db.exec(retencion);
  assert.deepEqual((await db.query("SELECT oid,tgfoid FROM pg_trigger WHERE tgname='preserve_course_delivery_version'")).rows, triggerAntes,
    "CREATE OR REPLACE conserva la función y el trigger existente.");
});

test("2: la versión aprobada antigua conserva documento y marca fuera de las veinte recientes", async t => {
  await comprobarAprobada(await fixture(t));
});

test("3: trigger y relleno calculan approved con objetos, null, una aprobación y claves ausentes", async t => {
  const casos = [
    { documento: {}, esperado: false },
    { documento: { planApproval: {} }, esperado: false },
    { documento: { materialsApproval: {} }, esperado: false },
    { documento: { planApproval: null, materialsApproval: null }, esperado: false },
    { documento: { planApproval: {}, materialsApproval: null }, esperado: false },
    { documento: { planApproval: null, materialsApproval: {} }, esperado: false },
    { documento: { planApproval: [], materialsApproval: {} }, esperado: false },
    { documento: { planApproval: "aprobado", materialsApproval: {} }, esperado: false },
    { documento: { planApproval: {}, materialsApproval: {} }, esperado: true },
    { documento: { config: { mode: "SYNCHRONOUS" }, planApproval: {}, materialsApproval: {} }, esperado: true },
  ];
  for (const aplicar of [true, false]) {
    await t.test(aplicar ? "trigger nuevo" : "relleno del historial anterior, incluida la reproducción con {}", async subt => {
      const db = await fixture(subt, { aplicar });
      for (let indice = 0; indice < casos.length; indice++) await guardar(db, indice, casos[indice].documento);
      // El último documento pasa también al historial mediante la RPC real.
      await guardar(db, casos.length);
      if (!aplicar) {
        assert.deepEqual((await db.query("SELECT document FROM public.course_delivery_versions WHERE revision=1")).rows[0].document, {});
        await db.exec(retencion);
      }
      const filas = await historial(db);
      assert.equal(filas.length, casos.length);
      assert.deepEqual(filas.map(fila => fila.approved), casos.map(caso => caso.esperado));
      assert.deepEqual(filas.map(fila => fila.document), casos.map(caso => caso.documento));
      const columna = (await db.query(`SELECT is_nullable,column_default FROM information_schema.columns
        WHERE table_schema='public' AND table_name='course_delivery_versions' AND column_name='approved'`)).rows[0];
      assert.equal(columna.is_nullable, "NO");
      assert.equal(columna.column_default, "false");
    });
  }
});

test("4: la poda inicial usa el máximo de cada curso, conserva aprobadas y es repetible", async t => {
  const db = await fixture(t, { aplicar: false });
  await poblar(db, 35, 0, 3);
  await poblar(db, 25, 1, 2);
  await db.exec(retencion);
  const primero = await historial(db);
  const segundo = await historial(db, 1);
  assert.deepEqual(primero.map(fila => fila.revision), [3, ...Array.from({ length: 20 }, (_, indice) => indice + 15)]);
  assert.deepEqual(segundo.map(fila => fila.revision), [2, ...Array.from({ length: 20 }, (_, indice) => indice + 5)]);
  await db.exec(retencion);
  assert.deepEqual(await historial(db), primero);
  assert.deepEqual(await historial(db, 1), segundo);
});

test("5: podar un curso no cambia el historial de otro curso ni otra organización", async t => {
  await comprobarAislamiento(await fixture(t));
});

test("6: función definer acotada y revocada sin conceder DELETE a los roles de aplicación", async t => {
  const db = await fixture(t, { funcionPublica: true });
  await comprobarPermisos(db);
  await assert.rejects(comoBackend(db, "DELETE FROM public.course_delivery_versions WHERE false"), error => error.code === "42501");
  const rol = (await comoBackend(db, "SELECT current_user AS rol,rolsuper FROM pg_roles WHERE rolname=current_user")).rows[0];
  assert.equal(rol.rol, "service_role");
  assert.equal(rol.rolsuper, false);
});

test("7: guardar y confirmar una unidad funcionan como service_role y mantienen ON CONFLICT DO NOTHING", async t => {
  const db = await fixture(t);
  await guardar(db, 0);
  // Fila previa distinta: el trigger no debe sobrescribirla si encuentra conflicto.
  await comoBackend(db, `INSERT INTO public.course_delivery_versions(artifact_id,organization_id,revision,document,approved)
    VALUES($1,$2,1,$3::jsonb,true)`, [cursos[0], organizaciones[0], JSON.stringify(aprobado)]);
  await guardar(db, 1);
  const unidades = JSON.stringify([{ id: "sesion", ready: false }]);
  const run = (await comoBackend(db, "SELECT public.reserve_course_delivery_run($1,$2,2,'PLAN',$3::jsonb,$4::jsonb) AS id",
    [cursos[0], organizaciones[0], JSON.stringify({ document: documento }), unidades])).rows[0].id;
  assert.equal((await comoBackend(db, "SELECT public.claim_course_delivery_run($1,$2) AS reclamado", [run, token])).rows[0].reclamado, true);
  const confirmado = await comoBackend(db, "SELECT public.commit_course_delivery_unit($1,$2,$3::jsonb,$4::jsonb) AS revision",
    [run, token, JSON.stringify(aprobado), JSON.stringify([{ id: "sesion", ready: true }])]);
  assert.equal(confirmado.rows[0].revision, 3);
  assert.deepEqual(await historial(db), [
    { revision: 1, document: aprobado, approved: true }, { revision: 2, document: documento, approved: false },
  ]);
  const actual = (await comoBackend(db, "SELECT revision,document FROM public.course_delivery_workspaces WHERE artifact_id=$1", [cursos[0]])).rows[0];
  assert.deepEqual(actual, { revision: 3, document: aprobado });
});

function sustituir(sql, original, variante) {
  assert.equal(sql.split(original).length, 2, "La mutación debe sustituir exactamente una aparición.");
  return sql.replace(original, variante);
}

test("8: las cuatro mutaciones en memoria son detectadas por su comprobación correspondiente", async t => {
  const sinAprobadas = sustituir(sustituir(retencion, "      and not approved;", ";"), "    and not version.approved;", ";");
  const sinCurso = sustituir(sustituir(retencion,
    "where artifact_id = old.artifact_id\n      and revision", "where revision"),
  "where version.artifact_id = curso.artifact_id\n    and version.revision", "where version.revision");
  const invoker = sustituir(retencion, "language plpgsql security definer", "language plpgsql security invoker");
  const sinRevocacion = sustituir(retencion,
    "revoke all on function public.preserve_course_delivery_version() from public, anon, authenticated;", "");
  const variantes = [
    { nombre: "sin NOT approved", sql: sinAprobadas, comprobar: comprobarAprobada },
    { nombre: "sin filtro por curso", sql: sinCurso, comprobar: comprobarAislamiento },
    { nombre: "SECURITY INVOKER", sql: invoker, comprobar: async db => {
      await guardar(db, 0);
      await assert.doesNotReject(guardar(db, 1), "service_role debe guardar sin recibir DELETE.");
    } },
    { nombre: "sin REVOKE", sql: sinRevocacion, comprobar: comprobarPermisos },
  ];
  for (const variante of variantes) await t.test(variante.nombre, async subt => {
    const db = await fixture(subt, { migracion: variante.sql, funcionPublica: true });
    await assert.rejects(() => variante.comprobar(db), error => {
      assert.equal(error.code, "ERR_ASSERTION", "Debe fallar una aserción de comportamiento, no la aplicación de la variante.");
      if (variante.nombre === "SECURITY INVOKER") assert.equal(error.actual?.code, "42501");
      return true;
    });
    subt.diagnostic(`Mutación detectada: ${variante.nombre}; fallo de aserción esperado.`);
  });
});

test("la consulta operativa mide por curso y total en transacciones de solo lectura antes y después", async t => {
  const documentacion = (await readFile("docs/operations/synchronous-hybrid-courses.md", "utf8")).replace(/\r\n/g, "\n");
  const consulta = documentacion.match(/<!-- medicion-retencion-versiones -->\s*```sql\n([\s\S]*?)\n```/)?.[1];
  assert.ok(consulta, "La prueba debe ejecutar la consulta publicada en la documentación.");
  const db = await fixture(t, { aplicar: false });
  await poblar(db, 35, 0, 3);
  await poblar(db, 25, 1, 2);
  async function medir() {
    await db.exec("BEGIN READ ONLY");
    try { return (await comoBackend(db, consulta)).rows; } finally { await db.exec("ROLLBACK"); }
  }
  const antes = await medir();
  await db.exec(retencion);
  const despues = await medir();
  for (const [filas, cantidades] of [[antes, [34, 24, 58]], [despues, [21, 21, 42]]]) {
    assert.deepEqual(filas.map(fila => fila.curso), [...cursos, "TOTAL"]);
    assert.deepEqual(filas.map(fila => Number(fila.versiones)), cantidades);
    assert.deepEqual(filas.map(fila => Number(fila.aprobadas)), [1, 1, 2]);
    assert.equal(Number(filas[2].bytes_documentos), Number(filas[0].bytes_documentos) + Number(filas[1].bytes_documentos));
    assert.ok(Number(filas[2].bytes_documentos) > 0);
  }
  assert.ok(Number(despues[2].bytes_documentos) < Number(antes[2].bytes_documentos));
  t.diagnostic(JSON.stringify({ evidencia: "PGlite sintético, no medición remota", antes, despues }));
});
