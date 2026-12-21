import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

const directorio = resolve(process.cwd(), "supabase", "migrations");
const lineaBase = JSON.parse(await readFile(new URL("./quality/migration-history-baseline.json", import.meta.url), "utf8"));
const mostrarInventario = process.argv.length === 3 && process.argv[2] === "--inventario";
if (process.argv.length !== 2 && !mostrarInventario) {
  console.error("Uso: node scripts/check-migration-versions.mjs [--inventario]");
  process.exit(1);
}

const archivos = (await readdir(directorio)).filter(archivo => archivo.toLowerCase().endsWith(".sql")).sort();
const grupos = new Map();
const volcados = [];
const errores = [];

for (const archivo of archivos) {
  const version = /^(\d{8}|\d{14})_/.exec(archivo)?.[1];
  if (!version) {
    if (lineaBase.volcados.includes(archivo)) volcados.push(archivo);
    else errores.push(`SQL sin versión: ${archivo}`);
    continue;
  }
  if (!grupos.has(version)) grupos.set(version, []);
  grupos.get(version).push(archivo);
}

async function huella(archivo) {
  const sql = await readFile(resolve(directorio, archivo), "utf8");
  return createHash("sha256").update(sql.replaceAll("\r\n", "\n")).digest("hex");
}

for (const [version, nombres] of grupos) {
  if (nombres.length > 1 && !Object.hasOwn(lineaBase.colisiones, version)) {
    errores.push(`Versión duplicada ${version}: ${nombres.join(", ")}`);
  }
}
for (const [version, grupo] of Object.entries(lineaBase.colisiones)) {
  const registrados = Object.keys(grupo).sort();
  const actuales = grupos.get(version) ?? [];
  if (registrados.length !== actuales.length || registrados.some((nombre, indice) => nombre !== actuales[indice])) {
    errores.push(`Grupo histórico ${version} cambiado: se esperaban ${registrados.join(", ")}; encontrados ${actuales.join(", ") || "ninguno"}.`);
    continue;
  }
  for (const archivo of registrados) {
    if (await huella(archivo) !== grupo[archivo]) errores.push(`Contenido histórico cambiado: ${archivo}`);
  }
}
for (const archivo of lineaBase.volcados) {
  if (!volcados.includes(archivo)) errores.push(`Volcado histórico ausente: ${archivo}`);
}

if (errores.length) {
  console.error("Control de migraciones rechazado:\n" + errores.map(error => `- ${error}`).join("\n"));
  process.exitCode = 1;
} else if (mostrarInventario) {
  const migraciones = [];
  for (const [version, nombres] of grupos) {
    for (const archivo of nombres) {
      migraciones.push({ version, archivo, sha256: await huella(archivo), versionAmbigua: nombres.length > 1 });
    }
  }
  console.log(JSON.stringify({ migraciones, volcadosExcluidos: volcados }, null, 2));
} else {
  console.log(`Control de migraciones aprobado (${archivos.length} archivos SQL; colisiones históricas intactas).`);
}
