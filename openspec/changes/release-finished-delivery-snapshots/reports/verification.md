# Verificación

Fecha: 2026-12-19. Checkout principal. Sin SQL remoto, despliegue ni llamadas a proveedores.
La migración no se aplicó en ningún entorno.

## Comandos

| Comando | Salida | Resultado |
| --- | --- | --- |
| `npm run test:delivery-run-retention` | 0 | 5/5 sobre PGlite local |
| `npm run db:migrations:check` | 0 | 239 archivos SQL, sin versiones duplicadas nuevas |
| `npm run test:course-delivery` | 0 | 179/179 |
| `npm run lint` | 0 | 0 errores, 555 warnings, 0 diferencias con baseline |
| `npm run typecheck` | 0 | |
| `npm run architecture:cycles` | 0 | |
| `npm run test:security-boundaries` | 0 | |
| `npm run test:hybrid-production` | 0 | |
| `npm run test:coordinated-materials` | 0 | |
| `npm run docs:check` | 0 | |
| `npm run openspec:validate` | 0 | incluye `change/release-finished-delivery-snapshots` |

## Prueba SQL

[test-delivery-run-snapshot-release.mjs](../../../../scripts/test-delivery-run-snapshot-release.mjs) aplica las
migraciones base, de reintentos y de liberación sobre un esquema fixture mínimo. Ejecuta las
transiciones como `service_role`, sin superusuario ni ownership. Comprueba:

- conservación de la instantánea en `RUNNING`, `PAUSED` y `FAILED`;
- liberación al completar con `finish_delivery_material_run`, conservando unidades y estado;
- vuelta a `QUEUED` con la instantánea cuando hay reintentos pendientes;
- liberación al cancelar por edición (`save_course_delivery`) y por cancelación explícita;
- rechazo de un resultado tardío sin cambiar la revisión;
- backfill de ejecuciones ya terminadas sin tocar las activas, y repetición de la migración;
- ausencia de `EXECUTE` sobre la función para `anon` y `authenticated`.

Mutaciones comprobadas y revertidas (archivo restaurado con `cmp`): liberar también `FAILED`,
omitir `CANCELLED`, quitar el backfill y quitar el revoke. Cada una hace fallar una prueba.

## Límites

- PGlite con un esquema fixture no sustituye la aplicación sobre el esquema completo desplegado.
- No hay medición del espacio liberado en producción. La reutilización del espacio depende de `VACUUM`.
- La persona usuaria informó el 2026-12-19 que aplicó la migración. No se indicó el entorno
  y no se ejecutó ni recibió un postflight desde este checkout.

## Postflight sugerido (solo lectura)

~~~sql
select count(*) as terminadas_con_snapshot from public.course_delivery_runs
  where status in ('COMPLETED','CANCELLED') and snapshot is distinct from '{}'::jsonb;  -- esperado: 0
select tgname, tgenabled from pg_trigger
  where tgrelid = 'public.course_delivery_runs'::regclass and tgname = 'release_finished_delivery_run_snapshot';
select has_function_privilege('authenticated','public.release_finished_delivery_run_snapshot()','EXECUTE');  -- esperado: false
~~~
