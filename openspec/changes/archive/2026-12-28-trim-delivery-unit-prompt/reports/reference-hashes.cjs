// Ejecutar desde la raíz, después de compilar test:course-delivery.
// Solo lee Git y las fixtures; nunca escribe ni reemplaza las nueve referencias.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const ts = require("typescript");
const { z } = require("zod");

const raiz = path.resolve(__dirname, "../../../../..");
const referencia = "ec59c84d5632b0eb61fa884f479183455d8c4402";
const rutaServicio = "apps/web/src/domains/course-delivery/services/delivery-generation.ts";
const compilado = path.join(raiz, "apps/web/.tmp/course-delivery-tests/src/domains/course-delivery");

function cargar(fuente, archivo) {
  const codigo = ts.transpileModule(fuente, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modulo = { exports: {} };
  vm.runInNewContext("(function(require,module,exports){" + codigo + "\n})", {
    console, Buffer, process, AbortSignal, DOMException,
  })(createRequire(archivo), modulo, modulo.exports);
  return modulo.exports;
}

function servicioAnterior() {
  assert.ok(fs.existsSync(path.join(compilado, "services/delivery-generation.js")),
    "Primero compila la suite con npm run test:course-delivery.");
  const fuente = execFileSync("git", ["show", `${referencia}:${rutaServicio}`], { cwd: raiz, encoding: "utf8" });
  const punto = "  const prompt = JSON.stringify(payload);";
  assert.equal(fuente.split(punto).length, 2, "El punto de captura anterior debe ser único.");
  // Retorna antes de la medición y de cualquier acceso a modelos o proveedores.
  return cargar(fuente.replace(punto, "  return { payload, schema, system: requirements?.rules };\n" + punto),
    path.join(compilado, "services/delivery-generation.js"));
}

async function main() {
  const fuentePrueba = fs.readFileSync(path.join(raiz,
    "apps/web/src/domains/course-delivery/__tests__/delivery-unit-request.test.ts"), "utf8");
  const punto = "for (const hybrid of";
  assert.ok(fuentePrueba.includes(punto), "No se encontró el límite de las fixtures.");
  const fixture = cargar(fuentePrueba.split(punto)[0]
    + "\nexport { prepararSolicitud, seccionesConservadas, referenciaAnterior };",
  path.join(compilado, "__tests__/delivery-unit-request.test.js"));
  const original = servicioAnterior();
  const huellas = {};
  for (const hybrid of [false, true]) for (const asyncQuiz of hybrid ? [false, true] : [false]) {
    for (const operation of ["AGENDA", "PLAN", "MATERIALS"]) {
      const run = fixture.prepararSolicitud(operation, hybrid, asyncQuiz);
      const { payload, schema } = await original.generateDeliveryUnit({}, run, run.units[0], Infinity,
        "Conserva los tiempos y corrige el respaldo.");
      // En estos nueve esquemas solo cambia la declaración del dialecto JSON Schema.
      const predeterminado = { ...payload.outputContract };
      const formatoSdk = z.toJSONSchema(schema, { io: "input", target: "draft-7" });
      delete predeterminado.$schema;
      delete formatoSdk.$schema;
      assert.deepEqual(predeterminado, formatoSdk, "El cambio de formato debe conservar las restricciones.");
      delete payload.outputContract;
      const caso = `${operation}/${hybrid ? "híbrido" : "síncrono"}/${asyncQuiz ? "asíncrono" : "en vivo"}`;
      huellas[caso] = createHash("sha256").update(JSON.stringify(fixture.seccionesConservadas(payload))).digest("hex");
      assert.equal(huellas[caso], fixture.referenciaAnterior[caso], `Cambió la referencia de ${caso}; detener y revisar.`);
    }
  }
  console.log(JSON.stringify(huellas, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
