# Sondeo ligero del progreso de impartición

## Problema

Mientras una ejecución de impartición está en cola o en curso, el panel consulta
el progreso cada 3 segundos (`DELIVERY_LIMITS.pollIntervalMs`) y también al
recuperar el foco de la ventana. Cada consulta `GET /api/artifacts/[artifactId]/delivery?progress=1`
reconstruye el snapshot completo, salvo la configuración de modelos:

- lee el agregado `course_delivery_workspaces.document` (hasta 8 MiB);
- ejecuta `readDeliveryContext`: cinco consultas en paralelo, `curation_rows select("*")`,
  `materials select("*")` y, con fuentes documentales, la RPC de evidencia;
- recalcula `deliveryReadiness` y devuelve el documento, las lecciones y las fuentes.

Durante una ejecución de nueve minutos son unas 180 reconstrucciones completas por
pestaña abierta, aunque el documento solo cambia cuando se confirma una unidad
(como máximo 24 veces). Es el hallazgo H-04 de la auditoría del flujo híbrido.
El coste es estructural y proporcional al tamaño del documento; no hay medición
de producción ni SLO.

## Alcance

- Añadir una vista de progreso que devuelva únicamente la revisión vigente y la
  ejecución más reciente, sin documento ni contexto del curso.
- Hacer que el panel sondee esa vista y recargue el snapshot completo solo cuando
  cambie la revisión, cambie la ejecución o la ejecución deje de estar activa.
- Conservar `?progress=1` con su respuesta actual durante la transición del despliegue.

## No objetivos

- No cambiar el intervalo de sondeo, la consulta manual ni el snapshot completo.
- No cambiar SQL, migraciones, permisos ni el job de generación.
- No introducir streaming, websockets ni caché compartida.
- No prometer una reducción cuantificada en producción.

## Dominios y efectos

- `course-delivery`: ruta GET de impartición, servicio `delivery-api` y hook `useCourseDelivery`.
- Sin efectos externos: no hay llamadas a proveedores, Academy, Hub ni publicación.
- Contrato HTTP: nueva vista aditiva. La respuesta de `?progress=1` y la del GET completo no cambian.
