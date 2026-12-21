# TD-28 — preparación de concurrencia después del postflight

- **Fecha:** 2026-12-21.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`.
- **Precondición SQL:** [postflight aceptado](postflight-2026-12-21.md).
- **Curso QA autorizado:** Pulsehub, «Ventas»,
  `396fef13-b788-4741-8f84-6ee72395042f`. Se identificó mediante un SELECT de
  candidatos de Pulsehub (31 filas) y se comprobó su pantalla de Publicar.
- **Esperado:** solicitud obsoleta rechazada con 409; una sola reserva despachada.

## Preparación ejecutada

El curso tenía borrador DRAFT, `draft_revision = 0`, sin paso de publicación.
La pantalla ofrecía cinco videos existentes, sin selección, y faltaba portada.
Se seleccionó únicamente la primera lección con video, se preparó el slug
`qa-td28-20261221-396fef13` y se utilizó la imagen pública existente
`https://soflia-coursegen.netlify.app/Logo.png` como portada QA.
No se modificó el contenido educativo ni los videos.

Un fixture PNG de 320×180 y 627 bytes se generó localmente en `.tmp/`;
el selector de archivos agotó su espera de 10 s sin cargarlo. Se usó el campo de
URL externa, sin ampliar permisos de la extensión. El fixture no se subió.

El guardado preparatorio `POST /api/save-draft` devolvió **HTTP 200**:

```json
{"success":true,"correlationId":"218c1019-9e6b-400e-8637-ce682dd30270","requestId":"218c1019-9e6b-400e-8637-ce682dd30270"}
```

Se abrió una segunda pestaña sobre el mismo curso y se comprobó que recuperaba
el slug QA. Pulsar «Enviar a SofLIA» abrió el modal «¿Confirmas el envío a SofLIA?»;
esta apertura no ejecuta el envío. Durante esa preparación se pulsó Guardar
borrador en la segunda pestaña. No se presenta ese paso como carrera de reserva.

## Bloqueo de aprobación del envío externo

La revisión automática rechazó confirmar el modal junto con otro guardado:
el envío crea registros externos y empaqueta una entrega parcial, y exigió
autorización explícita adicional. El envío **no se confirmó**. Se informó al
usuario y se solicitó autorización para el curso, slug y lección concretos.
No se intentó sortear el rechazo ni se usó SQL para mutar la reserva.

**Veredicto en este corte: No ejecutado** para la concurrencia de reserva.
El 200 anterior acredita solo guardado. No se atribuye un 409 ni una reserva
única sin evidencia. La continuación depende de la autorización solicitada.
Las dos pestañas quedan preparadas para continuar; el borrador conserva los
datos QA guardados. No se activó `HYBRID_PUBLICATION_ENABLED`.

## Continuación con autorización explícita

El usuario autorizó expresamente el envío externo de ese curso, slug, portada y
lección, y el guardado concurrente. Se confirmó el modal y se pulsó Guardar en
la segunda pestaña mediante acciones concurrentes. Ambas acciones terminaron.
No se modificaron flags ni se usó SQL de escritura.

| Pestaña / solicitud | HTTP | requestId / correlationId observado |
|---|---:|---|
| Envío, guardado previo automático `/api/save-draft` | 200 | `37054c38-8533-43ed-aaa6-38d5ab35760f` |
| Segundo escritor `/api/save-draft` | 200 | `ce0a40de-21f9-4f77-8bf6-35efa3d80913` |
| Envío `/api/trigger-publish` | 202 | `79fec561-ce85-47d8-b877-68defc3670fc` |

Cuerpo literal del 202:

```json
{"success":true,"pending":true,"message":"Publicación programada. El envío a SofLIA continuará en segundo plano.","correlationId":"79fec561-ce85-47d8-b877-68defc3670fc","requestId":"79fec561-ce85-47d8-b877-68defc3670fc"}
```

La UI mostró el modal `Publicación programada` y `Sincronización pendiente`.
Los dos guardados llegaron antes de la reserva en este interleaving; **no hubo
409 observado**. Esto no demuestra ni refuta el rechazo de una revisión obsoleta.
El formulario no envía una revisión esperada en los guardados ordinarios; el
CAS de revisión se evalúa al reservar la publicación.

Después se intentó un guardado desde la segunda pestaña. Un clic agotó su espera
y no se observó solicitud asociada; se repitió tras inspeccionar su estado.
La captura posterior no obtuvo respuesta HTTP correlacionada de ese segundo
control: no se le asigna ningún código ni se usa como evidencia de rechazo.

SELECT de comprobación ejecutado:

```sql
select id, artifact_id, status, draft_revision, publish_step, publish_attempt,
  correlation_id, (outbox_payload is not null) as tiene_payload,
  soflia_response->>'status' as respuesta_estado
from public.publication_requests
where artifact_id='396fef13-b788-4741-8f84-6ee72395042f';
```

**Observado:** una fila, id `4970019c-067b-42f8-b89b-330a9128ebea`,
`status = DRAFT`, `draft_revision = 3`, `publish_step = SENT`,
`publish_attempt = 1`, `correlation_id = 79fec561-ce85-47d8-b877-68defc3670fc`,
`tiene_payload = true`. El estado se leyó después del control adicional de guardado,
no inmediatamente después de adquirir la reserva.

Otro SELECT acotado devolvió `respuesta_estado = NULL`,
`respuesta_success = NULL`, `tiene_error = false`. No se volcó el payload ni la
respuesta externa completa; estos campos no acreditan aceptación en Academy.

**Veredicto actualizado: No ejecutado para el escenario completo de revisión
obsoleta.** Sí se ejecutaron el ensayo concurrente, los guardados, la reserva y
el envío externo autorizado; no se presenta como «no hubo envío». El contador
de un intento y una fila no sustituyen una prueba de despacho único bajo el
interleaving obsoleto. No se repitió la publicación para perseguir un resultado.

**Pendiente en Netlify:** ensayo controlado donde cambie el borrador entre la lectura y la
reserva, con HTTP 409 correlacionado y evidencia de despacho único. Requiere un
mecanismo de coordinación de QA que no desactive las guardas ni use SQL de escritura.

## Ensayo controlado con borrador QA desechable

Fecha: 2026-12-21. Las dos rutas, el adaptador RPC y la migración coinciden
con `5d306333` según el diff de esos cuatro archivos.

Se añadió un escenario a
[`test:publication-sql`](../../../../scripts/test-publication-reservation-sql.mjs)
que ejecuta los handlers reales `save-draft` y `publish`, el adaptador real de
las RPC y la migración TD-28 en PGlite en memoria. La identidad, las lecturas
ajenas al borrador y el transporte del despacho son dependencias de prueba.
El despacho se observa a la entrada del adaptador de background. La prueba
usa NEXUS y una identidad sintética. No accede a Supabase ni a SofLIA.

1. Guardar el borrador QA en READY y empezar el envío A. La preparación se
   detiene después de que el handler ha leído la revisión 0.
2. Guardar el mismo borrador con slug `curso-vigente`. Empezar el envío B y
   esperar su respuesta. B debe reservar la revisión 1 y despachar una vez.
3. Reanudar A. Debe intentar reservar la revisión 0 y recibir HTTP 409.
   Comprobar que el outbox conserva el payload vigente y que A no añade un
   despacho.

| Solicitud | Revisión | Resultado RPC | HTTP | Despachos |
|---|---:|---|---:|---:|
| B, vigente | 1 | `QUEUED` | 202 | 1 |
| A, obsoleta | 0 | `STALE` | 409 | 0 |

El 409 devolvió `CONFLICT` con el identificador sintético
`30000000-0000-4000-8000-000000000002` y el mensaje «El borrador cambió
mientras se preparaba la publicación. Actualiza y vuelve a intentarlo.».
El borrador en PGlite quedó en revisión 1, paso `QUEUED`, con
`outbox_payload.course.slug = curso-vigente`. La única llamada registrada a
`publication-outbox-background` llevó la correlación de B,
`30000000-0000-4000-8000-000000000003`.

**Veredicto:** aceptado en el fixture controlado. La aceptación en ambiente
sigue pendiente. El despliegue observado en este informe usa `5d306333`.
El contrato HTTP no acepta una revisión del cliente y no se encontró un
mecanismo existente para detener el handler remoto entre lectura y reserva.
El ensayo anterior en Netlify conserva sus resultados reales. Para acreditar
allí el caso exacto hace falta un entorno QA que permita coordinar ese intervalo.

`npm run test:publication-sql` devolvió código 0, con 8 pruebas aprobadas.
`docs:check`, `openspec:validate` y `verify:harness` también devolvieron código 0.
El arnés registró 44 pruebas aprobadas y una omitida por falta de soporte de enlaces.

## Inventario final después del ensayo

Se repitió el SELECT histórico, acotado a ambas organizaciones QA:

```sql
select p.id, p.artifact_id, p.status, p.publish_step
from public.publication_requests p
join public.artifacts a on a.id=p.artifact_id
where a.organization_id in ('550e8400-e29b-41d4-a716-446655440000',
                            'd82656f8-f0d2-4ab2-bc5a-58930d387647')
  and p.publish_step in ('QUEUED','RUNNING') and p.status <> 'READY'
order by p.artifact_id,p.id;
```

**Observado literal:** `0 rows`, `Success. No rows returned`. No se modificaron
filas históricas. Este predicado no clasifica DRAFT/SENT como incoherente ni
acredita el estado del curso en Academy.
