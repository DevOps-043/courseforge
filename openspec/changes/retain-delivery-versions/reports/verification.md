# Verificación de retain-delivery-versions

Estado: implementación local y verificación final completadas, incluida 4.3. El usuario
informó que la migración ya fue aplicada manualmente; su archivo se conserva sin
cambios y la tarea 4.4 queda a cargo del supervisor. El bloqueo
inicial se resolvió por autorización explícita del supervisor, que actualizó
`design.md` para usar `COALESCE(..., false)` y ampliar el escenario 3. Se conserva
a continuación la evidencia histórica del bloqueo; la implementación y los
resultados del punto de control figuran después.

## Estado histórico antes de la autorización

Se detuvo el trabajo antes de implementar, como exigía el adjunto. En ese momento
no se había creado la migración ni cambiado servicio, pruebas, package.json o
permisos, y todas las tareas estaban sin marcar.

## Contradicción reproducida: approved NOT NULL y claves JSON ausentes

- `design.md:51` requiere `approved boolean NOT NULL DEFAULT false`.
- `design.md:54–57` exige calcular y rellenar con
  `jsonb_typeof(document->'planApproval') = 'object' AND
  jsonb_typeof(document->'materialsApproval') = 'object'`.
- La migración base `20261026160000_synchronous_course_delivery.sql:9` solo
  exige que el documento del agregado sea un objeto JSON de tamaño acotado;
  no exige esas claves. La tabla de historial (`:36–42`) tampoco las exige.
  `save_course_delivery` (`:70–94`) acepta y guarda un documento `{}`.
- En SQL, una clave ausente produce NULL SQL. Con ambas ausentes, o una ausente
  y la otra como objeto, la expresión del diseño da **NULL**, no `false`.
  El DEFAULT no sustituye ese NULL explícito, y el relleno viola NOT NULL.
  El mismo problema puede afectar a una inserción del trigger nuevo.

No se afirma que existan documentos con claves ausentes en producción: no se
consultó ninguna base remota. Sí se demostró que el contrato SQL actual los acepta
y los conserva, por lo que no está garantizada la precondición del diseño.

## Reproducción ejecutada, exclusivamente PGlite local

Comando desde la raíz:

```powershell
node .tmp/retain-delivery-design-probe.mjs
```

Salida **0**: la reproducción contiene aserciones que confirman el fallo esperado;
no es el resultado de una implementación correcta ni de la suite solicitada.
No usa node:test, por lo que no existe una línea de resumen `tests/pass` que
permita atribuirle un recuento de pruebas. Se comprobaron cuatro documentos y
dos guardados como `service_role` con la migración base real.

Se utilizó el runtime instalado en
`.tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js`, una
base nueva en memoria, roles mínimos y la migración base sin modificaciones.
Dos llamadas a `public.save_course_delivery` como `service_role` guardaron `{}` y
crearon la revisión histórica 1. Se añadió la columna solo en esa base en memoria
y se intentó el relleno literal del diseño.

Salida observada:

```text
Migración base real: service_role guardó {} dos veces; historial conservado: [{"revision":1,"document":{}}]
{"documento":{},"approved":null}
{"documento":{"planApproval":{}},"approved":null}
{"documento":{"planApproval":null,"materialsApproval":null},"approved":false}
{"documento":{"planApproval":{},"materialsApproval":{}},"approved":true}
{"resultado":"Relleno del diseño rechazado","codigo":"23502","columna":"approved","tabla":"course_delivery_versions"}
Reproducción confirmada; no se modificaron migraciones ni bases remotas.
```

## Decisión solicitada y posteriormente autorizada

Precisar el tratamiento de claves ausentes antes de implementar. Una opción es
normalizar a `false` el resultado NULL con `COALESCE((expresión), false)` en
inserción y relleno. Mantiene verdadero exclusivamente cuando ambas aprobaciones
son objetos; requiere autorización porque cambia la expresión literal exigida.
Otra decisión posible sería exigir y verificar una precondición de datos, pero
no estaba establecida en el diseño inicial. Después de este informe el supervisor
autorizó `COALESCE((expresión), false)` tanto en el trigger como en el relleno y
actualizó el diseño. Esta autorización es la que usa la implementación.

## Pendientes y límites en el momento del bloqueo

Quedan 1.1–1.3, 2.1, 3.1–3.3 y 4.1–4.3. No se ejecutó
`npm run test:delivery-sql` ni las demás compuertas: todavía no hay implementación
para verificarlas. 4.4 y 4.5 siguen reservadas a aplicación e integración humanas.
No hubo migraciones existentes modificadas, SQL remoto, .env, proveedores,
despliegues, cambios de rama/worktree, commits ni pushes. El otro cambio OpenSpec
existente, `bounded-delivery-unit-concurrency`, se preservó sin modificaciones.

## Punto de control 1: implementación autorizada

### Archivos y motivos

- `supabase/migrations/20261228120000_retain_delivery_versions.sql`: migración
  nueva y transaccional. Añade `approved NOT NULL DEFAULT false` de forma
  repetible y rellena con el `COALESCE` autorizado. Reemplaza la función del
  trigger sin recrearlo; inserta OLD con `ON CONFLICT DO NOTHING` y poda solo
  versiones no aprobadas del mismo curso anteriores a la ventana de 20.
  Aplica la poda inicial desde el máximo de cada curso. No concede DELETE ni
  modifica RLS o permisos de tablas. Incluye propietario esperado `postgres`,
  efecto irreversible, autorización manual, idempotencia y reversión limitada.
- `scripts/test-delivery-version-retention.mjs`: ocho escenarios del diseño,
  con dos subpruebas de clasificación y cuatro de mutaciones en memoria. Usa
  la migración base real y las RPC reales como `service_role`, sin superusuario
  ni ownership del rol de aplicación. No usa .env ni conexiones remotas.
- `package.json`: añade explícitamente la suite nueva al final de
  `test:delivery-sql`, conservando las tres suites existentes.
- `tasks.md`: marca únicamente 1.1–1.3 y 3.1. Este informe registra evidencia
  parcial de 4.2; el cierre completo de documentación y compuertas sigue pendiente.

La migración completa está en el archivo indicado, lista para revisión. No se
modificaron migraciones existentes, mensaje de restauración, comprobaciones del
dominio, UI, RPC, agregado o `course_delivery_runs`.

### Cobertura de los ocho escenarios

1. Treinta llamadas a `save_course_delivery` conservan las revisiones históricas
   10–29: exactamente las veinte más recientes. La revisión actual es 30 y no es
   una fila histórica. La repetición conserva los OID del trigger y de la función.
2. La revisión aprobada 3 conserva documento y marca, además de las veinte
   recientes, aunque quede fuera de la ventana.
3. La reproducción inicial con `{}` se convirtió en una prueba de regresión.
   Diez documentos prueban `{}`, cada aprobación aislada, ambas `null`, objeto
   con contraparte `null`, arrays, strings y ambas como objetos. Se exige `false`
   para los ocho primeros y `true` para ambos objetos, incluso en modo síncrono:
   no se replica la validación de coherencia o modalidad de restauración.
   Cada caso se ejecuta mediante guardados reales con el trigger nuevo y,
   por separado, en historial creado por el trigger anterior antes del relleno.
   Se conservan los documentos y se comprueban NOT NULL y DEFAULT false.
4. El historial previo de dos cursos queda en 15–34 más la aprobada 3, y 5–24 más
   la aprobada 2, respectivamente. Reaplicar la migración conserva las mismas
   filas, documentos y marcas.
5. Guardar treinta veces un curso no altera las once versiones del otro curso,
   perteneciente a otra organización.
6. Se verifican SECURITY DEFINER, propietario `postgres`, `search_path = ''`,
   ausencia de DELETE para `service_role`, `anon` y `authenticated`, y ausencia
   de EXECUTE para los dos roles de navegador. Un DELETE directo como
   `service_role` es rechazado con 42501. El rol no es superusuario.
7. Guardar, reservar, reclamar y confirmar una unidad funcionan como
   `service_role`; actualizan documento y revisión y conservan las versiones
   anteriores. Una fila histórica previa no se sobrescribe por conflicto.
8. Cuatro variantes se aplican solo en memoria. La suite exige que falle la
   comprobación de comportamiento correspondiente con ERR_ASSERTION; no basta
   un error al aplicar el SQL. El caso invoker comprueba además la causa 42501.

La fixture de permisos concede EXECUTE a PUBLIC, anon y authenticated antes de
aplicar la migración, solo en PGlite. Es necesario para hacer significativa la
mutación sin REVOKE: la migración base ya revocaba esos privilegios y
CREATE OR REPLACE conserva las ACL. No se concedió DELETE ni se modificaron
permisos de tablas en esa preparación.

### Resultado de cada mutación

| Variante aplicada en memoria | Comprobación que debe fallar | Resultado |
| --- | --- | --- |
| Quitar NOT approved en ambas podas | Conservar la aprobada antigua y las veinte recientes | Detectada: falla ERR_ASSERTION al perder la revisión 3 |
| Quitar el filtro por curso en ambas podas | Mantener intacto el historial del segundo curso | Detectada: falla ERR_ASSERTION por pérdida de filas ajenas |
| SECURITY INVOKER en vez de DEFINER | Guardar dos veces sin conceder DELETE | Detectada: falla `doesNotReject`, con causa 42501 por permisos |
| Quitar REVOKE | Negar EXECUTE a los roles de navegador tras ACL previas permisivas | Detectada: falla ERR_ASSERTION al conservar EXECUTE |

Estas cuatro comprobaciones negativas son subpruebas que **pasan al detectar**
el fallo esperado. La suite completa sale 0. No se escribieron variantes en
`supabase/migrations/` ni se dejó una mutación en el archivo entregado.

### Comandos y procedencia de recuentos

| Comando desde la raíz | Salida | Resultado |
| --- | ---: | --- |
| `node --test scripts/test-delivery-version-retention.mjs` | 0 | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`; incluye los ocho escenarios y seis subpruebas |
| `npm run test:delivery-sql` | 0 | `ℹ tests 47`, `ℹ pass 47`, `ℹ fail 0`, `ℹ skipped 0`; un resumen conjunto de los cuatro archivos |
| `npm run test:course-sources` | 0 | Dos resúmenes: 127/127 del dominio y 35/35 del SQL documental; último resumen 35/35; suma de bloques 162 |
| `npm run db:migrations:check` | 0 | 247 archivos SQL; sin nuevas colisiones; huellas históricas intactas |
| `node --check scripts/test-delivery-version-retention.mjs` | 0 | Sintaxis válida |
| `git diff --check` | 0 | Sin errores de whitespace |

El recuento de 14 no significa catorce escenarios del diseño: Node incluye el
padre y sus subpruebas (8 + 2 de clasificación + 4 de mutaciones). Los 47 del
comando agregado incluyen esos 14, los 16 de la migración base, 12 de reintentos
coordinados y 5 de liberación de snapshots; no deben sumarse de nuevo a los 14.

Las suites existentes mantienen sus contratos de las migraciones históricas.
No se modificó ni se añadió una carga implícita de la migración nueva a esos
archivos: por ejemplo, la suite base verifica expresamente SECURITY INVOKER en
su estado histórico. La suite nueva carga base y retención de forma explícita
y comprueba el estado posterior y las RPC con la función DEFINER. Se ejecutó
también `test:course-sources`, incluido el SQL documental que lee
`course_delivery_versions`: ambos bloques pasaron, sin omisiones.

Procedencia de los recuentos en los logs locales bajo `.tmp/`:

| Log | Línea del total | Línea de aprobadas | Fallos y omitidas |
| --- | --- | --- | --- |
| retain-delivery-checkpoint-1-focused.log | 21: `ℹ tests 14` | 23: `ℹ pass 14` | 24: `ℹ fail 0`; 26: `ℹ skipped 0` |
| retain-delivery-checkpoint-1-delivery-sql.log | 58: `ℹ tests 47` | 60: `ℹ pass 47` | 61: `ℹ fail 0`; 63: `ℹ skipped 0` |
| retain-delivery-checkpoint-1-course-sources.log, dominio | 304: `ℹ tests 127` | 306: `ℹ pass 127` | 307: `ℹ fail 0`; 309: `ℹ skipped 0` |
| retain-delivery-checkpoint-1-course-sources.log, SQL | 347: `ℹ tests 35` | 349: `ℹ pass 35` | 350: `ℹ fail 0`; 352: `ℹ skipped 0` |

Los 162 de fuentes son **127 + 35**, no una cifra del último resumen del runner.
El control de migraciones no es un recuento de pruebas: su salida literal fue
`Control de migraciones aprobado (247 archivos SQL; colisiones históricas intactas).`
Log local: `.tmp/retain-delivery-checkpoint-1-migrations.log`.

### Riesgos y siguientes pasos

La aplicación remota sigue prohibida en este trabajo. Borrar versiones es
irreversible: la reversión de la función no recupera filas sin respaldo. PGlite
con un esquema mínimo no sustituye la validación del esquema desplegado, del
propietario real, un respaldo verificable o una medición del coste y volumen.
La retención por ventana sigue la premisa de revisiones consecutivas de las RPC.

No hay desviaciones nuevas: se incorporó exactamente el ajuste autorizado de
COALESCE y el escenario 3 ampliado. No se cambió la definición de aprobada ni
el límite de 20. Se detiene el trabajo en este punto de control: quedan 2.1,
3.2–3.3 y 4.1–4.3. 4.2 tiene esta evidencia parcial; 4.3 espera petición del
supervisor después del punto final. 4.4 y 4.5 permanecen sin marcar y reservadas
a aplicación manual e integración/archivo humanos.

## Continuación autorizada tras el punto de control 1

El supervisor reprodujo `test:delivery-sql` 47/47 y la suite de retención 14/14,
ambas con código 0, y aprobó el punto. Es evidencia aportada por el supervisor,
separada de las ejecuciones del agente registradas arriba.

El usuario informó que ya aplicó manualmente la migración. No se verificó ni se
modificó ningún entorno remoto desde este trabajo; el supervisor registrará su
evidencia de aplicación y medición en 4.4. El archivo aplicado no se edita. Su
SHA-256 al iniciar y después de estos cambios es:

```text
8370F0B728AB5C6147B4F67D09C86D691286D7DCE2917BF0F8FDB29A6D562C78
```

### Archivos de esta continuación

- `services/delivery-commands.ts`: sustituye únicamente el mensaje cuando la
  revisión no está disponible por el texto exacto del diseño. No cambia ninguna
  comprobación, filtro ni orden del flujo de restauración.
- `__tests__/delivery-restore.test.ts`: añade el escenario 9. Exige el mensaje
  completo, conserva filtros de curso/organización/revisión y comprueba que no se
  guarda. Las pruebas anteriores de permisos y coherencia permanecen intactas.
- `docs/operations/synchronous-hybrid-courses.md`: regla de retención, excepción
  SECURITY DEFINER del trigger, aplicación manual ya informada y carácter
  irreversible de la poda inicial y de las podas por guardado. La consulta
  publicada es de solo lectura y sirve antes y después de añadir `approved`.
  Se distingue la confirmación del usuario de un postflight remoto independiente.
- `scripts/test-delivery-version-retention.mjs`: añade una prueba que extrae y
  ejecuta la consulta exacta publicada, sin duplicarla en el test, dentro de
  transacciones `READ ONLY`. Se ejecuta como `service_role` contra PGlite antes
  y después de aplicar la retención en la base sintética.
- Este informe, la revisión adversarial y `tasks.md`: evidencia y cierre de las
  tareas autorizadas, manteniendo 4.4 y 4.5 sin marcar.

Los cambios previos de branding en `apps/web/src/config/app.ts`,
`docs/architecture/product-branding.md` y `openspec/changes/global-branding/`,
así como `bounded-delivery-unit-concurrency`, se preservaron sin modificaciones
del agente. No se creó otra migración porque no se detectó un defecto del SQL
aplicado durante la implementación del mensaje y la consulta.

### Medición sintética de la consulta publicada

La prueba usa dos cursos sintéticos, no el entorno aplicado. Ejecuta la consulta
antes de añadir la columna y después de aplicar la retención; ambas lecturas
se realizan en `BEGIN READ ONLY` y se cierran con `ROLLBACK`. Esto comprueba que
la consulta publicada funciona sin depender de la columna nueva y sin escrituras.

| Ámbito sintético | Versiones antes | Aprobadas antes | Bytes JSONB antes | Versiones después | Aprobadas después | Bytes JSONB después |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Curso 1 | 34 | 1 | 5087 | 21 | 1 | 3163 |
| Curso 2 | 24 | 1 | 3607 | 21 | 1 | 3163 |
| TOTAL | 58 | 2 | 8694 | 42 | 2 | 6326 |

Son tamaños de valores JSONB observados en PGlite, no una medición del disco ni
del ahorro remoto. No se reconstruye ni se supone una medición previa a la
aplicación manual si no se registró entonces. Los totales de filas, aprobadas y
bytes coinciden con la suma de ambos cursos, y ambas aprobadas se conservan.

### Compuertas finales y revisión

Las ocho compuertas exigidas terminaron con **salida 0**. Se ejecutaron desde la
raíz; los códigos de cada proceso están en `.tmp/retain-delivery-final-results.json`.
Los logs completos usan `.tmp/retain-delivery-final-` como prefijo.

| Comando | Salida | Resultado observado |
| --- | ---: | --- |
| `npm run test:delivery-sql` | 0 | `ℹ tests 48`, `ℹ pass 48`, `ℹ fail 0`, `ℹ skipped 0` |
| `npm run test:course-delivery` | 0 | `ℹ tests 359`, `ℹ pass 359`, `ℹ fail 0`, `ℹ skipped 0` |
| `npm run test:security-boundaries` | 0 | 20 bloques de resumen, todos sin fallos ni omisiones; último bloque 31/31 |
| `npm run lint` | 0 | 0 errores, 542 warnings existentes, 0 diferencias con baseline |
| `npm run typecheck` | 0 | Sin diagnósticos de tipos |
| `npm run openspec:validate` | 0 | 108 elementos aprobados, 0 fallidos; incluye retain-delivery-versions |
| `npm run docs:check` | 0 | 786 documentos verificados |
| `git diff --check` | 0 | Sin errores de whitespace |

El incremento de 47 a 48 en SQL corresponde únicamente al nuevo caso de la
consulta operativa. Se conservan los ocho escenarios y las mutaciones aprobadas.
El incremento de 358 a 359 en dominio corresponde al escenario 9 de restauración.
No se eliminaron pruebas ni se debilitaron sus aserciones o los verificadores.

Procedencia exacta en los logs finales; `tests` y `pass` pertenecen al mismo
bloque. No se toma el último bloque de seguridad como un total de todo el comando:

| Log bajo `.tmp/` | Bloque | Línea `tests` | Línea `pass` |
| --- | --- | --- | --- |
| retain-delivery-final-test-delivery-sql.log | Cuatro archivos SQL juntos | 60: `ℹ tests 48` | 62: `ℹ pass 48` |
| retain-delivery-final-test-course-delivery.log | Dominio course-delivery | 583: `ℹ tests 359` | 585: `ℹ pass 359` |
| retain-delivery-final-test-security-boundaries.log | external-media-import-policy | 11: `ℹ tests 2` | 13: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | artlist-types | 21: `ℹ tests 2` | 23: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | google-picker-runtime | 30: `ℹ tests 1` | 32: `ℹ pass 1` |
| retain-delivery-final-test-security-boundaries.log | provider-json-contracts | 42: `ℹ tests 4` | 44: `ℹ pass 4` |
| retain-delivery-final-test-security-boundaries.log | assembly-branding-upload | 56: `ℹ tests 6` | 58: `ℹ pass 6` |
| retain-delivery-final-test-security-boundaries.log | bundle-agent-route-contract | 68: `ℹ tests 4` | 70: `ℹ pass 4` |
| retain-delivery-final-test-security-boundaries.log | material-assets-contract | 79: `ℹ tests 3` | 81: `ℹ pass 3` |
| retain-delivery-final-test-security-boundaries.log | scorm-parser-security | 89: `ℹ tests 2` | 91: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | scorm-job-contracts | 102: `ℹ tests 5` | 104: `ℹ pass 5` |
| retain-delivery-final-test-security-boundaries.log | publication-outbox | 113: `ℹ tests 3` | 115: `ℹ pass 3` |
| retain-delivery-final-test-security-boundaries.log | background-payload-signature | 124: `ℹ tests 3` | 126: `ℹ pass 3` |
| retain-delivery-final-test-security-boundaries.log | background-request-environment | 142: `ℹ tests 10` | 144: `ℹ pass 10` |
| retain-delivery-final-test-security-boundaries.log | outbound-http | 163: `ℹ tests 13` | 165: `ℹ pass 13` |
| retain-delivery-final-test-security-boundaries.log | tenant-lookup-retry | 177: `ℹ tests 6` | 179: `ℹ pass 6` |
| retain-delivery-final-test-security-boundaries.log | video-metadata.service | 187: `ℹ tests 2` | 189: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | api-contract | 200: `ℹ tests 5` | 202: `ℹ pass 5` |
| retain-delivery-final-test-security-boundaries.log | external-import-concurrency | 212: `ℹ tests 4` | 214: `ℹ pass 4` |
| retain-delivery-final-test-security-boundaries.log | external-import-error | 222: `ℹ tests 2` | 224: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | operational-logger | 232: `ℹ tests 2` | 234: `ℹ pass 2` |
| retain-delivery-final-test-security-boundaries.log | privileged-background-inventory | 273: `ℹ tests 31` | 275: `ℹ pass 31` |

### Revisión adversarial 4.3

Informe: [adversarial-review.md](adversarial-review.md). Resultado: **sin hallazgos
bloqueantes** sobre conservación de versiones restaurables, aislamiento entre
cursos, privilegios y coste por guardado. La hizo el agente implementador; no es
una revisión independiente ni un postflight del entorno aplicado.

El comando local `node .tmp/retain-delivery-review.mjs` terminó con salida 0.
Verificó el SHA-256 del archivo aplicado, la igualdad de todo el servicio salvo
el mensaje y el índice/plan de la poda en PGlite. El EXPLAIN sin ANALYZE mostró
`Index Scan` sobre `course_delivery_versions_pkey`, condiciones de curso/revisión
y filtro `NOT approved`. No ejecutó el DELETE del EXPLAIN ni midió latencia real.
El crecimiento ilimitado de aprobadas y el coste de recorrerlas quedan explícitos
en la guía operativa y el informe, sin promesa de coste constante.

### Estado al detenerse

Se completaron 2.1, 3.2–3.3, 4.1–4.3. La tarea **4.4 permanece sin marcar**, a
cargo del supervisor para registrar la aplicación y su evidencia. **4.5 sigue
sin marcar**: no se archiva ni integra el cambio. No hubo commits, pushes,
despliegues, proveedores reales ni SQL remoto ejecutados por el agente.

La documentación declara la aplicación manual informada y la poda inicial
irreversible; no afirma una medición remota, ahorro de disco o validación del
propietario real que no se haya observado. No se modificó ninguna migración
aplicada. Los cambios ajenos se preservaron. La recuperación de filas podadas
requeriría un respaldo verificable y no la mera reversión de la función.

Tras cerrar los informes se repitieron `docs:check` (786 documentos) y
`git diff --check`, ambos con salida 0. Se volvió a verificar el SHA-256 de la
migración aplicada y coincide exactamente con el inicial. Logs locales:
`.tmp/retain-delivery-final-docs-after-review.log` y
`.tmp/retain-delivery-final-diff-after-review.log`.

## Aplicación manual y postflight (tarea 4.4, supervisor)

El usuario aplicó la migración manualmente en la instancia de Architect el
2026-12-28, antes de la revisión del punto de control 1. No se informó medición
ni respaldo previos: el estado anterior del historial no puede reconstruirse y
no se registran cifras de «antes». El usuario ejecutó el 2026-12-29 las consultas
de solo lectura del supervisor y entregó estos resultados:

| Comprobación | Resultado observado |
|---|---|
| `pg_proc` de `preserve_course_delivery_version` | `prosecdef = true`, `proconfig = {search_path=""}`, propietario `postgres` |
| Permisos de ejecución de la función | No se entregó el resultado; queda sin evidencia remota |
| Permisos de tabla de `course_delivery_versions` | `postgres` y `service_role`: SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES y TRIGGER; sin filas para `anon` ni `authenticated` |
| Medición posterior | 136 versiones, 8 aprobadas, 12 cursos, máximo 18 no aprobadas por curso, 5088 kB de tamaño total de la relación |

La retención se cumple: ningún curso supera 20 versiones no aprobadas.

**Hallazgo previo, fuera del alcance del cambio.** La premisa del diseño
(«`service_role` solo tiene SELECT e INSERT») es cierta para la migración base,
pero no para el entorno aplicado: `service_role` ya tenía UPDATE, DELETE y
TRUNCATE sobre el historial. Ninguna migración versionada lo concede; el origen
probable son los privilegios por defecto de Supabase sobre el esquema `public`.
PGlite no reproduce esos privilegios, por eso las pruebas locales lo
comprobaron como ausente. La función SECURITY DEFINER sigue siendo el mecanismo
de poda y este cambio no amplía ningún permiso. Revocar los privilegios
sobrantes de `service_role`, aquí y en las demás tablas de impartición, requiere
un cambio propio, revisado y autorizado.
