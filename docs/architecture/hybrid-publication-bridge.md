# Puente de publicación híbrida

## Diagnóstico antes del recibo

Al elegir **Híbrido** en **Base**, Architect consulta Academy con la cuenta
actual. La comprobación muestra el rechazo en la misma pantalla y permite
reintentar después del alta o de un cambio de cuenta. Usa el mismo contrato
firmado de publicación. Al enviar, Architect repite la consulta con el correo
del instructor definitivo.

La pantalla **Publicar** conserva el error del último intento en la vista con
la referencia de soporte devuelta por Architect, cuando está disponible.
**Envío sin confirmar** permite reintentar tras corregir el problema.
**Confirmación pendiente** indica que el envío está en cola y
**Recibido en Academy** confirma que existe una revisión privada.

Si `/api/trigger-publish` devuelve 409, usa la referencia para encontrar la
negociación de capacidad antes de investigar la cola, los videos o Hub:

- **Academy 403:** verifica en Academy que el UUID de origen de Architect tiene
  un vínculo explícito en `hybrid_publication_organizations` con la organización
  activa esperada, que los slugs coinciden y que el usuario de Academy que firma
  el envío está activo y tiene membresía de administrador o propietario en ese
  destino. Un permiso en el panel de plataforma u otro tenant no acredita esa
  membresía. Si el vínculo apunta a otra organización, revisa sus publicaciones
  vinculadas antes de reconciliarlo.
- **Academy 409 en la negociación:** comprueba que el correo configurado
  identifica exactamente una cuenta habilitada como instructor, administrador
  o propietario con membresía activa en el destino verificado.

Verifica estas condiciones al incorporar cada organización al puente. Después de
la corrección, confirma el recibo en Architect y abre Talleres híbridos con un
administrador o propietario de la organización para decidir la revisión.

La implementación local cubre emisión, revisión en Academy y preparación en
Hub. El envío híbrido permanece deshabilitado por defecto.

El plan y los criterios completos viven en
[OpenSpec](../../openspec/changes/implement-hybrid-publication-bridge/design.md).
Para retomarlo en otro chat, leer la
[guía de continuidad](../../openspec/changes/implement-hybrid-publication-bridge/reports/continuation.md).
El contrato v2 cubre el recorrido, el contenido asíncrono y la preparación.
Academy tiene el receptor HTTP autenticado, la custodia de archivos y la
recepción SQL. Courseforge prepara el paquete y lo entrega por la cola v2.
El administrador revisa el recorrido y los documentos en Academy, confirma
la decisión y activa el curso aprobado. El instructor elige la fecha de una
plantilla ya aprobada. Hub muestra la preparación al instructor y entrega
al participante las secciones que el instructor comparte.

## Contrato y conservación de datos

La fuente portable es
[hybrid-publication-route.ts](../../apps/web/src/domains/publication/contracts/hybrid-publication-route.ts).
Academy consume la misma fuente y una fixture sintética vendorizadas, compatibles
con sus distintas versiones de Zod. El orden no sustituye IDs de currículo,
lecciones ni sesiones. El recorrido cubre exactamente las lecciones de Academy;
las exclusivas Hub solo requieren cobertura en vivo. Una cobertura repetida en
otra sesión declara repaso. El contrato no inventa fechas ni URLs de videos.

El [paquete v2](../../apps/web/src/domains/publication/contracts/hybrid-publication-package.ts)
conserva el contenido de las lecciones de Academy y una plantilla por sesión,
con los 14 documentos de preparación y las notas privadas. La plantilla apunta
a la revisión y duración declaradas en el recorrido. Los binarios se describen
con ID, MIME, tamaño y SHA-256, sin rutas de almacenamiento ni enlaces firmados.
Se admiten hasta 8 MiB de JSON, 256 KiB por plantilla y 256 binarios. Los
adjuntos y recursos del aula admiten hasta 25 MiB por archivo. El video MP4
o WebM principal de una lección asíncrona admite hasta 256 MiB y el paquete
puede sumar hasta 1 GiB en binarios. Si el paquete supera el límite anterior
de 25 MiB por archivo o 250 MiB en total, Courseforge negocia la capacidad
ampliada de Academy antes de encolarlo.

La preparación del emisor revalida el temario, el recorrido, el plan, los
documentos y los materiales aprobados. Los videos requieren duración declarada
o medida. Los archivos se resuelven por el registro de Storage del mismo
artefacto, organización y componente vigente. Sus rutas privadas quedan fuera
del paquete. La cola debe asignar y conservar la revisión de publicación y
el UUID de intención, separados de la revisión de preparación.

Antes de construir el paquete, Courseforge firma una consulta `capabilities`
al endpoint interno de Academy. Academy comprueba la instalación de decisión,
estado, revisión, activación, materiales y programación. También verifica
el revisor, el vínculo de la organización y el instructor activo. Devuelve
la versión soportada y el UUID del instructor, sin reservar ni copiar archivos.

## Cola y confirmaciones

La [migración de la cola](../../supabase/migrations/20261128123000_hybrid_publication_outbox_revision.sql)
conserva el contador por artefacto y restringe los snapshots privados al
servidor. El worker verifica la huella y la vigencia de la aprobación, renueva
su reserva y comprueba tamaño y SHA-256 de cada archivo durante su lectura
del origen. La URL de carga a la cuarentena debe corresponder al origen de
Storage configurado y a la reserva exacta. Los reintentos conservan la misma
revisión y el mismo UUID. Si se pierde la respuesta, el worker comprueba la
custodia y el recibo antes de repetir una operación.

Los videos alojados en YouTube y Vimeo llegan a Academy como proveedor e ID.
Architect también reconoce sus enlaces HTTPS admitidos en asignaciones guardadas
como video directo. El puente no descarga esos videos. Los enlaces de Vimeo
que requieren un hash de privacidad quedan fuera del contrato por ID.
El contador en Publicar indica asignaciones. Los videos directos y adjuntos
se comprueban en Storage antes de encolar y los errores identifican la lección.

Un render final de HyperFrames se registra como `READY_FOR_QA` al terminar
Producción. Al confirmar el envío a revisión, Architect admite este MP4 como
video de la lección si pertenece al componente vigente, conserva su ruta
identificada de render y ya tiene la huella calculada por el worker de integridad.
La transferencia vuelve a comprobar la evidencia, el tamaño y SHA-256. La
decisión de Academy y las guardas de adjuntos y archivos compartidos se mantienen.

Los videos grandes se leen en flujo y se cargan directamente a Supabase Storage
mediante TUS en partes de 6 MiB. El token de reserva viaja en `x-signature`
por la ruta firmada `/storage/v1/upload/resumable/sign` y su URL de sesión.
Ante una interrupción recuperable de la misma
ejecución, TUS retoma el offset confirmado. Una ejecución posterior evita volver
a cargar objetos completos que Academy ya tenga en cuarentena. Academy verifica
tamaño, tipo y SHA-256 por lectura en flujo y copia el objeto dentro de Storage
antes de confirmar la custodia. Si quedó una carga parcial de una ejecución
terminada, el reintento inicia una carga nueva con la misma reserva.

Desplegar primero la migración y el receptor de Academy. El límite global del
proyecto de Storage debe permitir 256 MiB. Conservar las migraciones y lectores
compatibles si se pausa el envío después de cargar objetos grandes.

La función programada `publication-outbox-reconcile` reintenta cada cinco minutos
los envíos en cola y aquellos cuya reserva de ejecución venció. También consulta
las publicaciones recibidas que esperan una decisión. Netlify ejecuta esta
función en el despliegue publicado. Courseforge muestra «Recibido en Academy», «Aprobado» o
«Rechazado» según la confirmación exacta de Academy. El permiso de publicar
se mantiene independiente de este estado. Mientras espera la decisión, el
borrador no puede reemplazar la publicación en curso.

Guardar borrador conserva los enlaces pegados en Publicar aunque otras
lecciones sigan pendientes o falten el instructor y la ruta del curso.
Al reabrir se recuperan los enlaces manuales. Las sugerencias de Producción
se vuelven a calcular con los videos vigentes. El envío conserva la
validación de metadatos y archivos aprobados del puente.

## Actualización del contrato

Desde la raíz de Architect, usar un destino explícito:

```powershell
node scripts/sync-hybrid-publication-contract.mjs --write <ruta-al-repositorio-Academy>
node scripts/sync-hybrid-publication-contract.mjs --check <ruta-al-repositorio-Academy>
npm run test:course-delivery -w apps/web
```

El script verifica el nombre del paquete de destino y evita imports entre
checkouts. El receptor mantiene sus propias pruebas, incluidas las fronteras de
cron, aprobación, creación, actualización y preview. La fixture no es un curso
real ni acredita autorización por organización.

## Rollout y recuperación

V1 conserva el flujo existente pero rechaza metadatos de modalidad que perdería.
V2 no puede atravesar el outbox/importador v1. Para activar v2 se requiere validar
el snapshot completo, persistir identidad/recorrido/plantillas, aprobar todo en
transacción y confirmar estado en el emisor. `SENT` solo confirma transporte.

1. Confirmar el entorno del piloto, el vínculo de organizaciones, el revisor
   activo, el instructor, la cuenta participante y el taller con sus videos
   aprobados. Verificar la custodia privada, los límites de la plataforma y
   Video SDK con los controles existentes.
2. Revisar y aplicar en Academy las migraciones `20261128120000` (aprobación),
   `20261128121000` (capacidad), `20261128122000` (estado),
   `20261128124000` (revisión y programación), `20261128125000` (activación
   y medios privados) y `20261128130000` (verificación del receptor, permisos
   y custodia antes de anunciar capacidad). Aplicar `20261128123000` en Courseforge para la cola
   versionada. Los cuatro prerrequisitos del receptor y el ámbito tienen fechas
   `20261126120000`, `20261126120500`, `20261126121000` y `20261127120000`.
   Verificar el catálogo real antes de reconciliar el historial. Una tabla o
   consulta guardada puede existir aunque falte la función que la usa.
3. Desplegar Academy y preparar el cliente Hub con sus paneles de preparación
   y materiales. Desplegar Courseforge con el envío deshabilitado. Habilitar
   `ACADEMY_HYBRID_PUBLICATION_ENABLED` solo en Academy del piloto y comprobar
   allí la capacidad firmada con la identidad de servidor. Tras verificarla,
   habilitar `HYBRID_PUBLICATION_ENABLED` y `SYNCHRONOUS_COURSES_ENABLED`
   en el emisor del piloto.
4. Correlacionar el mismo UUID de publicación, revisión y organización en el
   recibo y la aprobación. Activar el curso, asignarlo a la cuenta del piloto
   mediante las asignaciones de Academy y programar la plantilla en la fecha
   elegida por el instructor. Verificar en Hub instructor y participante,
   notas privadas, publicación y retirada de un documento, y en Academy el
   acceso a un archivo privado. Conservar únicamente identificadores y estados,
   sin datos personales, credenciales ni enlaces firmados.

Para pausar el rollout, desactivar el envío en Courseforge y conservar la cola,
el contador, las revisiones y los recibos. Deshabilitar el espacio de Academy
detiene nuevas decisiones y programaciones. Los lectores y archivos de cursos
activados se conservan. Resolver solicitudes inciertas consultando primero el
estado de la misma reserva y Video SDK. Si la reserva falló antes de la llamada
externa o la compensación se confirmó, reintentar con el mismo identificador.
Mantener las migraciones y los datos cargados al revertir aplicaciones. Los
archivos de Studio sin sesión asociada se eliminan mediante su depuración
existente. Las reservas del bucket del puente se concilian por publicación y
caducidad antes de autorizar cualquier eliminación.
