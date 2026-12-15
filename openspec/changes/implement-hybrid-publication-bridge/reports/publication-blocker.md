# Diagnóstico del bloqueo del piloto

## Prevención del vínculo ausente

Con autorización, se registró en producción solo el par SofLIA → SofLIA
y se verificó que la negociación de Academy aceptaba al revisor. El reenvío
del taller se pausó al expirar la sesión de Architect.

El cambio preventivo local comprueba el puente en Base, usando la identidad
del servidor y el contrato firmado existente. La verificación en Publicar
conserva al instructor efectivo. Academy incorpora una migración de auditoría
para cambios posteriores en el vínculo o el destino, y documentación para
comparar los pares esperados por UUID. La auditoría usa el rol de base de datos
para correlación y evita agregar dependencias al ciclo de baja de usuarios.

Pasó `npm run verify:pr` en Architect, incluidas sus 116 pruebas de entrega.
Pasaron 26 pruebas dirigidas de Academy, con los casos de cruce, pérdida de
vínculo, cambio de slug e inactividad en PGlite. La migración de auditoría
se ejecutó dos veces en la base aislada. La interfaz preventiva y la migración
siguen pendientes de despliegue y prueba en el entorno publicado.

## Rechazo de autorización en SofLIA el 5 de diciembre de 2026

Architect mostró los cuatro videos requeridos. La solicitud
`843290d5-5029-4972-a6ae-f4d29c964635` respondió 409 antes de encolar el
artefacto. El mensaje de Architect corresponde al 403 del receptor, que
comprueba el vínculo, el slug y la membresía activa del revisor. Academy
responde con otro código y motivo cuando falla la habilitación del instructor.
La bandeja de SofLIA no mostró una revisión. El traspaso documenta un vínculo
previo para `pulsehub`; la fila vigente para el origen de este artefacto y la
membresía del actor en `soflia` siguen pendientes de comprobación.

El cambio local muestra el motivo junto a la acción de reintentar y conserva la
referencia de soporte en la vista. La ruta registra el rechazo de preparación
con el ID de correlación y el estado HTTP de Academy, sin imprimir datos de
identidad. Los [pasos de diagnóstico](../../../../docs/architecture/hybrid-publication-bridge.md#diagnóstico-antes-del-recibo)
aplican al alta de cualquier organización. La reversión consiste en retirar el
cambio de Architect. No requiere revertir datos ni migraciones.

La prueba de negociación distingue ambos rechazos. La primera ejecución de
`npm run test:course-delivery` obtuvo 115 de 116 dentro del sandbox de Windows.
Las 12 pruebas dirigidas del emisor pasaron. La prueba de carga TUS y el canario
de manifiesto que detuvo `verify:pr` pasaron al repetirse de forma aislada fuera
del sandbox. La repetición de la suite completa de entrega fuera del sandbox
pasó 116 de 116. Pasaron `typecheck`, `docs:check`, la validación estricta del
cambio y `git diff --check`. La compuerta completa se detuvo en el canario del
sandbox y su repetición fue dirigida a ese canario. La entrega real sigue
pendiente de validar el vínculo y el revisor del piloto.

Fecha: 2026-11-27. [Guía de continuidad](continuation.md).

En Architect staging, el taller de gestión del tiempo estaba aprobado en
autoría. La fase Publicar marcó el correo del instructor y el slug como listos.
La imagen de portada aparecía como requerida y los 20 videos finales seguían
sin asignación. El código del botón deshabilitaba el envío si faltaba alguno
de los tres campos obligatorios. Los avisos sobre videos eran informativos en ese
formulario.

`/api/trigger-publish` delega a
[`/api/publish`](../../../../apps/web/src/app/api/publish/route.ts).
El manejador consulta la modalidad antes de construir y encolar el paquete v1.
Cuando el paquete híbrido está vigente, la guarda devuelve 409 porque faltan
la aprobación v2 y el envío v2. Completar la portada resolvería la validación
del formulario anterior, pero el servidor conservaría la guarda. Las tablas
y el bucket observados en Supabase acreditan infraestructura de recepción.

## Cambios locales

- Architect muestra el motivo junto a «Enviar a SofLIA» y reserva la acción
  v1 para cursos asíncronos con modalidad confirmada. Los datos faltantes y
  el inventario de videos siguen visibles. El panel entrega la preparación
  sincrónica solo mediante su flujo existente de aula programada.
- Academy prepara `20261127120000_hybrid_course_tenant_scope.sql`. Vincula
  el artefacto a un curso de la misma organización, filtra RLS y el catálogo
  en vivo, y verifica las escrituras de asignaciones, adquisiciones,
  inscripciones y sesiones. El catálogo empresarial, su detalle y las
  rutas de asignación identificadas aplican el mismo ámbito.
- El cron legacy rechaza los slugs protegidos, la actualización desde staging
  filtra por cursos globales y PostgreSQL bloquea el UPSERT directo de v1 sobre
  un curso v2.
- La migración debe preceder al despliegue de los nuevos lectores. Se conserva
  mientras existan cursos híbridos vinculados. No se ejecutó SQL remoto durante
  este diagnóstico.

## Verificación

- Academy pasó 34 pruebas dirigidas en ocho archivos, tipos y lint del alcance
  editado. PostgreSQL en PGlite aplicó dos veces la migración y comprobó
  el aislamiento con un instructor de dos empresas, las escrituras por rol
  de servicio, la integridad del vínculo y el UPSERT por slug de v1.
- Architect completó `npm run verify:pr` con código 0, incluidas 102 pruebas de
  entrega. OpenSpec validó el cambio en modo estricto y `docs:check` comprobó
  512 documentos. El navegador confirmó el diagnóstico en staging. La pantalla
  modificada sigue local.

La tarea 2.4 sigue abierta. Falta convertir la revisión recibida en contenido
de Academy por identidades estables y probar que una revisión conserva
progreso y respuestas. Después corresponden el envío v2, la validación de
Storage y el piloto autorizado.

## Incidente de carga de video del 1 de diciembre de 2026

La consulta de capacidad y la reserva de un MP4 de 81,5 MiB fueron autorizadas
en Academy. Storage devolvió HTTP 400 al iniciar TUS en
`/storage/v1/upload/resumable`. El puente ya usaba un token de reserva
`x-signature`, que corresponde a la ruta firmada
`/storage/v1/upload/resumable/sign`. La reserva quedó sin objeto verificado y
la revisión no obtuvo recibo. El cron de Academy consulta `courseengine_inbox`
para v1, mientras que este envío v2 entrega el paquete al receptor firmado.

La cola de Coursegen registró un solo intento y su reserva de ejecución
venció. Se migró su reconciliador al runtime programado de Netlify para que la
invocación dependa de la configuración oficial de la plataforma. El worker
sigue recuperando la misma publicación y consultando su recibo antes de
repetir la transferencia.

La prueba del MP4 falló con la ruta anterior y pasó con la ruta firmada,
incluida una respuesta perdida durante la carga. Pasaron las 114 pruebas
de entrega de Coursegen, la suite de seguridad y la comprobación de tipos.
El empaquetador de Netlify detectó el reconciliador como API v2, con
programación de cinco minutos y sin rutas HTTP. La validación del reintento y
del recibo en Academy queda pendiente de desplegar la corrección de Coursegen.
