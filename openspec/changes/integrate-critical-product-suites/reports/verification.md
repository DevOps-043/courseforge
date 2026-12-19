# Verificación de TD-31 global

Fecha: 2026-12-19. Checkout principal, `main`, HEAD inicial `21fe2835`.
Node 24.19.0 / npm 11.19.0 en Windows. Sin secretos, efectos externos ni despliegues.

## Medición previa de las cuatro suites

Cada comando se ejecutó por separado, en serie, desde la raíz con `--workspace=apps/web`.
Tiempo de reloj medido con `Stopwatch`, incluida la compilación TypeScript.

| Comando | Segundos | Exit | Pruebas de `node:test` |
| --- | ---: | ---: | --- |
| `npm run test:auth-bridge --workspace=apps/web` | 58,21 | 1 | 640/655 |
| `npm run test:curation --workspace=apps/web` | 42,71 | 0 | 20/20, más validación y cobertura con aserciones propias |
| `npm run test:publication --workspace=apps/web` | 6,83 | 0 | 5/5 |
| `npm run test:materials-generation --workspace=apps/web` | 13,81 | 0 | 49/49 |

Total inicial: 121,56 s. Auth Bridge tuvo 15 fallos preexistentes con el árbol
inicial; no se incorporó una suite fallida a la compuerta.

## Reparación de las pruebas de Auth Bridge

| Síntoma | Causa comprobada y corrección |
| --- | --- |
| Publicación: tres errores de importación | Faltaba simular el módulo de transporte que exporta `HybridPublicationHttpError`; se carga la clase real con fronteras externas aisladas. |
| Recursos derivados: relación propia rechazada | La fixture omitía `materials.version`, requerido por `getAuthorizedMaterialLessonAdmin`; se representa esa versión y se prueba su ausencia. |
| HeyGen: 409 antes del proveedor | Faltaba simular `resolveProductionComponentContext`; se prueba además que el rechazo Academy impide credenciales y despacho. |
| Integraciones: módulo de modelos no encontrado | La fixture cargaba opciones mediante VM sin resolver los imports de modelos; se importa el módulo puro compilado de settings. |
| Slides: 500 al reservar o compensar | La fixture omitía el contrato de reserva `reserveSlideJobDispatch` y la compensación `failQueuedSlideDispatch`; devuelve `PENDING` al crear y simula la recuperación de cola. |
| Standalone: clase de error indefinida | La clase se reexporta desde `media-inspection.service`; la fixture usa esa clase real con los inspectores simulados. |

Repetición de `npm run test:auth-bridge --workspace=apps/web`: exit 0, 684/684,
54,67 s. Incluye tres escenarios nuevos; los demás casos recuperados corresponden
a la suite de integraciones que antes no se cargaba.

## Mutaciones comprobadas y revertidas

Se retiró temporalmente una invocación de `verify` cada vez. El comando
`node --test --test-name-pattern 'verify ejecuta una vez cada suite crítica' scripts/quality/harness.test.mjs`
detectó individualmente las cuatro omisiones (`test:auth-bridge`, `test:curation`,
`test:materials-generation`, `test:publication`): cada ejecución exit 1, 0/1,
por aserción de la suite ausente. Con el archivo restaurado: exit 0, 1/1.

Con la omisión de publicación se comprobó además el comando completo
`npm run verify:harness`: exit 1, 39/40 pruebas, fallo por la misma aserción
(`verify debe ejecutar test:publication en web`). El manifiesto se restauró
desde los bytes originales; el arnés completo volvió a pasar 40/40 (exit 0).

En `materials-action-helpers.ts`, neutralizar la guardia `!Number.isInteger(materialsRelation.version)`
con `&& materialsRelation.version === -1` permitió autorizar una lección sin versión.
Desde web, `node --test --test-name-pattern 'no autoriza la lección si falta la versión' .tmp/auth-bridge-tests/app/login/__tests__/derived-resource-authority.test.js`
falló por aserción (exit 1, 0/1). Tras restituir los bytes originales, exit 0, 1/1.
El cargador ejecuta la fuente real; no fueron errores de compilación.

## Compuertas de integración

| Comando | Segundos | Exit | Resultado |
| --- | ---: | ---: | --- |
| `npm run verify:harness` | 42,61 | 0 | 40/40 pruebas del arnés y 90/90 elementos OpenSpec; adaptadores y documentación aprobados |
| `npm run verify` | 426,99 | 0 | 1 263/1 263 pruebas de `node:test`, comprobaciones adicionales de curación y nueve grupos API/UI de producción híbrida |
| `npm run test:coordinated-materials` | 65,39 | 0 | 257/257 (196 de impartición, 49 de generación, 12 SQL aisladas) |
| `npm run test:delivery-sql` | 27,72 | 0 | 33/33 pruebas SQL con PGlite |
| `npm run docs:check` | 11,23 | 0 | 600 documentos |

Dentro de `verify`, las cuatro suites incorporadas pasaron 758/758 pruebas
contabilizadas por `node:test` (684 + 20 + 49 + 5). Lint: 0 errores, 555 advertencias,
0 diferencias con la línea base. TypeScript aprobado. Grafo: 2 544 módulos,
10 165 aristas, 0 ciclos y 0 referencias sin resolver. Control de migraciones:
239 archivos SQL, aprobado. Las comprobaciones existentes de seguridad,
audio, cobertura adicional, integridad y producción híbrida también pasaron.
Las compuertas se ejecutaron fuera del sandbox por la prueba que usa un
servidor HTTP efímero en loopback, sin contactar proveedores reales.

## Límites

Las mediciones no estiman la duración de CI Linux ni acreditan el esquema Supabase
completo. Se conserva la verificación SQL PGlite existente. La aceptación en CI
y el presupuesto de 20 minutos deben verificarse cuando el usuario autorice subir.
