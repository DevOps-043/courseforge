# Continuación de QA tras las migraciones manuales

Fecha: 2026-12-21. Netlify mantiene publicado
`5d3063334bd538cba56c9b388c1eb5c91169d5c1`, deploy
`6b2970007c8fc93b87fce103`. Sin push ni despliegue en esta sesión.

El usuario confirmó la aplicación manual de `20261221010000` y `20261221020000`
en ese orden. Se ejecutó el postflight únicamente con SELECT. Los resultados
se registraron por bloque antes de pasar a las comprobaciones siguientes.

| Prueba | Veredicto actual | Evidencia | Siguiente paso |
|---|---|---|---|
| Catálogo y permisos TD-26/TD-28 | Aceptado | [Funciones, seis políticas, grants, trigger y CHECK](../../atomic-publication-reservation/reports/postflight-2026-12-21.md) | AMB-HYB-01 resuelto en este alcance; no cierra TD-26 |
| TD-28 | Aceptado en fixture controlado. Pendiente en ambiente | [HTTP 409 para la revisión obsoleta, HTTP 202 y un despacho para la vigente en el fixture. Evidencia de Netlify conservada por separado](../../atomic-publication-reservation/reports/concurrency-2026-12-21.md) | Coordinar el intervalo entre lectura y reserva en un entorno QA desplegado |
| TD-34 | No ejecutado | [Tres candidatos con aprobación histórica y Producción deshabilitada](../../optional-session-brolls/reports/environment-2026-12-21.md) | Curso QA apto e inspección de memoria/temporal remotos |
| H-04 | Aceptado | [16 progresos en revisión 7, progreso en 8 y un GET completo en 8](../../lighten-delivery-progress-polling/reports/environment-2026-12-21.md) | Conservar regresión; escenario ejecutado con un plan de sesión QA |
| TD-33 | No ejecutado completo | [PLAN n=1, 93109; MATERIALS n=1, 149078](hybrid-prompt-environment-2026-12-21.md) | Capturar AGENDA y 1–2 semanas; conservar 400000 |
| Regresión híbrida | Falla operativa | [Hub en pausa con 1/4 sesiones; Academy ya tiene 16 lecciones](../../unify-workshop-authoring-form/reports/environment-2026-12-21.md) | Resolver AMB-HYB-02 y completar aprobación; publicationModeBlock no observado |

H-09 y TD-32 conservan su aceptación del corte anterior; no se repitieron sus
escenarios sin necesidad. TD-33/TD-34 permanecen pendientes en findings.md.

## Efectos reales y límites

- Tras un rechazo inicial de revisión automática, el usuario autorizó expresamente
  un **envío externo real de QA** a SofLIA del curso NEXUS «Ventas» de Pulsehub,
  `396fef13-b788-4741-8f84-6ee72395042f`, slug
  `qa-td28-20261221-396fef13`, una lección con video existente y logo público de la
  aplicación como portada. Se confirmó el envío y hubo HTTP 202. El intento se
  correlaciona con una fila, paso SENT y contador 1; no se afirma aceptación del
  destino ni cierre de concurrencia sin evidencia. El borrador permanece con los
  datos de QA guardados. No se publica un híbrido ni se activa su flag.
- Se generó un único plan de una sesión en el curso QA
  `8d35b434-2115-4b08-8b12-ad684789942c`; revisión 7 → 8, run COMPLETED, con
  respaldo registrado. Se dejó pendiente de revisión y aprobación. No se tocó la
  ejecución con TIMEOUT del curso original.
- Las cargas B-roll no se ejecutaron. El PNG local preparado para portada no se
  subió porque el selector agotó su espera; se utilizó una URL pública existente.
- Solo SELECT en Supabase; sin DDL, UPDATE, DELETE, llamadas RPC escritoras desde
  SQL ni lectura de secretos. No se alteraron modelos o límites para lograr éxito.
- El checkout tenía cambios ajenos y eliminaciones preparadas en Git. Se usaron
  rutas explícitas y `git commit --only` para preservar ese trabajo.

## Validación

Se ejecutaron `docs:check` (0, 634 documentos), `openspec:validate` (0, 94/94) y
`verify:harness` (0, 44 aprobadas y una omitida por falta de soporte de enlaces)
antes de los dos primeros commits. TEMP/TMP se limitaron al proceso de pruebas,
en `.tmp/qa-hybrid-temp`. El corte final volvió a aprobar `docs:check`
(636 documentos), `openspec:validate` (94/94) y `verify:harness` (44 aprobadas,
0 fallidas y 1 omitida por falta de soporte de enlaces), todos con salida 0.
