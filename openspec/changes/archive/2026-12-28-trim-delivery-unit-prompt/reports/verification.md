# Verificación de trim-delivery-unit-prompt

Estado: implementación y verificación local completadas, incluida la revisión
adversarial 3.4. Sin integración ni archivo. Se conserva la evidencia histórica
de los puntos 1 y 2; el cierre y los resultados finales figuran al final.

## Alcance y archivos

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`: extrae
  `payload`, `schema` y `system` a `buildDeliveryUnitRequest(run, unit, correction)`.
  Elimina únicamente `outputContract` del payload. Conserva el orden de las demás
  claves, el contexto completo, las fuentes, las reglas, la corrección y los esquemas.
  `generateDeliveryUnit` serializa el resultado y conserva medición, log,
  presupuesto, opciones del proveedor, reparación y flujo posterior.
- `apps/web/src/domains/course-delivery/__tests__/delivery-unit-request.test.ts`:
  18 pruebas para los escenarios 1 y 7 del diseño, con AGENDA, PLAN y MATERIALS
  síncronos e híbridos, con quiz híbrido síncrono y asíncrono. Se comprueba también
  que el constructor no muta la entrada y que temario y agenda siguen completos.
- `tasks.md`: marca solo 1.1; el resto permanece pendiente.
- Este informe conserva la evidencia y el diff del primer punto de control.

## Premisa del proveedor comprobada en el código instalado

- `node_modules/@ai-sdk/openai/package.json:3`: versión **3.0.115**.
- `apps/web/src/shared/ai/openai-text-model.ts:11`: el resolver usa `.responses(...)`.
- `node_modules/@ai-sdk/openai/dist/index.js:5945`: el modelo Responses aplica
  `openaiOptions.strictJsonSchema ?? true` (expresado con la transformación del bundle).
- `node_modules/@ai-sdk/openai/dist/index.js:5984`: `text.format` recibe el esquema;
  las líneas 5988–5992 establecen `type: "json_schema"`, `strict` y
  `schema: responseFormat.schema`.
- `node_modules/@ai-sdk/provider-utils/dist/index.js:2530`: convierte Zod 4 con
  `z4.toJSONSchema`, `target: "draft-7"`, `io: "input"` y referencias inline por
  defecto. Se confirma la premisa del diseño sobre el modo de entrada; no se
  afirma identidad textual entre los documentos JSON de ambas conversiones.

La prueba usa el cargador `load` existente sobre el servicio compilado por la
suite. Sustituye `ai`, la resolución del modelo, la telemetría y el logger; las
otras dependencias son reales. Intercepta `generateObject`, comprueba el prompt
serializado, `system`, las opciones completas de OpenAI y el esquema. Los esquemas
estáticos se comparan por identidad. Para el esquema híbrido construido por
solicitud se compara su JSON Schema con el del constructor y se comprueba que
acepta el plan de la fixture y rechaza vínculos y quiz ajenos. No se llamó a un
proveedor ni se requirieron credenciales.

## Equivalencia con la versión anterior

Referencia: `HEAD` inicial **ec59c84d5632b0eb61fa884f479183455d8c4402**.
Se leyó con `git show` el servicio anterior y, solo en una utilidad temporal bajo
`.tmp/`, se interceptó su retorno antes de serializar, medir o llamar al proveedor.
Con las mismas fixtures se obtuvieron nueve referencias SHA-256 del JSON de las
secciones conservadas. Estas referencias están fijadas en la prueba, no se
recalculan desde producción durante su ejecución.

La proyección excluye solamente `outputContract`, `context.curriculum` y
`context.agenda`; incluye los valores y el orden de las claves restantes:
instrucción, reglas, requisitos, corrección, curso, configuración, ruta, sesión,
plan y fuentes. En este primer punto, temario y agenda se comparan además de forma
directa con la fixture anterior. El sistema PLAN se compara con las reglas de
`planGenerationRequirements`. No se copió el servicio anterior a producción.

## Comandos y resultados

Todos los comandos se ejecutan localmente en `D:\Pulse Hub\courseforge`, salvo
los que indican el workspace web. Las salidas completas de las suites quedan
en `.tmp/trim-delivery-unit-checkpoint-1*.log`, ignoradas por Git.

| Comando | Salida | Resultado |
| --- | ---: | --- |
| `npm run test:course-delivery`, tras extraer el constructor y antes de añadir pruebas | 0 | 326/326, sin fallos ni omisiones |
| `npm run test:course-delivery`, primera ejecución con las pruebas nuevas | 1 | 335/344; nueve fallos en la expectativa nueva de opciones del proveedor |
| `node --test .tmp/course-delivery-tests/src/domains/course-delivery/__tests__/delivery-unit-request.test.js`, desde `apps/web`, diagnóstico | 1 | 9/18; mostró `reasoningEffort: "medium"` frente a la expectativa incompleta |
| El mismo comando focalizado, tras corregir la fixture y la expectativa | 0 | 18/18, sin fallos ni omisiones |
| `npm run test:course-delivery`, ejecución final | 0 | 344/344, sin fallos ni omisiones; incluye compilación TypeScript de la suite |
| `node ../../node_modules/eslint/bin/eslint.js src/domains/course-delivery/services/delivery-generation.ts src/domains/course-delivery/__tests__/delivery-unit-request.test.ts --max-warnings 0`, desde `apps/web` | 0 | Sin errores ni warnings en los dos archivos afectados |
| `git diff --check` | 0 | Sin errores de whitespace; Git avisa de la normalización LF a CRLF del servicio |

La fixture nueva usaba inicialmente `gpt-4o`, que el resolver existente convierte
al modelo vigente de razonamiento. Se corrigió a `gpt-6.1-terra` y se exige la
opción completa `{ openai: { store: false, reasoningEffort: "medium" } }`.
El primer doble de telemetría ocultaba la aserción original; se sustituyó por una
implementación vacía para que el servicio propague el error real. No se modificó
el resolver ni se relajaron aserciones o pruebas existentes.

Salida final de `test:course-delivery`:

```text
ℹ tests 344
ℹ suites 0
ℹ pass 344
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 27047.5436
```

## Desviaciones, límites y pendientes

- No se encontraron contradicciones entre diseño y código en el alcance de 1.1.
- No se alteraron fuentes, esquemas, validaciones, huellas, modelos, límites,
  timeouts, jobs, reparación de quizzes ni revisión editorial.
- Solo está completada 1.1. Los escenarios 1 y 7 están cubiertos; 2.1 sigue
  pendiente porque también exige los escenarios 2–6 de la compactación.
- Quedan 1.2–1.3, 2.1–2.4 y 3.1–3.5. La evidencia de 3.1 es parcial: todavía no
  hay medición comparativa ni compuertas completas. No se actualiza TD-33 ni
  la documentación operativa antes de implementar la compactación.
- No se ejecutaron las otras compuertas finales ni generación en ambiente.
  La comparación pedagógica del piloto necesita un ambiente autorizado.
- Se detiene la implementación aquí conforme al primer punto de control del
  adjunto del usuario. La revisión adversarial 3.4 queda para cuando la solicite
  el supervisor; no se archiva ni integra el cambio.

## Diff del servicio en el punto de control 1

Se incorpora a continuación el resultado de
`git diff -- apps/web/src/domains/course-delivery/services/delivery-generation.ts`.

```diff
diff --git a/apps/web/src/domains/course-delivery/services/delivery-generation.ts b/apps/web/src/domains/course-delivery/services/delivery-generation.ts
index 691ae8cb..a861c335 100644
--- a/apps/web/src/domains/course-delivery/services/delivery-generation.ts
+++ b/apps/web/src/domains/course-delivery/services/delivery-generation.ts
@@ -54,7 +54,7 @@ export function groupSessionEvidence<T extends { id: string; lessonId: string }>
   return [...groups.values()];
 }

-export async function generateDeliveryUnit(admin: SupabaseClient, run: DeliveryRun, unit: DeliveryRunUnit, deadline = Infinity, correction?: string) {
+export function buildDeliveryUnitRequest(run: DeliveryRun, unit: DeliveryRunUnit, correction?: string) {
   const settings = run.snapshot.settings;
   const session = run.snapshot.document.agenda.find(item => item.id === unit.id);
   const scoped = run.snapshot.context.sources.filter(source => session?.coverage.some(item => item.lessonId === source.lessonId));
@@ -104,8 +104,15 @@ export async function generateDeliveryUnit(admin: SupabaseClient, run: DeliveryR
       quizRules: asyncQuiz ? "Genera los quizzes para quizLessonId de Academy. Conserva blockId para trazabilidad."
         : "Usa solo los bloques con quizMinutes positivos, al menos una pregunta por bloque reservado y máximo una por minuto.",
     } : {}),
-    outputContract: z.toJSONSchema(schema, { io: "input" }),
   };
+  return { payload, schema, system: requirements?.rules };
+}
+
+export async function generateDeliveryUnit(admin: SupabaseClient, run: DeliveryRun, unit: DeliveryRunUnit, deadline = Infinity, correction?: string) {
+  const settings = run.snapshot.settings;
+  const { payload, schema, system } = buildDeliveryUnitRequest(run, unit, correction);
+  const { sources } = payload.context;
+  const hybrid = run.snapshot.document.config.mode === "HYBRID";
   const prompt = JSON.stringify(payload);
   // Se mide y acota antes de llamar al proveedor; el log solo contiene tamaños.
   const measure = measureDeliveryPrompt(prompt, payload);
@@ -121,7 +128,7 @@ export async function generateDeliveryUnit(admin: SupabaseClient, run: DeliveryR
       const reasoning = isOpenAiReasoningModel(model);
       const reasoningEffort = normalizeOpenAiReasoningEffort(settings.model.thinking_level || "medium");
       const response = await generateObject({
-        ...(requirements ? { system: requirements.rules } : {}),
+        ...(system !== undefined ? { system } : {}),
         model: resolveAiModel(model), schema, prompt, maxRetries: 0,
         maxOutputTokens: DELIVERY_LIMITS.generationOutputTokens,
         ...(reasoning ? {} : { temperature: settings.model.temperature }),
```

## Continuación al punto de control 2

El supervisor aprobó el punto 1 e informó ejecuciones propias de
`test:course-delivery` (344/344), `typecheck` (0) y `lint` (0 errores, sin
diferencias con baseline). Es evidencia aportada por el supervisor, no comandos
ejecutados por este agente en esta continuación.

### Utilidad reproducible y precisión del contrato

Se guardó `reports/reference-hashes.cjs`. Lee el servicio con
`git show ec59c84d5632b0eb61fa884f479183455d8c4402:apps/web/src/domains/course-delivery/services/delivery-generation.ts`.
Usa las mismas fixtures y dependencias compiladas; captura el payload antes de
medir o acceder al proveedor. No escribe archivos ni actualiza las referencias.
Compara cada huella calculada con su literal fijado en la prueba y falla si cambia.

Comando desde la raíz, después de compilar `test:course-delivery`:

```powershell
node openspec/changes/trim-delivery-unit-prompt/reports/reference-hashes.cjs
```

Código de salida: **0**, tanto antes como después de compactar el contexto.
Salida reproducida:

```json
{
  "AGENDA/síncrono/en vivo": "db2076b76ebbac90fe0ea91f2cdef80098585353db21a77948e9b55cf7d793ee",
  "PLAN/síncrono/en vivo": "555b4a68e91817565d68146ac8878092938e38a5d6bc8a3f08c85b374dd5b803",
  "MATERIALS/síncrono/en vivo": "9a0e465b4f5401ebeafea831bc8ea42ac5e6982a04c69d67dca7373d54484e30",
  "AGENDA/híbrido/en vivo": "a6f517dc133ef8903674c8466a32aba108bf5737696b95655dcd949cc1c3e7a2",
  "PLAN/híbrido/en vivo": "e48320c127053198c180af7ce718a17b8ad1b0f9d1fd943da6fc042fcd55741c",
  "MATERIALS/híbrido/en vivo": "bc37401d3c6b1c2217267916da13527bd78729cf9657a6888a3708ea280616bb",
  "AGENDA/híbrido/asíncrono": "c29feb65a001e2fe1419cdf413eeb3fe77ec3a0579bf15d51cbfd7a019b31d85",
  "PLAN/híbrido/asíncrono": "f52dcb15312782cd7a59bea7cecfad090eb64c4dc169c19dedb9b48b92bb3f25",
  "MATERIALS/híbrido/asíncrono": "e096369378e26ea9cd864a1d6119b59e57c5e231baa0ad33385e04fd7ba319b1"
}
```

El SDK convierte con `target: "draft-7"`; el antiguo `outputContract` usaba el
formato predeterminado de Zod. La diferencia es de formato de JSON Schema y no
cambia las restricciones. La utilidad lo comprueba en los nueve esquemas:
tras retirar únicamente la declaración `$schema`, los objetos son idénticos.
Esto precisa la evidencia del punto 1; no se cambió ningún esquema ni opción.

### Cambios del punto 2, archivo por archivo

- `lib/delivery-session-context.ts`: helper puro. PLAN une cobertura y los IDs
  permitidos; MATERIALS une cobertura, vínculos del plan y lección del quiz.
  Filtra en orden del temario, ignora IDs desconocidos, proyecta toda la agenda a
  `id/title/minutes` y omite vecinos inexistentes. No hay logs, persistencia ni
  mutación de argumentos.
- `services/delivery-generation.ts`: usa ese helper en PLAN/MATERIALS con los
  IDs de `requirements.allowedLinks` ya calculados. AGENDA conserva ambas
  colecciones completas. Se conserva el orden de las claves pedido en el diseño.
- `__tests__/delivery-unit-request.test.ts`: excluye de la proyección de
  equivalencia también `agendaOutline` y `adjacentSessions`. **No se modificó
  ninguno de los nueve literales SHA-256**. La aserción de agenda completa pasa
  a la rama AGENDA, y en PLAN/MATERIALS se exige ausencia de `agenda`. La nueva
  suite de contexto comprueba su reemplazo, sin relajar el contrato anterior.
- `__tests__/delivery-session-context.fixture.ts`: fixture con seis lecciones y
  tres sesiones que distingue cobertura, vínculos permitidos, vínculos aprobados,
  quiz y lecciones ajenas.
- `__tests__/delivery-session-context.test.ts`: 12 pruebas del helper y del
  constructor para los escenarios 2–6, orden de campos, duplicados, referencias
  desconocidas, no mutación, vecinos en extremos y sesión única. MATERIALS sin
  plan y sin lecciones también queda cubierto.
- `__tests__/delivery-prompt-budget.test.ts`: dos pruebas del escenario 8. Se
  amplió la fixture de presupuesto existente a 120 lecciones y 24 sesiones,
  manteniendo un extracto sintético íntegro de 108 000 caracteres. Las secciones
  anteriores se reconstruyen desde la misma fixture y esquema; las no tocadas
  están protegidas por las referencias históricas. Solo se exige menor tamaño,
  sin aserción de porcentaje. Se fijó el tipo literal de `thinking_level` a
  `"medium"` para reutilizar la fixture como solicitud tipada; el valor no cambia.
- `reports/reference-hashes.cjs`, este informe y `tasks.md`: trazabilidad y
  evidencia del punto de control, sin avanzar la documentación operativa de 3.2.

### Evidencia sintética antes y después: 120 lecciones, 24 sesiones

Comando: `npm run test:course-delivery`, salida 0, **358/358** tras corregir el
tipo literal de la fixture. La ejecución anterior falló en compilación con
TS2322 (`thinking_level: string` frente al enum), salida 2, sin ejecutar pruebas.

La medición usa `measureDeliveryPrompt` en ambas versiones. El prompt anterior
reincorpora el contrato con el formato predeterminado, el temario íntegro y la
agenda íntegra. Esta evidencia sintética de **120 lecciones y 24 sesiones no
estima la reducción en cursos reales** y no demuestra calidad pedagógica ni
latencia en ambiente. La referencia real sigue siendo la muestra de TD-33 del
2026-12-21: MATERIALS de 149078 caracteres y PLAN de 93109. El **10–15 %** previsto
en la propuesta es una estimación sobre esos dos eventos, no una medición del
cambio en cursos reales ni una extrapolación de la fixture. Véase la
[muestra original](../../../audit-technical-debt-2026-11/reports/hybrid-prompt-environment-2026-12-21.md).

| Total (caracteres) | Antes | Después | Reducción |
| --- | ---: | ---: | ---: |
| PLAN | 154067 | 116802 | 37265 |
| MATERIALS | 162026 | 119952 | 42074 |

Desglose completo emitido por las pruebas; `—` indica clave ausente, no tamaño cero:

| Sección | PLAN antes | PLAN después | MATERIALS antes | MATERIALS después |
| --- | ---: | ---: | ---: | ---: |
| instruction | 12 | 12 | 12 | 12 |
| context.course | 7 | 7 | 7 | 7 |
| context.config | 103 | 103 | 103 | 103 |
| context.curriculum | 17392 | 933 | 17392 | 933 |
| context.hybridRoute | 1918 | 1918 | 1918 | 1918 |
| context.agenda | 22061 | — | 22061 | — |
| context.agendaOutline | — | 2560 | — | 2560 |
| context.adjacentSessions | — | 147 | — | 147 |
| context.session | 901 | 901 | 901 | 901 |
| context.plan | 0 | 0 | 277 | 277 |
| context.sources | 108151 | 108151 | 108174 | 108174 |
| protectedRules | 0 | 0 | 1299 | 1299 |
| sourceRules | 387 | 387 | 1129 | 1129 |
| planRequirements | 1512 | 1512 | — | — |
| metricRules | — | — | 341 | 341 |
| followUpRules | — | — | 186 | 186 |
| practiceRules | — | — | 211 | 211 |
| documentRules | — | — | 167 | 167 |
| editorialRules | — | — | 211 | 211 |
| slideEditorialRules | — | — | 542 | 542 |
| correction | 0 | 0 | 0 | 0 |
| slideRules | — | — | 112 | 112 |
| sessionRules | — | — | 278 | 278 |
| quizRules | — | — | 117 | 117 |
| outputContract | 1461 | — | 6270 | — |

Los tamaños por sección no incluyen la puntuación ni los nombres de las claves;
por eso no suman el total serializado. Las fuentes siguen dominando y no cambian.

### Regresión sembrada y compuertas del punto 2

Se sustituyó temporalmente en el helper
`for (const id of allowedLessonIds) relevant.add(id);` por
`for (const id of allowedLessonIds) relevant.has(id);`. La segunda expresión lee
los IDs sin añadirlos, por lo que reproduce la omisión real y mantiene válida la
compilación. `npm run test:course-delivery` terminó con código **1**:

```text
ℹ tests 358
ℹ pass 356
ℹ fail 2
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Las dos pruebas que detectaron la semilla fueron:

- `PLAN híbrido incluye toda allowedLinks además de la cobertura y excluye las demás`:
  obtuvo `[vinculada, cubierta]` frente a
  `[previa, vinculada, cubierta, posterior]`.
- `PLAN ignora IDs desconocidos, deduplica y no muta argumentos`:
  obtuvo `[vinculada, cubierta]` frente a `[vinculada, cubierta, posterior]`.

El comando usó `try/finally` para restaurar los bytes originales, y comprobó
igualdad SHA-256 antes y después de la restauración. La primera tentativa, que
eliminaba el bucle entero, fue detectada por TypeScript como TS6133 (parámetro
sin uso), código 2; no se cuenta como evidencia de detección por pruebas. También
se restauró byte por byte. No se modificaron reglas de tipos ni lint.

La ejecución final de `test:coordinated-materials` recompila impartición para
restaurar también los módulos JavaScript temporales de la compilación sembrada.
Los logs locales son `.tmp/trim-delivery-unit-checkpoint-2-seeded.log` (primera
tentativa) y `.tmp/trim-delivery-unit-checkpoint-2-seeded-tests.log` (dos fallos
esperados). No se conservó la semilla en el código entregado.

| Comando | Salida | Resultado |
| --- | ---: | --- |
| `node openspec/changes/trim-delivery-unit-prompt/reports/reference-hashes.cjs` | 0 | Las nueve referencias originales coinciden; restricciones del esquema conservadas |
| `npm run test:course-delivery`, antes de añadir la medición | 0 | 356/356 |
| `npm run test:course-delivery`, con la medición y fixture tipada | 0 | 358/358 |
| `npm run test:course-sources` | 0 | Dos resúmenes: 127/127 del dominio y 35/35 de migraciones en PGlite local. Suma 162, último resumen 35; sin omisiones |
| `npm run test:course-delivery`, semilla que omitía allowedLinks | 1 esperado | 356/358; dos pruebas detectan la regresión |
| `npm run test:coordinated-materials`, después de restaurar la semilla | 0 | Cinco resúmenes: 358/358 impartición; 34/34, 5/5 y 11/11 materiales; 12/12 reintentos SQL locales. Suma 420, último resumen 12; sin omisiones |
| ESLint focalizado de los seis archivos TS afectados, con `--max-warnings 0` | 0 | Sin errores ni warnings |
| `node --check openspec/changes/trim-delivery-unit-prompt/reports/reference-hashes.cjs` | 0 | Sintaxis válida |
| `git diff --check` | 0 | Sin errores de whitespace |

Comando de lint focalizado, desde `apps/web`:

```powershell
node ../../node_modules/eslint/bin/eslint.js src/domains/course-delivery/services/delivery-generation.ts src/domains/course-delivery/lib/delivery-session-context.ts src/domains/course-delivery/__tests__/delivery-unit-request.test.ts src/domains/course-delivery/__tests__/delivery-session-context.test.ts src/domains/course-delivery/__tests__/delivery-session-context.fixture.ts src/domains/course-delivery/__tests__/delivery-prompt-budget.test.ts --max-warnings 0
```

Salidas completas locales: `.tmp/trim-delivery-unit-checkpoint-2-initial.log`,
`-measure.log`, `-measure-final.log`, `-sources.log`, `-coordinated.log`,
`-seeded.log` y `-seeded-tests.log`, todas con el mismo prefijo
`trim-delivery-unit-checkpoint-2`. El log de reproducción de las nueve referencias
es `.tmp/trim-delivery-reference-hashes.log`. Los números de las tablas anteriores
preservan los resultados relevantes sin versionar los logs completos.

### Diff para revisión y pendientes

El diff acumulado del payload y del helper nuevo está en
[checkpoint-2.diff](checkpoint-2.diff). Las pruebas y su fixture se inspeccionan
en las rutas indicadas arriba. Se revisó el diff del servicio: solo cambia la
construcción del contexto y la extracción aprobada en el punto 1. Fuentes,
esquemas, opciones del proveedor, validaciones y el contexto completo que reciben,
huellas, límites, job, reparación y revisión editorial permanecen sin cambios.

No hay desviaciones del diseño ni discrepancias de las nueve referencias. La
compactación no certifica la calidad pedagógica: sigue pendiente comparar en un
ambiente autorizado la repetición, vínculos y rechazos de un curso piloto.

`tasks.md` marca 1.1–1.3 y 2.1–2.4. Se detiene aquí, en el segundo punto de
control solicitado. Queda la sección 3: 3.1 tiene medición y evidencia parcial,
pero aún faltan las compuertas finales; 3.2 y 3.3 requieren documentación operativa
y nota TD-33 sin cambiar su estado. 3.4 espera la petición del supervisor y 3.5
solo procede tras integrar. No se ejecutaron aún en esta continuación `lint`
global, `typecheck` global, `architecture:cycles`, `openspec:validate` ni
`docs:check`. No se llamó a proveedores reales, no se aplicó SQL remoto ni se
crearon ramas, worktrees, commits o publicaciones.

## Cierre solicitado tras aprobar el punto 2

El supervisor aprobó el punto 2 e informó que las tres suites solicitadas,
`typecheck`, `lint`, `architecture:cycles`, `git diff --check` y la utilidad de
referencias terminaron con salida 0. A continuación se registran ejecuciones
nuevas del agente para las nueve compuertas finales; no se sustituyen por ese
informe del supervisor.

### Procedencia de los recuentos del punto 2

**162 y 420 son sumas de varios resúmenes del runner**, no los últimos resúmenes
ni conteos adicionales de pruebas únicas. El último resumen de fuentes dice
**35/35** y el de materiales coordinados **12/12**, como observó el supervisor.
El comando coordinado vuelve a ejecutar las 358 pruebas de impartición: no se
deben sumar de nuevo para afirmar una cobertura única mayor.

Los números de línea siguientes corresponden a los logs locales conservados del
punto 2. Cada recuento toma `ℹ tests N` y su correspondiente `ℹ pass N` del mismo
bloque, no el número de líneas con nombres de pruebas:

| Log bajo `.tmp/` | Bloque ejecutado | Línea `tests` | Línea `pass` | Recuento |
| --- | --- | --- | --- | --- |
| trim-delivery-unit-checkpoint-2-sources.log | Dominio course-sources | 304: `ℹ tests 127` | 306: `ℹ pass 127` | 127/127 |
| trim-delivery-unit-checkpoint-2-sources.log | test-course-source-migration.mjs, PGlite local | 347: `ℹ tests 35` | 349: `ℹ pass 35` | 35/35, último bloque |
| trim-delivery-unit-checkpoint-2-coordinated.log | course-delivery | 586: `ℹ tests 358` | 588: `ℹ pass 358` | 358/358 |
| trim-delivery-unit-checkpoint-2-coordinated.log | materials-generation.test.js | 677: `ℹ tests 34` | 679: `ℹ pass 34` | 34/34 |
| trim-delivery-unit-checkpoint-2-coordinated.log | materials-generation-recovery.test.js | 690: `ℹ tests 5` | 692: `ℹ pass 5` | 5/5 |
| trim-delivery-unit-checkpoint-2-coordinated.log | material-lesson-retry.test.js | 722: `ℹ tests 11` | 724: `ℹ pass 11` | 11/11 |
| trim-delivery-unit-checkpoint-2-coordinated.log | test-coordinated-material-retries.mjs, PGlite local | 742: `ℹ tests 12` | 744: `ℹ pass 12` | 12/12, último bloque |

Por tanto, fuentes suma **127 + 35 = 162** y el comando coordinado suma
**358 + 34 + 5 + 11 + 12 = 420**. En todos estos bloques, `ℹ fail 0` y
`ℹ skipped 0` pertenecen al mismo resumen. Las cifras anteriores de 326, 344,
356 y 358 se tomaron igualmente de `ℹ tests`; los 335 y 356 de ejecuciones
fallidas corresponden a `ℹ pass`, y 9 y 2 a `ℹ fail`. Las ejecuciones focalizadas
de 18 pruebas constan en la salida del tool, con `ℹ tests 18` y `ℹ pass 18`
tras corregir la fixture; no se atribuyen a un resumen de otra suite.

### Documentación y estado operativo

- `docs/operations/synchronous-hybrid-courses.md`: documenta la ausencia de
  `outputContract`, el temario por operación y las secciones
  `context.agendaOutline` y `context.adjacentSessions` de `prompt_medido`.
- `docs/technical-debt/findings.md`, TD-33: nota de reducción local con fuentes
  intactas y dominantes, estado **en curso** y presupuesto **provisional de
  400 000 caracteres**. La referencia real conserva los dos eventos del
  2026-12-21 y el 10–15 % estimado; no se infiere ese porcentaje de la fixture.
- El cuadro antes/después de este informe está etiquetado como **evidencia
  sintética de 120 lecciones y 24 sesiones**, que no estima la reducción real.
  Queda pendiente el piloto autorizado y la ventana representativa de TD-33.

### Compuertas finales

Las nueve compuertas se ejecutaron de nuevo desde la raíz y terminaron con
**salida 0**. El resultado de cada proceso y su ruta de log local constan en
`.tmp/trim-delivery-final-results.json`. Los logs completos usan el prefijo
`.tmp/trim-delivery-final-` y no se versionan.

| Comando | Salida | Evidencia del resultado |
| --- | ---: | --- |
| `npm run test:course-delivery` | 0 | `ℹ tests 358`, `ℹ pass 358`, `ℹ fail 0`, `ℹ skipped 0` |
| `npm run test:course-sources` | 0 | Resúmenes 127/127 y 35/35; último 35/35; suma de bloques 162 |
| `npm run test:coordinated-materials` | 0 | Resúmenes 358/358, 34/34, 5/5, 11/11 y 12/12; último 12/12; suma de bloques 420 |
| `npm run lint` | 0 | 0 errores, 542 warnings existentes, 0 diferencias con baseline |
| `npm run typecheck` | 0 | Compilación TypeScript sin diagnósticos |
| `npm run architecture:cycles` | 0 | 2608 módulos, 10514 aristas, 0 ciclos, 0 referencias sin resolver; 2 referencias de bundler justificadas |
| `npm run openspec:validate` | 0 | `107 passed, 0 failed (107 items)`, incluido trim-delivery-unit-prompt |
| `npm run docs:check` | 0 | 772 documentos verificados en la primera ejecución final |
| `git diff --check` | 0 | Sin errores de whitespace; avisos de normalización LF a CRLF |

Procedencia de los recuentos en los **logs de esta ejecución final**; las líneas
`fail` y `skipped` de todos estos bloques son cero:

| Log bajo `.tmp/` | Bloque | Línea `tests` | Línea `pass` |
| --- | --- | --- | --- |
| trim-delivery-final-test-course-delivery.log | course-delivery | 582: `ℹ tests 358` | 584: `ℹ pass 358` |
| trim-delivery-final-test-course-sources.log | course-sources | 304: `ℹ tests 127` | 306: `ℹ pass 127` |
| trim-delivery-final-test-course-sources.log | test-course-source-migration.mjs | 347: `ℹ tests 35` | 349: `ℹ pass 35` |
| trim-delivery-final-test-coordinated-materials.log | course-delivery | 586: `ℹ tests 358` | 588: `ℹ pass 358` |
| trim-delivery-final-test-coordinated-materials.log | materials-generation.test.js | 677: `ℹ tests 34` | 679: `ℹ pass 34` |
| trim-delivery-final-test-coordinated-materials.log | materials-generation-recovery.test.js | 690: `ℹ tests 5` | 692: `ℹ pass 5` |
| trim-delivery-final-test-coordinated-materials.log | material-lesson-retry.test.js | 722: `ℹ tests 11` | 724: `ℹ pass 11` |
| trim-delivery-final-test-coordinated-materials.log | test-coordinated-material-retries.mjs | 742: `ℹ tests 12` | 744: `ℹ pass 12` |

No se suma el bloque repetido de course-delivery a la ejecución individual para
afirmar un número de pruebas únicas. Los últimos resúmenes de 35 y 12 se
conservan tal como los muestra el runner.

### Revisión adversarial posterior a las compuertas

Se completó 3.4 con los cuatro focos de `tasks.md`. Resultado: **sin hallazgos
bloqueantes en el alcance revisado**. La hizo el agente implementador; no es una
revisión independiente. Informe: [adversarial-review.md](adversarial-review.md).

Además de releer el diff, los validadores y el SDK instalado, se comparó el AST
del servicio con ec59c84d. La comparación conservó los inicializadores de
fuentes/requisitos/esquema, las propiedades no tocadas y su orden, las funciones
de validación, el job y las opciones del proveedor. El comando local
`node .tmp/trim-delivery-adversarial-check.cjs` terminó con salida 0; su salida
está transcrita en el informe. No hubo modificaciones de código durante esta
revisión ni fue necesario repetir las suites por un arreglo posterior.

La utilidad persistente `node openspec/changes/trim-delivery-unit-prompt/reports/reference-hashes.cjs`
se ejecutó también después de las compuertas: salida 0, las mismas nueve huellas
y restricciones JSON Schema equivalentes. Log local:
`.tmp/trim-delivery-final-reference-hashes.log`.

### Estado al detenerse

Se completaron 3.1–3.4 y se dejaron marcadas en `tasks.md`. 3.5 permanece sin
marcar por instrucción del usuario: no se archiva ni integra el cambio, y no se
hicieron commits ni pushes. No se ejecutaron proveedores reales, SQL remoto,
despliegues ni publicaciones, ni se modificaron secretos o configuración local.

TD-33 sigue **en curso**, con presupuesto **provisional de 400 000 caracteres**.
La medición sintética no estima el ahorro real; la referencia de TD-33 mantiene
el 10–15 % estimado sobre dos eventos. La validación pedagógica del piloto y la
ventana representativa en ambiente autorizado siguen pendientes para cerrar esa
deuda. La revisión del mismo agente no sustituye una auditoría independiente.

Tras escribir los informes finales se repitieron `docs:check` y
`git diff --check`: **ambos con salida 0**. La comprobación de enlaces incluyó
**773 documentos**, también el informe de revisión nuevo. Logs locales:
`.tmp/trim-delivery-final-docs-check-after-review.log` y
`.tmp/trim-delivery-final-diff-check-after-review.log`.

## Archivo (2026-12-28)

El cambio se integró en `main` con el commit `ec77afef` y se archivó con
`openspec archive trim-delivery-unit-prompt --yes`. La CLI añadió el requisito «El
prompt de cada sesión envía solo el contexto que la sesión usa» a
`openspec/specs/synchronous-hybrid-authoring/spec.md`; se eliminó la línea en
blanco final que dejó la CLI.

Antes del commit se quitó el espacio final de las líneas de contexto vacías de
`checkpoint-2.diff` y del diff incluido en este informe, para que
`git diff --check` pase. Esos diffs son ilustrativos; el diff aplicado está en el
commit.

Al moverse a `archive/`, `reports/reference-hashes.cjs` quedó un nivel más abajo:
se corrigió su raíz relativa de `"../../../.."` a `"../../../../.."`. Sale 0 y
reproduce las nueve huellas. El enlace del informe a la muestra de TD-33 se
actualizó a la nueva profundidad. Validación posterior: `openspec:validate`,
`docs:check` y `git diff --check` con salida 0. Sin push.

Pendiente fuera de esta ejecución: el piloto pedagógico en un ambiente autorizado.
Incluye revisar que, en materiales híbridos, los ids de lecciones asíncronas de
`hybridRoute` sin título en `curriculum` no afectan a la salida.
