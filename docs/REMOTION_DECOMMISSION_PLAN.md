# Retiro seguro de Remotion

Fecha: 2026-08-17  
Estado: inventario confirmado; la purga de datos requiere respaldo verificable.

## Objetivo

Eliminar el motor Remotion, sus bundles, previews, endpoints, workers y dependencias sin afectar el editor y pipeline de producción basados en HyperFrames.

La fuente funcional que debe permanecer es:

```text
PostproductionAssemblyContainer
  -> HyperframesCompositionPanel
  -> /api/production/hyperframes/*
  -> composiciones, snapshots, revisiones y renders HyperFrames
```

`PostproductionAssemblyContainer` ya usa `HyperframesCompositionPanel`; no depende del preview ni del render de Remotion.

## Límite de seguridad

No se debe ejecutar una migración `DROP` contra producción hasta que un respaldo exportable de las tablas y del storage se haya validado y su ubicación se haya registrado. Los datos históricos no son necesarios para el runtime HyperFrames, pero una eliminación irreversible sin ese respaldo viola la trazabilidad de renders ya publicados.

La retirada de código puede y debe ocurrir antes. Una vez desplegada, los datos Remotion quedan inaccesibles por la aplicación y listos para su purga controlada.

## Inventario confirmado

| Superficie | Ubicación | Tratamiento |
| --- | --- | --- |
| Composiciones y Player | `apps/web/src/remotion/**`, `RemotionPreviewPlayer*`, timeline y layout overrides | Eliminar; no son usados por el estudio HyperFrames. |
| API Express legacy | `apps/api/src/features/production/**`, `/api/v1/production/remotion/*` | Eliminar junto con el arranque/prewarm y dependencias Remotion. |
| Control plane / worker de escritorio | `apps/web/src/lib/server/desktop-worker-*`, `/api/v1/production/remotion/workers/*`, telemetría | Eliminar. HyperFrames usa sus rutas Next y render cloud; no usa este worker. |
| Templates y bundles ZIP | `custom-bundles/**`, `domains/production/bundle-agent/**`, `templates.actions.ts`, páginas y rutas `/admin/remotion/**` | Eliminar. El generador de ZIP no es portable a HyperFrames. |
| Dependencias | `@remotion/*`, `remotion` en `apps/web` y `apps/api`; Docker/cloud env | Eliminar después de retirar imports. |
| Datos y storage | tablas `remotion_templates`, `remotion_template_versions`, `remotion_template_builds`, previews; objetos `remotion-bundles/**` y bundles de template | Archivar, verificar y después purgar mediante migración separada. |

## Orden obligatorio de ejecución

1. Proteger rutas públicas: redirigir los enlaces de edición/ensamblado activos al estudio HyperFrames y retirar navegación de templates/worker.
2. Retirar UI, acciones de servidor y endpoints de Remotion, sin tocar rutas `/api/production/hyperframes/*`.
3. Retirar el API Express de producción y el control plane del worker; conservar Auth Bridge si continúa siendo usado por `apps/api`.
4. Eliminar directorios, bundles, scripts, Docker/env y paquetes Remotion; regenerar `package-lock.json`.
5. Ejecutar build y pruebas HyperFrames; además comprobar que no quedan imports ni rutas Remotion en código de runtime.
6. Respaldar y validar los registros/objetos históricos.
7. Aplicar la migración de purga de datos y la eliminación de objetos de storage mediante un job idempotente; nunca desde una ruta web.

## Registro de avance

### 2026-12-21 · Control plane del worker de escritorio (paso 3, parcial)

Las rutas `/api/v1/production/remotion/**` se retiraron en `d0b18ed4` (2026-08-18). Quedaba vivo, sin ningún llamador, el código que escribía en las tablas del worker. Se retiró en un commit local sin push:

- `apps/web/src/lib/server/desktop-worker-{control-plane,routes,db.types,assets,errors,job-contracts}.ts` y su prueba de contratos.
- `apps/web/src/domains/production/render-batches/**`.
- Seis acciones sin llamadores de `production.actions.ts`: `assembleRemotionVideoAction`, `createRemotionAssemblyBatchAction`, `getRemotionAssemblyBatchStatusAction`, `getRenderWorkerStatusAction`, `createRenderWorkerLinkCodeAction` y `revokeRenderWorkerAction`.

`GET /api/v1/production/jobs/[jobId]/status` se conserva sin cambiar su contrato. Su autenticación y su lectura de `production_jobs` pasan a `apps/web/src/lib/server/production-job-status.ts`. `privileged-background-inventory.test.ts` comprueba que el worker no reaparezca.

Evidencia local:

- Lint en 0 errores. El baseline solo se redujo, en 11 warnings de código borrado.
- Pasaron typecheck, ciclos (0), `db:migrations:check`, `test:security-boundaries` (110/110), `test:hybrid-production` (216/216), `test:remotion` (236/236), `test:coordinated-materials` (277/277), `test:delivery-sql` (33/33), `verify:harness`, `docs:check`, `openspec:validate` y el resto de los pasos de `verify`.
- `production-job-status-authority.test.ts` añade 4 pruebas a `test:auth-bridge`. Una mutación que omite el filtro por organización las hace fallar por aserción.
- `test:auth-bridge` quedó en 692/693. La única falla es previa y ajena a este cambio: `syllabus-authority-http.test` no resuelve el import `../artifacts/lib/artifact-base-validation`, agregado por `950e405a`.

Pendiente: ninguno para este bloque. La migración del esquema se registra abajo.
- El valor histórico `final_video_source = 'desktop_worker'` se conserva en los tipos, porque identifica videos ya terminados.

### 2026-12-21 · Migración del esquema del worker (paso 7, preparada sin aplicar)

`supabase/migrations/20261221030000_retire_desktop_worker_schema.sql` hace lo siguiente:

- Quita `claim_desktop_render_jobs` y las columnas `production_jobs.worker_id`, `preferred_worker_id` y `render_batch_id`.
- Borra `render_worker_job_metric_samples`, `render_worker_job_runs`, `render_worker_job_recovery_states`, `render_worker_link_codes`, `production_render_batch_items`, `production_render_batches`, `remotion_template_previews`, `remotion_template_builds` y `render_workers`.

Salvaguardas:

- Se detiene con `DESKTOP_WORKER_JOBS_IN_FLIGHT` si algún trabajo `QUEUED`, `RUNNING` o `WAITING_PROVIDER` tiene un worker asignado.
- No usa `CASCADE`: una vista o dependencia que no esté en el repositorio detiene la migración, y la transacción revierte todo.
- Conserva `production_jobs` y su historial, `remotion_templates`, `remotion_template_versions` y `private.controlled_render_worker_jobs`, que pertenece al worker controlado de HyperFrames, vigente.

`npm run test:worker-retirement-sql` cubre estos tres casos en PGlite: retiro idempotente, trabajos en curso y dependencia ajena. Corre en CI. Dos mutaciones fallan por aserción: quitar la protección contra trabajos en curso y añadir `CASCADE`.

Antes de aplicarla:

1. Respaldar y validar las nueve tablas, registrando dónde queda el respaldo.
2. Revisar `pg_stat_user_tables` de esas tablas en el ambiente.
3. Confirmar que no existan vistas, funciones ni políticas creadas fuera del repositorio que las usen.

Estado: la persona responsable informó el 2026-12-21 que aplicó esta migración en el ambiente. Este checkout no tiene evidencia propia de esa aplicación ni del respaldo previo.

### 2026-12-21 · Columnas restantes del worker en `production_jobs`

Se revisaron las demás columnas que el worker agregó a `production_jobs`:

- **Sin uso:** `claimed_at`, `logs_ref`, `assigned_strategy` y `lease_expires_at`. Los demás `lease_expires_at` del esquema pertenecen a otras colas.
- **Escritura muerta:** `worker_heartbeat_at` solo la escribía `cancelRemotionAssemblyJobsAction`, acción sin llamadores que se retiró en el mismo commit.
- **Vigente:** `output_checksum` la escribe `complete_audio_processing_job` para el worker de audio (`apps/api/src/features/audio-processing/audio-worker.ts`). Se conserva.

`supabase/migrations/20261221040000_drop_desktop_worker_job_columns.sql` quita esas cinco columnas, con el CHECK de `assigned_strategy`, y los índices `idx_production_jobs_desktop_worker_claim` e `idx_production_jobs_desktop_worker_lease`. Se aplica después de `20261221030000` y no usa `CASCADE`.

`test:worker-retirement-sql` cubre las dos migraciones en secuencia: retiro idempotente, `output_checksum` y el historial intactos, y una vista ajena que revierte todo. Pasa 5/5. Dos mutaciones fallan por aserción: borrar también `output_checksum` y añadir `CASCADE`.

## Criterios de aceptación

- El ensamblaje de un video sigue abriendo `HyperframesCompositionPanel` y puede guardar, crear snapshot, aprobar y renderizar.
- Ningún bundle, preview, endpoint, worker o dependencia de runtime contiene Remotion.
- Los enlaces antiguos no llevan a una pantalla rota: se retiran de navegación y las rutas eliminadas responden 404/410 de forma explícita durante la ventana de migración.
- Los paquetes `@remotion/*` y `remotion` ya no aparecen en manifests ni lockfile.
- Las pruebas `npm run test:hyperframes --workspace=apps/web` y el build web pasan.
- La purga de tablas y objetos sólo se ejecuta después de que el respaldo histórico quede confirmado.

## Riesgos de regresión a vigilar

- `ProductionAssetCard`, el catálogo de plantillas y el estudio de slides comparten tipos y endpoints con el bundle agent: deben migrarse o retirarse en el mismo cambio.
- El worker de escritorio no es parte del render HyperFrames actual; mantenerlo por compatibilidad dejaría un camino muerto y secretos Remotion activos.
- Los datos `final_video_url` y los assets ya terminados no deben borrarse: son resultados finales, no artefactos Remotion, y pueden seguir siendo referenciados por publicación.
- Los objetos de bundle/template no deben confundirse con los videos finales en `production-videos`.
