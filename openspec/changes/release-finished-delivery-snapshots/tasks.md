# Tareas

## 1. Migración

- [x] 1.1 Trigger `release_finished_delivery_run_snapshot` sobre `course_delivery_runs` para `COMPLETED` y `CANCELLED`.
- [x] 1.2 Revocar la función para roles de navegador y hacer repetible la migración.
- [x] 1.3 Backfill de ejecuciones ya terminadas.

## 2. Pruebas

- [x] 2.1 PGlite con las migraciones base, de reintentos y de liberación, ejecutadas como `service_role`.
- [x] 2.2 Escenarios: cierre completado, reintentos pendientes, cancelación por edición y explícita,
  resultado tardío, estados en pausa y fallido, backfill, repetición y privilegios.
- [x] 2.3 Mutaciones: liberar `FAILED`, omitir `CANCELLED`, quitar el backfill y quitar el revoke.

## 3. Documentación y evidencia

- [x] 3.1 Actualizar `docs/operations/synchronous-hybrid-courses.md` (límites, aplicación manual y prueba SQL).
- [x] 3.2 Registrar verificación en `reports/verification.md`.
- [x] 3.3 Aplicar manualmente la migración. Aplicación informada por la persona usuaria el
  2026-12-19; entorno y postflight no verificados desde este checkout.
