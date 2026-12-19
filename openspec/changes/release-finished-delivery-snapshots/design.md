# Diseño

## Evidencia de que la instantánea terminada no tiene lectores

- `claim_course_delivery_run` solo reclama ejecuciones `QUEUED`
  (`20261026160000_synchronous_course_delivery.sql`).
- `request_delivery_material_retry` solo acepta `RUNNING`, `QUEUED`, `PAUSED` o `FAILED`, y
  `finish_delivery_material_run` vuelve a `QUEUED` solo desde `RUNNING`
  (`20261121010000_coordinated_material_retries.sql`).
- La reanudación y la cancelación de la API solo actúan sobre ejecuciones activas
  (`delivery-api.ts`, `isActiveDeliveryRun`).
- La única lectura de `snapshot` en la aplicación es `executeDeliveryRun`, después de reclamar la
  ejecución (`delivery-generation.ts`). `deliverySnapshot` y `deliveryProgress` no la seleccionan.
- `COMPLETED` exige todas las unidades listas; si queda alguna pendiente, el worker cierra en `FAILED`.

Por tanto, `COMPLETED` y `CANCELLED` son estados finales y su instantánea no se vuelve a leer.

## Mecanismo

Un trigger `BEFORE UPDATE OF status` en `course_delivery_runs` asigna `snapshot = '{}'` cuando el
nuevo estado es final. Cubre los cuatro caminos que cierran una ejecución sin tocar su código:

- el cierre de `executeDeliveryRun`;
- `finish_delivery_material_run`;
- la cancelación de la API;
- la cancelación implícita de `save_course_delivery`.

`'{}'` respeta el `NOT NULL` y el límite de tamaño existentes.

La función es `SECURITY INVOKER` con `search_path` vacío, como las demás de impartición, y se
revoca para `public`, `anon` y `authenticated`. La migración es repetible: `create or replace`,
`drop trigger if exists` y un backfill idempotente.

## Alternativas descartadas

- **Liberar desde la aplicación.** Exige cubrir cuatro caminos, dos de ellos en SQL; un camino
  olvidado deja instantáneas sin liberar.
- **Borrar filas de ejecuciones.** Pierde el registro de estado, unidades y error que se usa para
  diagnosticar.
- **Podar `course_delivery_versions`.** Reduce la restauración; requiere una decisión de producto.
- **Columna nullable.** Cambia el contrato del tipo y obliga a migrar el `CHECK`; `'{}'` basta.

## Compatibilidad y rollback

- No cambia el código ni los tipos de la aplicación.
- Rollback: `drop trigger release_finished_delivery_run_snapshot on public.course_delivery_runs`.
  Las instantáneas ya liberadas no se recuperan; no tenían lectores.
- El backfill reescribe las filas terminadas. PostgreSQL reutiliza el espacio tras `VACUUM`; no se
  devuelve al sistema operativo sin `VACUUM FULL`.

## Aplicación

Manual en cada entorno, como las migraciones previas de impartición. Comprobar o reconciliar el
historial remoto antes de `db push`. No se ejecutó SQL remoto en este cambio.
