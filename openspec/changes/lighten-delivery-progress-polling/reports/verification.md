# Verificación

Fecha: 2026-12-19. Checkout principal, sin despliegue, SQL remoto ni llamadas a proveedores.

## Comandos

| Comando | Salida | Resultado |
| --- | --- | --- |
| `npm run test:course-delivery` | 0 | 175/175 |
| `npm run lint` | 0 | 0 errores, 555 warnings, 0 diferencias con baseline |
| `npm run typecheck` | 0 | |
| `npm run architecture:cycles` | 0 | |
| `npm run test:security-boundaries` | 0 | |
| `npm run test:hybrid-production` | 0 | |
| `npm run test:coordinated-materials` | 0 | |
| `npm run docs:check` | 0 | |
| `npm run openspec:validate` | 0 | |

No se ejecutó `db:migrations:check`: el cambio no toca migraciones.

## Pruebas nuevas

[delivery-progress.test.ts](../../../../apps/web/src/domains/course-delivery/__tests__/delivery-progress.test.ts) cubre:

- la regla de recarga: misma revisión, revisión distinta, otra ejecución, sin ejecución, estados terminales y la carrera de `expected_revision`;
- la aceptación de la vista solo para el curso activo, sin confundirla con el snapshot completo;
- el servicio: forma, filtros por curso y organización, `NEXUS`, curso sin revisión, autorización previa a cualquier lectura y ausencia de lecturas de documento, contexto, readiness y settings;
- la proyección `revision,mode:document->config->>mode` y la compatibilidad previa a la migración;
- la ruta: `no-store`, compatibilidad de `progress=1`, 403/404 sin revisión ni ejecución y 503 reintentable.

Mutaciones comprobadas y revertidas (archivos restaurados con `cmp`):

- eliminar la condición de la carrera de `expected_revision` hace fallar la prueba de la regla de recarga;
- desactivar la rama `view=progress` de la ruta hace fallar las dos pruebas de ruta.

## Evidencia estructural de tamaño

Con la fixture local de una sesión, el snapshot sin settings serializa 3566 bytes y la vista de
progreso 177 bytes. La vista de progreso no incluye el documento, así que su tamaño no depende de él.
No es una medición de producción ni un SLO.

## Revisión adversarial

- **Permisos:** la vista reutiliza `requireDeliveryAccess` y filtra por `artifact_id` y `organization_id`. Un rechazo no revela revisión ni ejecución.
- **Respuestas obsoletas:** se conservan `requestVersion` y la prioridad de la consulta manual. La fusión de `run` se aplica sobre el estado más reciente del mismo curso.
- **Carrera de revisión:** `expected_revision > revision` fuerza la recarga completa.
- **Despliegue escalonado o rollback:** un cliente anterior sigue usando `progress=1` sin cambios. Un cliente nuevo que recibe el snapshot completo de un servidor anterior lo acepta como antes, en vez de mostrar un error.
- **Sin cobertura automatizada:** el hook de React no tiene prueba de renderizado; su regla de decisión se probó como función pura.
