# Seguimiento: el video continúa sin integridad

## Evidencia posterior al push

La página pública de Netlify confirma el commit 7f330206 como producción
publicada: [despliegue](https://app.netlify.com/projects/soflia-coursegen/deploys/6b1dcca455f56c8f292ad6b0).
Tras actualizar el Table Editor, el trabajo 933aeed9-7841-46ad-9a57-2a8b3cca3665
de la solicitud 05c50cf7-a2db-4bf6-91ff-ef79bbcb88f1 sigue PENDING con cero
intentos. La publicación del código no acredita consumo ni habilitación.

Netlify pide iniciar sesión para consultar logs y configuración. La revisión
automática bloqueó el inicio de sesión con Google por falta de autorización
explícita para autenticación y cuenta. Se solicitó esa autorización sin cambiar
configuración ni datos de producción.

El usuario abrió después una sesión autenticada en el proyecto. La búsqueda
exacta de HYPERFRAMES_VIDEO_INTEGRITY_WORKER_ENABLED en Environment variables
devuelve **No matching environment variables found**, sin filtros de scope ni
contexto. Su ausencia confirma que el consumidor permanece deshabilitado.
No se modificó la configuración. Se preparó, sin guardar, una variable limitada
a Functions: true en producción y false en los demás contextos.

Después, el usuario autorizó explícitamente activar el consumidor y redesplegar
main. Se guardó la variable con scope exclusivo Functions y se verificó true
en producción; los demás contextos se guardaron como false. Se inició el
[redespliegue autorizado](https://app.netlify.com/projects/soflia-coursegen/deploys/6b1dd53ca7b0459edd4a55a5)
después de publicar la corrección 9be024cc en main. El consumo real se verifica
como paso posterior; crear la variable o despachar el deploy no acredita éxito.

Los logs de video-integrity-reconcile muestran invocaciones cada dos minutos
desde las 16:40 hasta las 17:08 de Ciudad de México, con duraciones de pocos
milisegundos y sin registros de despacho. La UI confirma el cron */2 * * * * y
su siguiente ejecución. Esto acredita que el cron sí está registrado y activo;
no acredita cuál guard devuelve temprano porque los logs no incluyen esa respuesta.

## Defecto del parche inicial y reproducción

El dispatcher inicial exigía httpMethod=POST y x-nf-event=schedule. Esos campos
no forman parte del contrato garantizado de la invocación programada. La
[documentación de Netlify](https://docs.netlify.com/build/functions/scheduled-functions/)
documenta el cuerpo con next_run y confirma que las funciones programadas no
aceptan invocación directa por URL. La guía de
[migración](https://developers.netlify.com/guides/migrating-to-the-modern-netlify-functions/)
también muestra el handler v1 leyendo JSON.parse(event.body). La plantilla
instalada de netlify-cli conserva ese contrato next_run.

Se agregó primero una regresión con body.next_run y sin método ni cabeceras.
La prueba falló con **405 en lugar de 200** sobre el código publicado. Las
pruebas anteriores construían el evento HTTP sintético exigido por el guard,
por lo que no detectaban esta incompatibilidad. El empaquetado correcto solo
demostraba registro del cron y dependencias, no compatibilidad del evento.

Se sustituye el guard por validación JSON y fecha ISO de next_run. El registro
schedule mantiene la restricción de invocación del dispatcher en la plataforma.
El background conserva sin cambios firma, expiración, nonce, habilitación,
aislamiento, leases y verificación de bytes. Un cuerpo vacío o inválido sigue
rechazándose antes del despacho; una cabecera falsa no sustituye next_run.

La reproducción confirma un defecto del dispatcher frente al contrato
documentado. La consulta autenticada confirma además la falta de habilitación.
Antes de la autorización no se ejecutó el verificador real ni se reintentó la publicación del curso.
Activar el consumidor procesará la cola existente y escribirá integridad
verificada; requiere autorización explícita de producción según la solicitud
original. No publica automáticamente cursos ni aprueba QA.

## Validación del seguimiento

- Rojo: npm run test:video-integrity-dispatch rechazó la regresión nueva con 405.
- Verde: la suite focalizada pasó 28 comprobaciones: cuatro de handlers, una
  de empaquetado, nueve de worker y catorce del verificador.
- npm run verify:pr terminó con código 0: lint sin errores ni diferencias de
  baseline, tipos, grafo, arnés, contratos y suites de producto; 125/125 de entrega.
- git diff --check pasó. No se cambió el background ni el verificador.
- Evidencia temporal en .tmp/video-integrity-scheduled-contract-before.log,
  .tmp/video-integrity-scheduled-contract-after.log y
  .tmp/video-integrity-followup-verify-pr.log. No acredita consumo en producción.

## Recuperación verificada en producción

El usuario autorizó explícitamente activar el consumidor y redesplegar main.
El deploy 6b1dd53ca7b0459edd4a55a5 terminó publicado correctamente con
9be024cc. La variable quedó true exclusivamente en Functions/producción y false
en los otros cuatro contextos. Se utilizó Run now una vez después del deploy
para comprobar el consumidor, sin encolar renders ni publicar cursos.

Los logs del background registran a las **17:17:01 de Ciudad de México** el
job 933aeed9-7841-46ad-9a57-2a8b3cca3665 y solicitud
05c50cf7-a2db-4bf6-91ff-ef79bbcb88f1 con attempt=1, status=SUCCEEDED y
errorCode=null. Table Editor, actualizado después, confirma SUCCEEDED y un
intento persistidos.

Se leyó el asset 9e50f714-f0f0-431f-96a7-555ff2463fb4 sin editarlo:

- checksum: b9ff7f9dc2ee2fdce7b56a7f65dea6004fb15532a7f30096c592eac5971d1cea.
- integrity_method: storage-stream-sha256-v1.
- integrity_verified_at: 2026-12-12T23:17:00.847574+00:00 (17:17 local).
- Tamaño: 21 730 520 bytes; misma ruta, MIME MP4 y QA READY_FOR_QA.

La evidencia fue generada por el worker y su RPC, sin rellenar checksum ni
aprobar QA manualmente. El rechazo por falta de integridad quedó recuperado.
El reenvío del taller a Academy no se ejecutó como prueba: corresponde ahora
reintentar desde Publicar. No se afirma una entrega completa sin ese envío.
Para pausar el consumidor, poner false en producción y aplicar el cambio;
conservar los hashes válidos y la evidencia ya registrados.
