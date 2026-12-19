# Verificación del hook de impartición (TD-31)

Fecha: 2026-12-19. Checkout principal, rama `main`.

## Alcance y decisiones

- React DOM y `node:test` montan `useCourseDelivery` junto a `usePolling` reales.
- jsdom 26.1.0 (licencia MIT) y sus tipos se añadieron a las dependencias de
  desarrollo de web con autorización del usuario. La versión instalada declara
  Node >=18 y admite CommonJS, compatible con el runner y Node 22 de CI.
  La instalación omitió scripts de terceros.
- El reloj de intervalos está controlado y las respuestas HTTP se resuelven
  en el orden de cada escenario. Se simula únicamente la frontera de navegación
  de Next, HTTP y el reloj. Se desmonta React y se restaura el entorno al finalizar.
- [Pruebas de renderizado](../../../../apps/web/src/domains/course-delivery/__tests__/use-course-delivery.test.ts):
  cinco casos que incluyen conservación del documento y settings, recarga
  por revisión, terminación, prioridad manual, cambio de curso y recuperación.

## Mutación comprobada y revertida

En `useCourseDelivery.ts`, sustituir `version === requestVersion.current` por
`version <= requestVersion.current` permite aplicar respuestas antiguas. El
comando desde `apps/web` fue
`node --test .tmp/course-delivery-tests/src/domains/course-delivery/__tests__/use-course-delivery.test.js`.
La prueba de prioridad manual falló por mostrar `Error obsoleto` en el panel
(exit 1, 4/5); después de restaurar los bytes originales pasaron 5/5 (exit 0).
La suite carga la fuente real del hook en cada ejecución. No hubo error de compilación.

## Comandos

| Comando | Salida | Resultado |
| --- | --- | --- |
| Primera instalación de jsdom en sandbox | 1 | Interrumpida sin salida mientras esperaba la descarga |
| `npm install --save-dev --workspace=apps/web jsdom@^26.1.0 @types/jsdom@^21.1.7 --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=30000` | 0 | Dependencias y lockfile actualizados |
| `npm run test:course-delivery` (sandbox) | 1 | 195/196, las cinco pruebas nuevas pasan; falla la prueba existente de carga MP4 local |
| `node --test .tmp/course-delivery-tests/src/domains/course-delivery/__tests__/hybrid-video-upload.test.js` (desde web, fuera del sandbox) | 0 | 1/1 sobre servidor efímero en loopback |
| `eslint src/domains/course-delivery/__tests__/use-course-delivery.test.ts` (binario local, desde web) | 0 | Sin diagnósticos |
| `npm run openspec:validate` | 0 | 89/89 elementos |
| `npm run docs:check` | 0 | 595 documentos |
| `npm run verify` (fuera del sandbox) | 0 | 505/505 pruebas contabilizadas por `node:test`, más nueve grupos API/UI de producción híbrida |
| `npm run test:coordinated-materials` (fuera del sandbox) | 0 | 257/257, incluidas 12 pruebas SQL con PGlite |

Desglose de `verify`:

| Comprobación | Resultado |
| --- | --- |
| Lint | 0 errores, 555 advertencias, 0 diferencias con la línea base |
| Typecheck | Aprobado |
| Grafo de módulos | 2 544 módulos, 10 164 aristas, 0 ciclos y 0 referencias sin resolver |
| Versiones SQL | 239 archivos, compuerta aprobada |
| Seguridad de tooling | 2/2 |
| Marca | 5/5 |
| Fronteras de seguridad | 116/116 |
| Audio | 68/68 |
| Cobertura adicional | 90/90 |
| Despacho de integridad de video | 28/28 |
| Impartición | 196/196 (5/5 de renderizado) |
| Producción híbrida, scripts API/UI | 9 grupos `PASS` |

Desglose de materiales coordinados: 196 pruebas de impartición, 49 de
generación de materiales y 12 de reintentos coordinados sobre PGlite. Las dos
compuertas completas pasaron en Node 24.19.0; se ejecutaron fuera del sandbox
para permitir el servidor HTTP de prueba local, sin acceso a proveedores reales.

## Límites

- jsdom cubre el ciclo de vida y el estado renderizado del hook. La aceptación
  visual en navegador real y la ejecución en CI quedan pendientes.
- No se ejecutó `test:delivery-sql` completo porque no se modificaron SQL ni
  migraciones. Las 12 pruebas de reintentos coordinados sí se ejecutaron.
- No se ejecuta SQL remoto, se despliega, publica ni se invocan proveedores reales.
