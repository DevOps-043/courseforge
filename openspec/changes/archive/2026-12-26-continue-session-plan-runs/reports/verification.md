# Verificación de continue-session-plan-runs

## Punto de control 1

Estado: completadas 1.1–1.4 y 3.1–3.2. Implementación detenida para revisión,
antes de cambiar el panel. Evidencia local del 26 de diciembre de 2026.

Se releyeron `implementation-prompt.md` y `design.md` corregidos. Se aplica la
aclaración del supervisor: sin `activeUnit`, `PAUSED` se conserva; con
`activeUnit` y sin pendientes, pasa a `FAILED`. No quedan contradicciones
abiertas sobre esa regla.

### Archivos y motivos

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`:
  `remaining` limita PLAN y MATERIALS; `retryable` sigue limitando solo MATERIALS.
  PLAN persiste el estado de inicio y los errores por unidad, continúa tras fallos
  recuperables y detiene el lote según la clasificación existente. El reencolado
  comparte las guardas existentes y registra `ejecucion_reencolada` únicamente
  cuando el update encontró la reserva. PLAN mantiene su cierre directo;
  AGENDA conserva el comportamiento anterior y queda excluida explícitamente.
- `apps/web/src/domains/course-delivery/__tests__/delivery-generation.test.ts`:
  se añaden 21 pruebas con reloj y proveedor simulados. Cubren los ocho escenarios,
  ambos casos del escenario 7, generación/validación/respaldo recuperables,
  fallos que detienen el lote, las guardas del update y dos pruebas del handler
  real con el worker real de PLAN (redespacho y cancelación sin redespacho).
  También cubren que una sesión fallida no vuelve a intentarse en la siguiente
  invocación y que reanudar sin `remaining` puede recuperarla.
- La prueba existente «worker conserva unidades guardadas y reanuda solo
  pendientes…» se conserva con las mismas expectativas de resultado. Su doble
  devuelve ahora el ID al persistir unidades; se añaden aserciones del error,
  `generating` y ausencia de `retryable` en PLAN.
- `apps/web/src/domains/course-delivery/__tests__/delivery-plan-generation.test.ts`:
  el doble existente incorpora `maybeSingle()` para admitir la persistencia de
  unidades de PLAN. No cambian las expectativas de las cinco pruebas híbridas
  ni la prueba de agenda.
- `tasks.md`: solo se marcan 1.1–1.4 y 3.1–3.2.

El handler `course-delivery-background.ts` no requiere cambios: su rama QUEUED
ya redespacha independientemente de la operación. Las pruebas nuevas ejecutan
esa rama con una ejecución PLAN que agota el presupuesto.

### Comandos ejecutados desde la raíz

Las salidas completas se conservaron en `.tmp/`; la redirección de salida no
cambia el script ni omite pruebas. Se capturó `$LASTEXITCODE` después de npm.

| Comando | Ejecución | Salida | Aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | 1 | 1 | 269 de 276 | 7 | 0 | `.tmp/continue-session-plan-runs-test.log` |
| `npm run test:course-delivery` | 2 | 1 | 276 de 277 | 1 | 0 | `.tmp/continue-session-plan-runs-test-2.log` |
| `npm run test:course-delivery` | 3 | 0 | 277 de 277 | 0 | 0 | `.tmp/continue-session-plan-runs-test-3.log` |
| `git diff --check` | Revisión del diff de código | 0 | No aplica | No aplica | No aplica | Sin salida |

La primera ejecución detectó cinco fallos del doble de planes híbridos por falta
de `maybeSingle()` y dos imports no simulados del cargador del handler. Se
corrigieron los dobles, conservando las aserciones. Antes de la segunda ejecución
se añadió la prueba de fallo y redespacho encadenados, de ahí el total de 277.
La segunda ejecución detectó una comparación entre objetos de contextos VM
distintos; el doble de despacho ahora clona el payload con `structuredClone`
antes de compararlo. Se mantiene `deepEqual` estricto.

Salida final resumida:

```text
tests 277
suites 0
pass 277
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 20771.4061
```

### Desviaciones, límites y pendientes

Sin desviaciones funcionales del diseño corregido. Las pruebas del job se
añadieron en `delivery-generation.test.ts` para reutilizar el doble de datos y
ejecutar el worker real, en lugar de limitarse a un resultado QUEUED simulado.
La suite existente de `generation-failure.test.ts` también se ejecutó completa.
Las pruebas existentes de MATERIALS y AGENDA aprobaron.

No se modificaron SQL, RPC, límites ni contrato HTTP. No se usaron proveedores
reales, SQL remoto, despliegues, ramas, worktrees, commits ni pushes.

Quedan pendientes 2.1, 3.3–3.4 y 4.1–4.2. La verificación SQL, lint, tipos globales,
grafo, OpenSpec y enlaces se reservan para el cierre solicitado; compilar las
pruebas del dominio no sustituye esas compuertas. La regresión sembrada aún no
se ejecutó porque corresponde al segundo punto de control. 4.3 y 4.4 permanecen
sin completar y fuera del alcance de implementación autorizado en este prompt.

## Punto de control 2

Estado: completadas 2.1 y 3.3–3.4. Trabajo detenido para revisión antes de 4.1–4.2.
La evidencia siguiente complementa el primer punto de control.

### Archivos y motivos

- `apps/web/src/domains/course-delivery/components/DeliveryStagePanel.tsx`:
  se añaden siete líneas para mostrar en la etapa 3 la lista de unidades de PLAN,
  sus títulos, los cuatro estados y los errores. No se muestran intentos ni
  reintentos individuales. El botón existente «Reanudar pendientes» se conserva.
  La lista de MATERIALS permanece intacta: se comparó su bloque con HEAD y el
  resultado fue `True`.
- `apps/web/src/domains/course-delivery/__tests__/delivery-stage-panel.test.ts`:
  tres pruebas renderizan el componente real con React y jsdom, siguiendo el
  patrón de montaje, `act` y limpieza de `use-course-delivery.test.ts`. Se simulan
  los editores y flujos externos, sin cambiar el cargador compartido. Se verifican:
  los cuatro estados y el diagnóstico, ausencia de contador y reintento individual,
  desaparición de «Generando…» al pausar y despacho RESUME al pulsar el botón;
  visibilidad exclusiva de la lista de PLAN en su etapa; y conservación de
  intentos, error y acción RETRY_UNIT de MATERIALS en la etapa 5.
- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`:
  se modificó temporalmente solo la guarda del catch por unidad para sembrar la
  regresión. El archivo fue restaurado a sus bytes anteriores al ensayo; su hash
  SHA-256 coincide con el previo. No quedan cambios de este ensayo en la fuente.
- `tasks.md`: se marcan 2.1, 3.3 y 3.4; 4.1–4.4 siguen pendientes.
- Este informe registra también las ejecuciones fallidas, la restauración y la
  suite completa posterior.

### Comandos y resultados

Todos los comandos npm se ejecutaron desde la raíz y compilaron y ejecutaron la
suite completa, sin filtros ni omisiones. Se capturó `$LASTEXITCODE` tras cada
ejecución.

| Comando | Estado del código | Código de salida | Aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | Primer montaje del panel | 1 | 277 de 280 | 3 | 0 | `.tmp/continue-session-plan-runs-panel.log` |
| `npm run test:course-delivery` | Panel con doble CSS corregido | 0 | 280 de 280 | 0 | 0 | `.tmp/continue-session-plan-runs-panel-2.log` |
| `npm run test:course-delivery` | Regresión sembrada en PLAN | 1, esperado | 270 de 280 | 10 | 0 | `.tmp/continue-session-plan-runs-regression.log` |
| `npm run test:course-delivery` | Fuente restaurada | 0 | 280 de 280 | 0 | 0 | `.tmp/continue-session-plan-runs-restored.log` |
| `git diff --check` | Código restaurado | 0 | No aplica | No aplica | No aplica | Sin salida |
| Comparación del bloque JSX de MATERIALS con `git show HEAD:apps/web/src/domains/course-delivery/components/DeliveryStagePanel.tsx` | Código restaurado | 0 | No aplica | No aplica | No aplica | `Bloque de MATERIALS idéntico a HEAD: True` |

Los tres fallos del primer montaje fueron `TypeError: Cannot read properties of
undefined (reading 'panel')`: el doble del módulo CSS no exponía `default`, que
espera el cargador de fuentes. Se corrigió exclusivamente el doble; las aserciones
se conservaron. Las 277 pruebas anteriores aprobaron también en esa ejecución.

### Ensayo de regresión 3.4

Se sustituyó temporalmente la guarda del catch por unidad:

```ts
// Guarda implementada:
if (run.operation === "AGENDA") throw failure;
// Regresión sembrada:
if (run.operation !== "MATERIALS") throw failure;
```

Con esa regresión, PLAN vuelve a abortar el lote sin registrar el error por unidad.
La suite devolvió 1 con diez pruebas fallidas. Entre ellas:

- «PLAN redespacha solo la tercera sesión si la segunda falló antes de agotar el presupuesto».
- «PLAN continúa tras fallo recuperable de generación en la segunda sesión».
- «PLAN continúa tras fallo recuperable de validación en la segunda sesión».
- «PLAN continúa tras fallo recuperable de respaldo en la segunda sesión».

La restauración se ejecutó en un bloque `finally`, escribiendo el arreglo de bytes
original y comprobando su hash. El registro
`.tmp/continue-session-plan-runs-regression-restore.log` contiene:

```text
Fuente restaurada byte por byte: True
```

Después se recompiló y ejecutó de nuevo la suite completa sobre la fuente
restaurada, para reemplazar también las salidas compiladas del ensayo:

```text
tests 280
suites 0
pass 280
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 22876.3264
```

### Desviaciones, límites y pendientes

Sin desviaciones del diseño. El renderizado se verificó mediante DOM en jsdom;
no se realizó una revisión visual en navegador del producto ni de responsive.
No se ejecutaron proveedores reales ni operaciones remotas.

Quedan pendientes 4.1 y 4.2: documentación operativa y las compuertas finales
SQL, lint, tipos globales, grafo, OpenSpec y enlaces. 4.3 y 4.4 permanecen fuera
del alcance de implementación autorizado. Se espera revisión en este segundo
punto de control antes de continuar.

## Punto de control final

Estado: completadas 4.1 y 4.2. Las siete compuertas requeridas aprobaron; el cambio
queda en el checkout para revisión, sin commit ni push. Los resultados de los
puntos anteriores se conservan como historial, incluidos los fallos de dobles y
la regresión sembrada y revertida.

### Archivos y motivos de esta etapa

- `docs/operations/synchronous-hybrid-courses.md`: se añade un párrafo sobre la
  continuación automática de PLAN, los estados por sesión, las sesiones fallidas
  y la recuperación mediante «Reanudar pendientes». Se corrige también la frase
  de límites que todavía decía que PLAN siempre se pausaba por presupuesto. La
  guía describe la pausa sin unidad procesada y los fallos que detienen el lote.
- `tasks.md`: se marcan 4.1 y 4.2. 4.3 y 4.4 permanecen sin completar.
- `reports/verification.md`: se añaden los resultados de todas las compuertas y
  los límites de la entrega local. No se modificó código en esta etapa.

### Compuertas ejecutadas desde la raíz

Todos los scripts solicitados existen con los nombres indicados; no se usaron
equivalentes ni se omitieron suites. Cada ejecución redirigió su salida completa
al archivo local indicado y devolvió el `$LASTEXITCODE` capturado tras npm.

| Comando | Código de salida | Pruebas o elementos aprobados | Fallidos | Registro local |
| --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | 0 | 280 pruebas | 0 | `.tmp/continue-session-plan-runs-final-course-delivery.log` |
| `npm run test:delivery-sql` | 0 | 33 pruebas | 0 | `.tmp/continue-session-plan-runs-final-delivery-sql.log` |
| `npm run lint` | 0 | No aplica: 0 errores y 0 diferencias con baseline | 0 errores | `.tmp/continue-session-plan-runs-final-lint.log` |
| `npm run typecheck` | 0 | No aplica: comprobación global de tipos web | 0 errores | `.tmp/continue-session-plan-runs-final-typecheck.log` |
| `npm run architecture:cycles` | 0 | No aplica: 2599 módulos y 10482 aristas | 0 ciclos y 0 referencias sin resolver | `.tmp/continue-session-plan-runs-final-cycles.log` |
| `npm run openspec:validate` | 0 | 107 elementos OpenSpec, no pruebas | 0 | `.tmp/continue-session-plan-runs-final-openspec.log` |
| `npm run docs:check` | 0 | 739 documentos, no pruebas | 0 enlaces rechazados | `.tmp/continue-session-plan-runs-final-docs.log` |
| `npm run docs:check` después de actualizar tareas y evidencia | 0 | 739 documentos, no pruebas | 0 enlaces rechazados | `.tmp/continue-session-plan-runs-final-docs-close.log` |
| `git diff --check` | 0 | No aplica | 0 errores de whitespace | Sin errores |

Resúmenes de las suites finales:

```text
test:course-delivery
tests 280
pass 280
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 58087.0995

test:delivery-sql
tests 33
pass 33
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 31997.9416
```

Lint detectó 542 warnings con 0 diferencias respecto del baseline existente. No
se modificó el baseline ni se debilitaron reglas. Su diagnóstico completo queda
en `apps/web/.tmp/lint/latest.json`. Typecheck terminó sin diagnósticos. El grafo
clasificó dos referencias de bundler justificadas (`server-only` y `tailwindcss`)
y dejó su reporte en `.tmp/module-graph/latest.json`. OpenSpec validó también
`change/continue-session-plan-runs` dentro de los 107 elementos.

### Revisión del alcance y límites

El diff final conserva los cambios del servicio, panel y pruebas ya revisados
en los puntos de control anteriores, más la guía operativa y la evidencia. La
regresión sembrada permanece revertida; la suite final se recompiló y ejecutó
con la guarda correcta. Se preservaron los documentos OpenSpec suministrados
por el supervisor, que ya estaban sin seguimiento al comenzar.

Sin nuevas desviaciones ni bloqueos en las compuertas solicitadas. No se
modificaron migraciones, SQL, RPC, permisos, contrato HTTP, `DELIVERY_LIMITS`,
cola de reintentos ni otros dominios. Las pruebas SQL usaron PGlite local; no
se ejecutaron proveedores reales, SQL remoto, despliegues ni publicaciones.
No se leyeron ni modificaron archivos de secretos o configuración local.

La evidencia acredita la validación local solicitada. No se ejecutaron build,
compliance, audit, CI ni `verify:pr`; las compuertas de esta entrega son las siete
indicadas en 4.2. El renderizado se comprobó con jsdom, sin revisión visual del
producto en navegador ni responsive. Los 542 warnings del baseline continúan
como deuda existente.

Pendientes fuera de esta implementación: 4.3, revisión adversarial; 4.4, archivo
del cambio después de integrarlo. No se realizó integración ni se creó commit,
push, rama o worktree. Trabajo detenido en el punto de control final para revisión.

## Revisión adversarial 4.3

Esta sección conserva la evidencia de la revisión inicial. Estado actualizado
tras la decisión del supervisor: **RA-01 corregido; RA-02 aceptado con mitigación
operativa; RA-03 aceptado como heredado y fuera de alcance**. La comprobación de
la corrección y la nueva ronda de compuertas se registran al final del informe.

Revisión completada por el mismo agente que implementó el cambio: no acredita
independencia. Se aplicó `ai-specs/skills/adversarial-review/SKILL.md`. El objetivo
fue refutar las afirmaciones de continuación segura y conservación del estado,
sin corregir código de producto durante esta revisión.

**Resultado inicial: un defecto de diagnóstico confirmado (RA-01), un riesgo de rollback
previsto por el diseño y reproducido (RA-02), y una limitación heredada de la
respuesta de cierre (RA-03).** Las compuertas verdes anteriores no cierran estos
puntos. Se recomienda resolver RA-01 antes de integrar y decidir explícitamente
la operación de rollback de RA-02. La tarea 4.3 está completa como revisión;
los hallazgos no se marcaron como corregidos.

### RA-01 — P2: se pierde last_error entre invocaciones de PLAN — corregido

- Evidencia: `delivery-generation.ts:304` inicializa `diagnostic` a null en cada
  invocación; `:428` borra `last_error` al reencolar. Si la siguiente invocación
  guarda las restantes sin nuevos errores, `:412` marca FAILED porque queda una
  unidad fallida, pero `:420` y `:446` cierran con `last_error = null`.
- Reproducción con el worker real y datos simulados: sesión 1 guardada, sesión 2
  con timeout, presupuesto agotado, QUEUED con `remaining = [sesión 3]`; la
  siguiente invocación guarda la sesión 3 y termina FAILED, con el error de la 2
  conservado en `units[1].error`, pero sin diagnóstico de ejecución.
- Impacto: incumple la regla de `design.md:59` («last_error toma el diagnóstico
  de la última sesión fallida»). Quienes consulten el resumen del run no reciben
  el motivo. El panel nuevo conserva el detalle por sesión; no se constató
  pérdida de contenido ni repetición de la sesión fallida por este defecto.
- Brecha de cobertura: la prueba encadenada en
  `delivery-generation.test.ts:234–253` comprueba FAILED y el error de unidad,
  pero no `last_error` tras la segunda invocación.
- Seguimiento: se implementó la corrección solicitada por el supervisor después
  de esta revisión, con pruebas del cierre tras redespacho y de PAUSED a FAILED.
  La evidencia inicial anterior documenta el defecto antes de corregirlo.

### RA-02 — P2, riesgo de diseño: rollback con PLAN en QUEUED reintenta fallidas — aceptado

- Se ejecutó localmente el servicio anterior obtenido con `git show` de la
  revisión `f6751269d9db6bee0451c7e63ba8a5b9f2bd9fd2` (HEAD al iniciar la revisión),
  sin cambiar el checkout ni reemplazar la fuente actual.
- Entrada: sesión 1 lista, sesión 2 con error, sesión 3 pendiente y un despacho
  ya emitido cuyo `remaining` solo contiene la 3. El worker anterior genera la 2
  y la 3 y termina COMPLETED: ignora `remaining` para PLAN.
- Impacto: tras volver al código anterior, una sesión fallida puede consumir
  llamadas adicionales sin una nueva pulsación de la persona. Esto ya está
  descrito como compatibilidad en `design.md:101–106`; no es una nueva
  discrepancia de implementación. «No perder datos» no equivale a conservar la
  política nueva de gasto y reintentos durante rollback.
- Mitigación operativa aceptada por el supervisor y añadida al diseño: antes de
  revertir, cancelar o dejar terminar las ejecuciones PLAN en QUEUED o RUNNING.
  No se ejecutó rollback, cancelación ni operación remota real.

### RA-03 — P3, heredado: la respuesta de cierre puede diferir de la fila cancelada — aceptado

- Evidencia: el cierre directo en `delivery-generation.ts:443–449` filtra token y
  RUNNING, pero no comprueba si encontró una fila; devuelve el estado local.
  Este cierre ya existía antes del cambio y el diseño exige conservarlo para PLAN.
- La sonda de edición durante generación modifica la revisión y cancela la
  reserva antes del commit. No se sobrescribe el documento ni se inicia otra
  sesión; la fila queda CANCELLED, mientras `executeDeliveryRun` devuelve FAILED.
- Impacto acotado: el handler puede responder 503 y registrar fallo aunque el
  motivo efectivo sea la cancelación concurrente. No se demostró escritura
  obsoleta. El supervisor lo aceptó como heredado y fuera de alcance; una mejora
  del contrato de cierre queda para un cambio posterior.

### Comprobaciones adversariales sin hallazgo nuevo

| Superficie | Evidencia obtenida | Límite de la evidencia |
| --- | --- | --- |
| Cadena de redespacho | 24 sesiones, presupuesto para una por invocación: 24 invocaciones, 24 IDs únicos y COMPLETED al final | Worker real y doble de datos; no son 24 funciones desplegadas |
| Duplicados | Dos invocaciones solapadas: QUEUED y NOT_CLAIMED; se genera una sola sesión | Claim simulado; el claim atómico real también se cubre en la suite SQL local |
| Cancelación tras reencolar | Cancelar antes del siguiente claim produce NOT_CLAIMED y ninguna llamada adicional al generador | Una llamada ya iniciada no se aborta por este control |
| Guardado concurrente | La edición y cancelación simuladas conservan el documento externo y detienen las siguientes sesiones; la suite SQL bloquea commit tardío tras edición | No se ejecutó integración distribuida entre worker y PostgreSQL |
| Lease vencido | Antes del update a QUEUED devuelve NOT_CLAIMED, conserva la primera sesión guardada y no inicia otra invocación | La fila puede seguir RUNNING vencida; RESUME la recupera según `delivery-api.ts:158–164` |
| Habilitación retirada | Tras guardar una sesión, desactivar la habilitación produce PAUSED sin reencolar | Se simuló el flag; no se modificó configuración local |
| Identidad y tenant | `delivery-access.ts:10–19` valida rol y ownership; reserva y comandos usan organización del servidor; reencolado filtra id, tenant, artefacto, token, revisión y lease | Revisión estática más pruebas SQL locales; no se consultó producción |
| Despacho firmado | Handler conserva `parseVerifiedBackgroundBody`; el cliente firma cada despacho y el guard consume nonce antes de ejecutar | Revisión de la integración existente; las sondas no prueban la infraestructura remota |
| Gasto normal | La continuación usa unidades de la reserva, conserva las listas para remaining y evita fallidas anteriores en código nuevo | Incluye las correcciones internas ya existentes; no certifica coste real de proveedor |

### Sondas reproducibles y comandos ejecutados

Se añadió [adversarial-probes.cjs](adversarial-probes.cjs) como evidencia de revisión,
fuera del código y de las suites de producto. Reutiliza únicamente el doble
`prepararPlanes` de las pruebas revisadas y carga el servicio compilado real. La
sonda de rollback transpila en memoria la revisión anterior fijada; no hace
checkout ni escribe fuentes. Requiere primero compilar con la suite del dominio:

```powershell
npm run test:course-delivery
node --test openspec/changes/continue-session-plan-runs/reports/adversarial-probes.cjs
```

En la revisión inicial, las sondas de RA-01, RA-02 y RA-03 afirmaban el
comportamiento observado para reproducirlo. La sonda de RA-01 ahora exige el
diagnóstico conservado, y las pruebas del dominio cubren su corrección. Las
sondas de RA-02 y RA-03 siguen reproduciendo riesgos aceptados: que aprueben no
significa que esos comportamientos hayan cambiado.

| Comando | Código de salida | Aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | 0 | 280 | 0 | 0 | `.tmp/continue-session-plan-runs-review-domain.log` |
| `npm run test:delivery-sql` | 0 | 33 | 0 | 0 | `.tmp/continue-session-plan-runs-review-sql.log` |
| `node --test openspec/changes/continue-session-plan-runs/reports/adversarial-probes.cjs`, primer montaje | 1 | 0 | 8 | 0 | `.tmp/continue-session-plan-runs-adversarial-probes.log` |
| Mismo comando, corregida la importación del doble | 0 | 8 | 0 | 0 | `.tmp/continue-session-plan-runs-adversarial-probes-2.log` |
| Mismo comando, revisión de rollback fijada por hash | 0 | 8 | 0 | 0 | `.tmp/continue-session-plan-runs-adversarial-probes-3.log` |
| `npm run docs:check` | 0 | 739 documentos, no pruebas | 0 enlaces rechazados | No aplica | `.tmp/continue-session-plan-runs-review-docs.log` |
| `npm run openspec:validate` | 0 | 107 elementos, no pruebas | 0 | No aplica | `.tmp/continue-session-plan-runs-review-openspec.log` |
| `git diff --check` | 0 | No aplica | No aplica | No aplica | Sin errores de whitespace |

El primer montaje de sondas falló por `ReferenceError: assert is not defined` al
extraer el doble; se añadió su importación. No fue un fallo del producto y no se
modificaron aserciones para omitir escenarios. La tercera ejecución dejó
`tests 8`, `pass 8`, `fail 0`, `cancelled 0`, `skipped 0` y `todo 0`.

### Estado al terminar la revisión inicial (histórico)

Se marcó 4.3 como revisión realizada con hallazgos abiertos. El estado de las
compuertas de 4.2 se conserva como evidencia histórica, sin afirmar que detectan
RA-01. No se repitieron lint, tipos ni grafo: no cambió código de producto en esta
etapa. Se añaden solo las sondas, este informe y la marca de tarea.

Al terminar la revisión inicial quedaban RA-01 por corregir, RA-02 por decidir operativamente y la limitación
heredada RA-03 documentada para seguimiento. 4.4 permanece sin completar. No se
archivó el cambio, ni se hizo commit, push, despliegue, migración o llamada a
proveedores reales. Trabajo detenido para revisión de estos resultados.

## Cierre de RA-01 tras revisión del supervisor

Estado actual: **RA-01 corregido y verificado**. **RA-02 aceptado** con mitigación
operativa en el diseño; **RA-03 aceptado**, heredado y fuera de alcance. La
aprobación del supervisor del job, panel y pruebas anteriores se conserva; esta
etapa modifica únicamente el cierre de diagnóstico de PLAN y sus pruebas y
documentos asociados. No quedan hallazgos abiertos que deban corregirse en este
alcance según la decisión del supervisor. 4.4 sigue sin completar.

### Cambios y cobertura

- `delivery-generation.ts:446–449`: el update de cierre calcula `last_error`
  cuando PLAN ya tiene su estado definitivo. Para FAILED se aplica, por orden:
  `diagnostic?.message`, el error de la última unidad no lista con error en
  `run.units` y «Revisa las sesiones con errores.». Para otros estados conserva
  `lastError`. La condición limita el cambio a PLAN; el cierre de MATERIALS y
  el comportamiento de AGENDA se conservan.
- `delivery-generation.test.ts:234–255`: la prueba encadenada ahora exige que
  `last_error` coincida con el error de la sesión fallida tras la segunda
  invocación, además de comprobar la conservación de unidades y contenidos.
- `delivery-generation.test.ts:358–370`: dos escenarios nuevos procesan una
  sesión restante, agotan el presupuesto y cierran PAUSED con unidad procesada
  y sin pendientes como FAILED, sin diagnóstico propio de la invocación. Se
  comprueban el error de sesión conservado y, cuando no existe, el mensaje
  genérico. Ambos rechazan explícitamente el mensaje de pausa. Las pruebas
  existentes siguen cubriendo los diagnósticos de la invocación y la pausa sin
  unidad procesada.
- `design.md`: la regla de diagnóstico explicita los tres niveles de prioridad
  y su cálculo tras resolver el estado final. En compatibilidad y rollback se
  añade la mitigación aceptada para RA-02: **antes de revertir, cancelar o dejar
  terminar las ejecuciones PLAN en QUEUED o RUNNING**.
- `adversarial-probes.cjs`: la sonda de RA-01 ahora exige el diagnóstico
  conservado; ya no reproduce el valor null anterior. Las sondas de RA-02 y
  RA-03 siguen registrando los riesgos aceptados y no suponen que se corrigieron.
- Este informe conserva los resultados históricos de la revisión inicial y
  distingue su estado del cierre actual solicitado por el supervisor.

### Regresión sembrada y revertida

Tras aprobar la suite con la corrección, se sustituyó temporalmente solo la
expresión del update de cierre por `last_error: lastError`. No se cambiaron las
pruebas durante el ensayo. La suite completa detectó **tres fallos**:

1. La continuación encadenada esperaba el error de sesión y recibió null.
2. El cierre PAUSED a FAILED con error de sesión recibió el mensaje de pausa.
3. El mismo cierre sin error de sesión esperaba el mensaje genérico y recibió
   el mensaje de pausa.

El comando devolvió 1, con 279 pruebas aprobadas de 282 y ninguna omitida. Un
bloque `finally` restauró los bytes originales del servicio y comprobó su hash
SHA-256. El registro `.tmp/continue-session-plan-runs-ra01-restore.log` contiene:

```text
Fuente RA-01 restaurada byte por byte: True
```

Después se recompiló y ejecutó la suite completa sobre la fuente restaurada:
282 aprobadas y cero fallos. Las salidas compiladas también quedaron restauradas
por esa compilación antes de ejecutar las ocho sondas.

### Comandos y resultados reales

Todos los comandos se ejecutaron desde la raíz, con salida completa en los
archivos indicados. Se capturó `$LASTEXITCODE` después de cada comando. No se
omitieron suites ni se modificaron reglas o tolerancias.

| Comando | Estado o propósito | Código de salida | Aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | Corrección antes del ensayo | 0 | 282 | 0 | 0 | `.tmp/continue-session-plan-runs-ra01-baseline.log` |
| `npm run test:course-delivery` | Regresión a `lastError` | 1, esperado | 279 de 282 | 3 | 0 | `.tmp/continue-session-plan-runs-ra01-regression.log` |
| `npm run test:course-delivery` | Fuente corregida restaurada, compuerta 4.2 | 0 | 282 | 0 | 0 | `.tmp/continue-session-plan-runs-ra01-final-domain.log` |
| `npm run test:delivery-sql` | Regresión SQL local, compuerta 4.2 | 0 | 33 | 0 | 0 | `.tmp/continue-session-plan-runs-ra01-sql.log` |
| `npm run lint` | Compuerta 4.2 | 0 | No aplica | 0 errores | No aplica | `.tmp/continue-session-plan-runs-ra01-lint.log` |
| `npm run typecheck` | Compuerta 4.2 | 0 | No aplica | 0 errores | No aplica | `.tmp/continue-session-plan-runs-ra01-typecheck.log` |
| `npm run architecture:cycles` | Compuerta 4.2 | 0 | No aplica | 0 ciclos y 0 referencias sin resolver | No aplica | `.tmp/continue-session-plan-runs-ra01-cycles.log` |
| `npm run openspec:validate` | Compuerta 4.2 | 0 | 107 elementos, no pruebas | 0 | No aplica | `.tmp/continue-session-plan-runs-ra01-openspec.log` |
| `npm run docs:check` | Compuerta 4.2 | 0 | 739 documentos, no pruebas | 0 enlaces rechazados | No aplica | `.tmp/continue-session-plan-runs-ra01-docs.log` |
| `npm run docs:check` | Cierre tras actualizar la evidencia | 0 | 739 documentos, no pruebas | 0 enlaces rechazados | No aplica | `.tmp/continue-session-plan-runs-ra01-docs-close.log` |
| `node --test openspec/changes/continue-session-plan-runs/reports/adversarial-probes.cjs` | Sondas actualizadas | 0 | 8 | 0 | 0 | `.tmp/continue-session-plan-runs-ra01-probes.log` |
| `git diff --check` | Revisión final del diff | 0 | No aplica | 0 errores de whitespace | No aplica | Sin errores |

La suite final del dominio registró `duration_ms 22469.9305`; SQL,
`duration_ms 26251.3765`; las sondas, `duration_ms 5239.9775`. Lint conservó
542 warnings con **0 diferencias respecto del baseline**. El grafo registró
2599 módulos y 10482 aristas, sin ciclos ni referencias sin resolver, y las dos
referencias de bundler justificadas ya documentadas.

### Estado de entrega

Las siete compuertas de 4.2 se ejecutaron de nuevo y aprobaron. Se conserva el
resto del diff aprobado por el supervisor. MATERIALS, AGENDA, SQL, RPC, permisos,
contrato HTTP y límites no reciben cambios adicionales. RA-02 y RA-03 se aceptan
según la decisión explícita del supervisor, sin implementar modificaciones de
producto para ellos. No se realizaron operaciones remotas ni llamadas a
proveedores reales. No se archivó el cambio ni se hizo commit o push. Trabajo
detenido para revisión final; la integración y 4.4 permanecen pendientes.

## Archivo (2026-12-26)

El cambio se archivó tras integrarse en `main` (commit `0d477bd9`). Los comandos
anteriores conservan la ruta original como registro histórico. Al mover las sondas
a `archive/`, su raíz relativa se ajustó a `../../../../..`. Ejecución posterior:
`node --test openspec/changes/archive/2026-12-26-continue-session-plan-runs/reports/adversarial-probes.cjs`,
código 0, 8/8 aprobadas, después de `npm run test:course-delivery` (código 0).
