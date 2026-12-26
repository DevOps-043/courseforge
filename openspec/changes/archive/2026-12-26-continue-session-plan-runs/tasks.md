# Tareas

## 1. Job de generación

- [x] 1.1 Aplicar el filtro `remaining` también a `PLAN` al calcular `pending` en `executeDeliveryRun`.
- [x] 1.2 Extender a `PLAN` el re-encolado por presupuesto (`PAUSED`, sin `halt`, con
  `activeUnit` y pendientes) con las mismas guardas SQL que `MATERIALS`; registrar
  `ejecucion_reencolada`.
- [x] 1.3 En el `catch` por unidad, tratar `PLAN` como `MATERIALS`: registrar el error en
  la unidad, guardar unidades, abortar solo por acceso al proveedor, `PREPARATION`,
  `PERSISTENCE` o `INPUT_CHANGED`, y continuar en el resto.
- [x] 1.4 Mantener `AGENDA` sin cambios y dejar explícita la exclusión en el código.

## 2. Panel

- [x] 2.1 Mostrar en la etapa 3 la lista de sesiones de la ejecución `PLAN` con estado y
  error, sin «Reintentar esta sesión» ni contador de intentos.

## 3. Pruebas

- [x] 3.1 Escenarios 1–8 del diseño en `delivery-generation.test.ts`.
- [x] 3.2 Redespacho del job con un resultado `QUEUED` de `PLAN`.
- [x] 3.3 Renderizado del panel de Plan con sesiones guardadas, pendientes y fallidas.
- [x] 3.4 Sembrar y revertir una regresión (por ejemplo, volver a abortar el lote en
  `PLAN`) y comprobar que la suite la detecta.

## 4. Documentación y evidencia

- [x] 4.1 Actualizar `docs/operations/synchronous-hybrid-courses.md`: continuación
  automática de planes, sesiones fallidas y uso de «Reanudar pendientes».
- [x] 4.2 Ejecutar `test:course-delivery`, `test:delivery-sql`, `lint`, `typecheck`,
  `architecture:cycles`, `openspec:validate` y `docs:check`; registrar comandos y
  códigos de salida en `reports/verification.md`.
- [x] 4.3 Revisión adversarial: cadenas de redespacho, cancelación y guardado concurrente,
  lease vencido, gasto no solicitado y rollback con ejecuciones en `QUEUED`.
- [x] 4.4 Archivar el cambio después de integrarlo en la rama objetivo.
