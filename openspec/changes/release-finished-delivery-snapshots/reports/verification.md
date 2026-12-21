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

## Verificación en ambiente — 2026-12-21 (H-09)

- **Fecha:** 2026-12-21 (zona local UTC−06:00).
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`, producción de
  `soflia-coursegen`, deploy `6b2970007c8fc93b87fce103`.
  [Panel de Netlify](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
  El panel indicó `Published main@5d30633`. Los cuatro commits mínimos del acta
  son ancestros del SHA publicado: `git merge-base --is-ancestor` devolvió 0
  para `fa05c77d`, `bd113499`, `74fb9d98` y `0d5fb688`.
- **Ambiente SQL:** Supabase «SofLIA - Engine», proyecto `emsjctbdevufloxntjll`,
  rama `main`, marcada `PRODUCTION` en el panel autenticado. No se inspeccionaron
  secretos ni la configuración del despliegue para contrastar su conexión a esta DB.
- **Pasos:** ejecutar por separado, en el orden del acta §3.2, las tres consultas
  SELECT del bloque anterior y leer cada tabla de resultados del editor.
- **Resultado esperado:** conteo 0; una fila con el trigger habilitado; privilegio false.
- **Resultado observado literal:**

  | Consulta | Filas | Columnas y valores observados |
  |---|---:|---|
  | Conteo | 1 | `terminadas_con_snapshot = 0` |
  | Trigger | 1 | `tgname = release_finished_delivery_run_snapshot`, `tgenabled = O` |
  | Privilegio | 1 | `has_function_privilege = false` |

- **Veredicto:** **Aceptado** para las tres comprobaciones H-09 en el proyecto SQL
  identificado. No acredita ahorro de disco, transiciones nuevas ni cierre global.
- **Límite:** el historial de migraciones no devolvió las versiones requeridas;
  la presencia del trigger y los resultados anteriores acreditan comportamiento y
  catálogo de H-09, no fecha ni orden de aplicación. El preflight de publicación
  está bloqueado; se documenta en
  [evidencia de ambiente TD-28](../../atomic-publication-reservation/reports/environment-2026-12-21.md).
