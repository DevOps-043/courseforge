# Diseño

## Evidencia primaria

- `apps/web/src/app/api/artifacts/[artifactId]/delivery/route.ts`: el GET llama a
  `deliverySnapshot(artifactId, includeSettings)`; `progress=1` solo omite la configuración.
- `apps/web/src/domains/course-delivery/services/delivery-api.ts` (`deliverySnapshot`):
  lee el workspace completo, la ejecución más reciente y `readDeliveryContext`; vuelve a
  leer el workspace si `run.expected_revision > workspace.revision`.
- `apps/web/src/domains/course-delivery/hooks/useCourseDelivery.ts`: `usePolling` llama a
  `read("progress")` mientras la ejecución está en `QUEUED` o `RUNNING`, y fusiona el
  resultado conservando los settings anteriores.
- `commit_course_delivery_unit` incrementa en la misma transacción
  `course_delivery_workspaces.revision` y `course_delivery_runs.expected_revision`.

## Contrato nuevo

`GET /api/artifacts/[artifactId]/delivery?view=progress` responde con la misma
autorización que el GET completo (`requireDeliveryAccess`: identidad, rol y
organización en servidor) y `Cache-Control: no-store`:

```json
{ "success": true, "view": "progress", "artifactId": "…", "revision": 7,
  "run": { "id": "…", "operation": "MATERIALS", "status": "RUNNING", "units": [], "last_error": null,
           "lease_expires_at": "…", "retry_units": [], "expected_revision": 7 } }
```

- `revision` se lee con `select("revision")` filtrado por artefacto y organización; sin fila es 0.
- `run` usa las mismas columnas y filtros que hoy, sin `snapshot`. Es `null` si el curso
  no tiene revisión o su modalidad es `NEXUS`, igual que en el snapshot completo.
  La modalidad se lee con la proyección `document->config->>mode`, sin transferir el documento.
- No se ejecuta `readDeliveryContext`, `deliveryReadiness` ni `resolveDeliverySettings`.
- Los errores siguen el mismo contrato de la ruta (400, 401/403/404, 409 y 503 reintentable).

## Comportamiento del cliente

En cada sondeo, el hook pide `view=progress` y aplica esta regla:

1. Si `artifactId` no coincide con el curso activo, descarta la respuesta.
2. Si `revision` difiere de la del snapshot, `run.id` difiere o `run.status` ya no es
   `QUEUED` ni `RUNNING`, pide el snapshot completo con la misma lectura que al recuperar
   el foco, que cede ante una consulta manual pendiente.
3. Si no, sustituye solo `snapshot.run` y conserva el resto del snapshot.

Las reglas existentes de concurrencia se mantienen: una consulta manual pendiente
no se sustituye por el sondeo y las respuestas de lecturas obsoletas se descartan.

Carrera entre lecturas: si una unidad se confirma entre la lectura de `revision` y la de
`run`, `run.expected_revision` superará a `revision`. El cliente también recarga en ese
caso, lo que conserva la garantía actual de no detener el sondeo con una revisión vieja.

## Alternativas descartadas

- **Cambiar la respuesta de `progress=1`.** Un cliente con el JS anterior en caché durante
  el despliegue esperaría el snapshot completo, fallaría la comprobación
  `result.workspace.artifact_id` y mostraría un error. Se descarta por compatibilidad.
- **ETag/304 sobre el snapshot completo.** Evita transferir, pero el servidor seguiría
  construyendo el contexto completo en cada sondeo.
- **Websockets o eventos del servidor.** Desproporcionado para este hallazgo y sin
  infraestructura existente en Netlify Functions.

## Compromiso aceptado

Con la vista ligera, `readiness`, lecciones y fuentes dejan de refrescarse en cada
sondeo; se refrescan al cambiar la revisión, al terminar la ejecución, al recuperar el
foco o con la consulta manual. Durante una ejecución activa la aprobación ya está
bloqueada en SQL (`DELIVERY_GENERATION_ACTIVE`), por lo que no se habilita ninguna
acción con datos obsoletos.

## Compatibilidad, rollback y retirada

- El servidor conserva `progress=1` sin cambios durante al menos una versión.
- Rollback: revertir el hook para que vuelva a usar `progress=1`. El servidor puede
  conservar la vista nueva sin consumidores.
- La retirada de `progress=1` es un cambio posterior, después de confirmar que ningún
  cliente desplegado la usa.

## Seguridad y permisos

La vista nueva reutiliza `requireDeliveryAccess` y los mismos filtros por
`artifact_id` y `organization_id`. Devuelve un subconjunto de lo que ya devuelve el
snapshot completo: ni documento, ni fuentes, ni configuración de modelos.

## Verificación

- Pruebas de servicio: forma de la respuesta, filtros por organización, `NEXUS` y curso sin
  revisión, y que no se invoquen el contexto ni el documento.
- Pruebas de ruta: `view=progress` con acceso denegado, 503 reintentable y `no-store`;
  `progress=1` conserva su respuesta.
- Prueba de la regla de recarga del cliente, extraída como función pura.
- Prueba de renderizado con el hook real, `usePolling` real y React DOM sobre
  jsdom. El reloj y HTTP se controlan para resolver solicitudes en el orden
  requerido por cada escenario. Se conserva el runner `node:test` y la suite
  `test:course-delivery` de TypeScript.
- Comparación local del tamaño de las respuestas con la fixture del dominio, registrada
  como evidencia estructural, no como métrica de producción.
- `test:course-delivery`, `lint`, `typecheck`, `architecture:cycles`, `test:security-boundaries`
  y `test:hybrid-production`.
