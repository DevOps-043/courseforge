# TD-32 — aislamiento de impartición en ambiente

- **Fecha:** 2026-12-21, solicitudes rechazadas a las 18:48 UTC.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`,
  [deploy](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
- **Datos:** organizaciones de pruebas indicadas por el usuario: A `pulsehub`,
  B `soflia`. Curso A `8a400bd5-afda-4541-b742-0df2f5417823`; curso B
  `4047ad33-da73-445b-bdda-4f1aa69ac878`, identificado en el listado de Soflia.
  La persona autenticada tiene membresía en ambas organizaciones; la prueba
  acredita aislamiento por contexto activo A, no revocación de membresía B.
- **Pasos:** identificar B desde su listado; volver a abrir la página de curso
  A para establecer Pulsehub activo; navegar a los dos GET de B y registrar
  respuesta Network de DevTools; repetir los dos GET con A; contrastar los
  rechazos con logs de `Next.js Server Handler` en Netlify.
- **Esperado:** B devuelve 404 sin contenido de B en respuestas/logs; A devuelve 200.

| Solicitud | HTTP observado | Resultado observado |
|---|---:|---|
| `/api/artifacts/4047ad33-da73-445b-bdda-4f1aa69ac878/delivery?view=progress` | 404 | `success = false`, `error = Curso no encontrado para esta organización.` |
| `/api/artifacts/4047ad33-da73-445b-bdda-4f1aa69ac878/delivery` | 404 | `code = RESOURCE_NOT_FOUND`, `retryable = false`, `success = false` |
| `/api/artifacts/8a400bd5-afda-4541-b742-0df2f5417823/delivery` | 200 | `success = true`, `organizationSlug = pulsehub`, requestId `762e0721-00f2-440b-83a5-58253a3b9847` |
| `/api/artifacts/8a400bd5-afda-4541-b742-0df2f5417823/delivery?view=progress` | 200 | `success = true`, `view = progress`, requestId `789ad288-3dcf-4fb3-9bc7-2ad034175326` |

Los cuerpos 404 contienen únicamente `code`, `correlationId`, `error`, `message`,
`requestId`, `retryable` y `success`; no contienen temario, plan, materiales,
curación, documento, configuración ni identificador del curso B.
La respuesta completa rechazada tiene requestId/correlationId
`8582c013-6ad8-44ad-ad68-d7937ef48ac0`.

En el [log del handler](https://app.netlify.com/projects/soflia-coursegen/functions/___netlify-server-handler)
se observaron los siguientes eventos literales del intervalo:

```json
{"timestamp":"2026-12-21T18:48:08.974Z","level":"warn","component":"imparticion.api","event":"solicitud_rechazada","requestId":"89b16e57-256d-4e24-afa0-0636d46a1871","name":"DeliveryAccessError"}
{"timestamp":"2026-12-21T18:48:18.540Z","level":"warn","component":"imparticion.api","event":"solicitud_rechazada","requestId":"8582c013-6ad8-44ad-ad68-d7937ef48ac0","name":"DeliveryAccessError"}
```

La invocación `85909703` del segundo evento solo añadió duración y uso de
memoria, sin contenido de B. No se observó contenido de B en las trazas de rechazo
inspeccionadas. Esta evidencia se limita a las solicitudes y logs observados;
no certifica todos los consumidores privilegiados ni cierra TD-26.

## Controles del procedimiento

Antes de fijar A, navegar desde el listado de Soflia a la API devolvió 200 con
`organizationSlug = soflia`. Es un control con acceso autorizado a B y se excluye
del escenario cruzado. El contexto activo debe restablecerse al visitar A;
una navegación directa no envía `Referer`. No se alteraron cookies manualmente.
Se intentaron `Page.navigate` con referrer y `Network.setExtraHTTPHeaders`;
la herramienta los rechazó como métodos no soportados y no se usaron.
Las comprobaciones finales se hicieron con navegación normal y controles propios.

**Veredicto: Aceptado.** TD-32 queda verificado en ambiente para estas dos vistas
con el contexto Pulsehub y los cursos indicados. No se editaron cursos ni roles,
no hubo SQL de escritura ni lectura de secretos. Se restauró la vista de Pulsehub.
