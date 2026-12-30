# Evidencia de Entrega 0 y Fase 0

## Alcance y ramas

- `main` permanece en `55d513f6`.
- Prototipo no aceptado preservado en `prototype/workflow-errors`, `8e295cfa`:
  117 archivos. La [parada inicial](block-b-initial-stop.md) conserva la evidencia
  de su guardado y la condición de spam que motivó la autorización posterior.
- Rama de trabajo: `feat/visible-workflow-errors`. Solo commits locales.
- No se ejecutaron push, merge, deploy, reescrituras de historia, reset --hard,
  stash drop ni borrados de archivos del prototipo.

## Commits de código ejecutados

| Commit | Alcance y resultado real |
| --- | --- |
| `354c530c` — Evita avisos repetidos en los sondeos antes de mostrar Sonner | Cuatro sitios de error mitigados y cuatro pruebas focalizadas. 5 archivos, 146 inserciones y 6 eliminaciones. No incluye providers.tsx. |
| `dcc76127` — Corrige la identidad del aviso de Producción y su prueba | Corrección requerida por lint: obtiene el ID de materials.artifact_id sin añadir dependencias al efecto y renombra la variable del cargador de pruebas. 2 archivos, 5 inserciones y 5 eliminaciones. Se creó otro commit para no reescribir el anterior. |
| `17fc2e58` — Monta el Toaster global para mostrar los avisos de Sonner | Solo providers.tsx. 1 archivo, 17 inserciones y 1 eliminación. |

Los tres mensajes terminan con la línea de coautor solicitada:
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

El archivo providers.tsx ya revisado no se editó durante esta continuación. Su
SHA-256 antes de continuar y antes de su commit fue idéntico:
`6be203ebc88ef90936b533554975804d2715fa4e5a7ee2b1ec33ddd6627c379f`.

## B3: inventario y mitigaciones

El [inventario B3 completo](sonner-polling-inventory.md) contiene la tabla de
archivo:línea, frecuencia, guardas, repetición y resolución. Se inspeccionaron
32 archivos emisores y 294 llamadas; 34 candidatos automáticos se contrastaron
manualmente. Se mitigaron cuatro sitios de error que encajan en la regla aprobada:

1. Consulta de curación: id `curation-snapshot-${artifactId}`.
2. Dashboard de HeyGen: id `heygen-platform-dashboard`, recurso de cuenta/plataforma.
3. Catch de consulta de render: id `hyperframes-render-poll-${target}`.
4. Lectura de lecciones de Producción: id `production-lessons-${materials.artifact_id}`.

Las guardas se activan al emitir y se reinician tras una consulta correcta.
No se cambiaron textos, intervalos, condiciones ni avisos terminales existentes.
No se encontraron avisos success/info que exigieran cambiar el flujo del sondeo
en el recorrido normal revisado; las guardas terminales están documentadas.

## B4: comandos y salidas reales

| Comando/ejecución | Resultado |
| --- | --- |
| `node --test apps/web/tools/qa/sonner-polling.test.mjs` | Exit 0; 4 pruebas, 4 aprobadas, 0 fallidas. Se ejecutaron funciones reales extraídas de las fuentes, con fronteras simuladas. |
| Primera ejecución de `npm run lint` | Exit 1; 0 errores, 544 warnings, 2 diferencias con el baseline: dependencia nueva de artifactId y nombre de variable module en la prueba. No se amplió el baseline. |
| Ejecución final de `npm run lint` | Exit 0; 0 errores, 542 warnings existentes, 0 diferencias con baseline. |
| `npm run typecheck` | Exit 0, incluida la pasada posterior a la corrección de lint. |
| `npm run test:curation -w apps/web` | Exit 0. Ejecutó validación, cobertura, integración de workflow y esquemas mediante el script existente. El último subrunner informó 2 pruebas aprobadas, que no se presenta como total de toda la suite. |
| `git diff --check` y comprobaciones del índice antes de commits | Exit 0. Cada commit se preparó con rutas explícitas; providers.tsx quedó fuera de las mitigaciones. |
| `node .tmp/sonner-b4-smoke.mjs` | Exit 0; Chrome claro PASS y oscuro PASS; sin errores JavaScript en las páginas de prueba. |

Las salidas completas locales se conservaron en `.tmp/sonner-b4-lint.log`,
`.tmp/sonner-b4-lint-final.log`, `.tmp/sonner-b4-typecheck-final.log` y
`.tmp/sonner-b4-curation.log`. Esos diagnósticos temporales no son archivos de
producto ni una dependencia del plan.

### Alcance exacto del smoke

Se usaron Providers, Sonner, useCuration y usePolling reales en una fixture de
Chrome con acciones simuladas y red externa bloqueada. Se comprobaron:

- Un solo Toaster, tema claro/oscuro, región «Notificaciones» y cierre en español.
- Error real de Sonner al fallar la acción simulada de curación.
- Cierre del aviso; avance de reloj con varias consultas posteriores: ninguna
  nueva emisión en la misma racha y el sondeo seguía activo.
- Consulta correcta y fallo posterior con el mismo texto: segunda emisión con
  el mismo ID del recurso.
- Aviso de éxito visible, conservando su mecanismo de Sonner.

No había una skill run disponible en el catálogo. No se levantó la aplicación
completa, no hubo smoke manual de una sesión autenticada y no se accedió a
servicios externos, credenciales, generaciones pagadas o publicaciones reales.
No se presenta la fixture automatizada como una prueba manual de producción.

## C: documentación y revisión

Se usó git restore desde prototype/workflow-errors con las rutas explícitas de
inventario, proposal, design, implementation-plan, tasks y specs. No se trajeron
docs/architecture/workflow-error-notifications.md ni reports/verification.md,
comprobado con Test-Path=False para ambos. Tampoco se trajeron los módulos del
panel ni sus consumidores.

La [revisión de Fase 0](../phase-0-review.md) verifica las hipótesis del prototipo
y distingue hechos, condiciones y riesgos pendientes. Un ejecutor aislado de las
fuentes del prototipo confirmó: 74 usos singulares, colisión por texto, omisión de
un nuevo aviso si se retiene el mismo estado, recuperación al limpiar el estado,
reapertura mediante sourceErrorMessage y escape a Sonner al enviar opciones.
No se afirma un sondeo recurrente del helper en la biblioteca, porque su intervalo
real ignora el error; esa diferencia se dejó expresamente documentada.

El plan incorpora contratos P1 existentes, redacción neutral cuando falta una
distinción estructural, mecanismo único de errores, patrón aprobado de rachas y
aceptación humana al cerrar Fase 2. No se agregó test:workflow-errors ni se cambió
verify/package.json. No se implementó Fase 1.

Validación C4 ejecutada:

- `npm run docs:check`: exit 0; 811 documentos con enlaces locales verificados.
- `npm run openspec:validate`: exit 0; 111 elementos aprobados, 0 fallidos.
- `git diff --check`: exit 0.
- `git diff --name-only HEAD -- apps/web package.json`: sin salida antes del
  commit documental; C no añadió cambios de producto/configuración.
- `test:workflow-errors` no existe en scripts y verify no lo referencia.
- La parada histórica se movió de .tmp a reports/block-b-initial-stop.md; no se
  eliminó su contenido ni se presenta como un bloqueo actual.

No se ejecutó verify:pr ni verify:release en esta solicitud; no se atribuyen
ejecuciones de entregas anteriores a estos commits.
