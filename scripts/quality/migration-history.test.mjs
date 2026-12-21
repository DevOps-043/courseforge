import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const control = fileURLToPath(new URL("../check-migration-versions.mjs", import.meta.url));
const historicos = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const base = JSON.parse(readFileSync(new URL("./migration-history-baseline.json", import.meta.url), "utf8"));

function fixture(t, excluir = []) {
  const raiz = mkdtempSync(join(tmpdir(), "courseforge-migrations-"));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const directorio = join(raiz, "supabase", "migrations");
  mkdirSync(directorio, { recursive: true });
  for (const archivo of Object.values(base.colisiones).flatMap(Object.keys)) {
    if (!excluir.includes(archivo)) copyFileSync(join(historicos, archivo), join(directorio, archivo));
  }
  for (const archivo of base.volcados) writeFileSync(join(directorio, archivo), "-- Volcado de prueba\n");
  return {
    ruta: archivo => join(directorio, archivo),
    ejecutar: (...argumentos) => spawnSync(process.execPath, [control, ...argumentos], { cwd: raiz, encoding: "utf8" }),
  };
}

test("permite una migración nueva e inventaría las colisiones sin incluir el volcado como migración", t => {
  const f = fixture(t);
  const nueva = "20990101000000_nueva.sql";
  writeFileSync(f.ruta(nueva), "select 1;\n");
  const resultado = f.ejecutar("--inventario");
  assert.equal(resultado.status, 0, resultado.stderr);
  const inventario = JSON.parse(resultado.stdout);
  assert.deepEqual(inventario.volcadosExcluidos, base.volcados);
  assert.equal(inventario.migraciones.length, Object.values(base.colisiones).flatMap(Object.keys).length + 1);
  assert.equal(inventario.migraciones.every(fila => fila.versionAmbigua === (fila.archivo !== nueva)), true);
  assert.match(inventario.migraciones.find(fila => fila.archivo === nueva).sha256, /^[a-f0-9]{64}$/);
});

test("rechaza un grupo histórico reducido a una sola migración", t => {
  const [version, grupo] = Object.entries(base.colisiones).find(([, archivos]) => Object.keys(archivos).length === 2);
  const f = fixture(t, [Object.keys(grupo)[0]]);
  const resultado = f.ejecutar();
  assert.equal(resultado.status, 1, resultado.stderr);
  assert.match(resultado.stderr, new RegExp(`Grupo histórico ${version} cambiado`));
});

test("tolera CRLF, pero rechaza cambios de contenido en migraciones ambiguas", t => {
  const f = fixture(t);
  const archivo = Object.values(base.colisiones).flatMap(Object.keys)[0];
  const ruta = f.ruta(archivo);
  writeFileSync(ruta, readFileSync(ruta, "utf8").replace(/\r?\n/g, "\r\n"));
  const equivalente = f.ejecutar();
  assert.equal(equivalente.status, 0, equivalente.stderr);
  appendFileSync(ruta, "\n-- Cambio sintético en la migración histórica.\n");
  const resultado = f.ejecutar();
  assert.equal(resultado.status, 1, resultado.stderr);
  assert.ok(resultado.stderr.includes(`Contenido histórico cambiado: ${archivo}`));
});

test("rechaza una colisión nueva y un volcado histórico que reaparece", t => {
  const f = fixture(t);
  for (const archivo of ["20990101000000_uno.sql", "20990101000000_dos.sql", "BD_target.sql"]) {
    writeFileSync(f.ruta(archivo), "select 1;\n");
  }
  const resultado = f.ejecutar();
  assert.equal(resultado.status, 1, resultado.stderr);
  assert.match(resultado.stderr, /Versión duplicada 20990101000000/);
  assert.match(resultado.stderr, /SQL sin versión: BD_target\.sql/);
});
