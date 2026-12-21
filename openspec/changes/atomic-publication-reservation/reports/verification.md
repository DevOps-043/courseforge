# Evidencia de TD-28

Fecha: 2026-12-21. HEAD inicial `bee8c027`, rama `main`.

## Reproducción previa

En PGlite se aplicaron la tabla de solicitudes, el outbox durable y la guardia
híbrida vigentes. Se reprodujeron las dos secuencias de escritura anteriores.

- Reserva → guardado incondicional: estado `DRAFT/QUEUED`, `claim` devuelve cero.
- Guardado READY → reserva basada en lectura anterior: el slug vigente
  `curso-nuevo` diverge del slug reservado `curso-original`.

Se trata de interleavings deterministas en un esquema descartable, con datos
sintéticos. No se midió frecuencia o exposición en un entorno desplegado.

## Corrección

El contador de borrador y la guardia de reserva cubren cambios de todos los
escritores de la fila. La transacción de guardado/reserva verifica pertenencia,
adquiere locks breves en orden artefacto → solicitud y compara revisión. HTTP
conserva su contrato y trata una revisión obsoleta como conflicto 409. La
preparación híbrida comprueba la misma revisión antes de negociar el paquete.
Los permisos de escritura permanecen en servidor; se preserva la lectura.

`test:publication-sql` ejecuta las migraciones reales de la tabla, RLS, outbox,
la guardia de temario proporcionado y la migración nueva en PGlite. Acredita los
dos órdenes anteriores, los rechazos actuales, la reserva y liberación de worker,
republicación híbrida y decisión de Academy simulada, cambios de material y
vigencia, filas históricas incoherentes, permisos y sello de temario. Resultado
inicial: exit 0, 7/7.

Las pruebas HTTP usan las rutas y el adaptador RPC reales con consultas y
proveedores simulados. Comprueban argumentos de revisión, 404/409/202 y que
solo `QUEUED` inicia el despacho. El caso híbrido rechaza una segunda lectura
con otra revisión antes de contactar Academy.

Los 18 casos del archivo `authorization-http.test.ts` pasan tras
`tsc -p tsconfig.auth-bridge-test.json` y `node --test` del archivo compilado
desde web (exit 0). Incluyen la normalización de revisiones persistidas y el
rechazo de una revisión ausente o inválida.

## Mutaciones comprobadas y revertidas

| Regresión temporal | Detección |
| --- | --- |
| Neutralizar la comparación de `draft_revision` en la reserva SQL | Exit 1, 0/1: reserva `QUEUED` en lugar de `STALE` |
| Desactivar la guardia de borrador reservado | Exit 1, 0/1: la escritura directa no fue rechazada |
| Neutralizar el conflicto `STALE` de publicación HTTP | Exit 1, 0/1: 202 en lugar de 409 |
| Retirar `test:publication-sql` de CI | Exit 1, 0/1: suite ausente |

Todas las mutaciones se restauraron por bytes. Después de restaurar, la suite
SQL pasó 7/7 y los casos dirigidos HTTP y arnés 1/1, exit 0. Todos los fallos
fueron de aserción. La comprobación SQL final incluye además intentos de escritura
con grants y políticas permisivas reintroducidas, y de alterar el contador
directamente.

La primera ejecución de `verify` terminó con código 1 porque el inventario
de fronteras esperaba `outbox_payload` en el handler. Se actualizó la prueba
para verificar el flujo completo, desde la ruta hasta la escritura del payload
y su hash en la RPC, y se conservaron las comprobaciones del worker firmado
y del reconciliador.

La segunda ejecución pasó esa comprobación, pero se interrumpió durante la
pausa del objetivo en `test:coverage-gaps`. Se descartó como evidencia de
una compuerta completa y se inició una nueva ejecución al retomar.

## Compuertas locales

| Comando | Exit | Resultado |
| --- | ---: | --- |
| `npm run verify:harness` | 0 | 41/41 pruebas; OpenSpec 91/91 |
| `npm run verify` al retomar | 0 | 1 273/1 273 pruebas, nueve grupos API/UI |
| `npm run test:coordinated-materials` | 0 | 257/257 pruebas |
| `npm run test:delivery-sql` | 0 | 33/33 pruebas |
| `npm run test:tenant-authority-sql` | 0 | 4/4 pruebas |
| `npm run test:publication-sql` | 0 | 7/7 pruebas |
| `npm run docs:check` | 0 | 608 documentos |

La pasada completa de `verify` tardó 846,75 s. Lint mantuvo 555 advertencias y
cero errores o diferencias con su línea base. TypeScript y el grafo aprobaron
con cero ciclos y cero referencias sin resolver. Se ejecutó fuera del sandbox
para la prueba HTTP local de loopback.

## Postflight pendiente (solo lectura)

Después de la aplicación autorizada y coordinada con el código, verificar
existencia de las funciones y permisos efectivos de ejecución. Inventariar
filas incoherentes históricas sin publicar o resetear su estado:

```sql
select status, publish_step, count(*) as solicitudes
from public.publication_requests
where publish_step in ('QUEUED', 'RUNNING') and status <> 'READY'
group by status, publish_step;
```

Una fila histórica puede corresponder a efectos externos inciertos. Se requiere
reconciliar su identidad y estado antes de cualquier recuperación explícita.
No se ejecutó este postflight remoto. La prueba con dos conexiones PostgreSQL
independientes y el esquema completo también quedan pendientes.
