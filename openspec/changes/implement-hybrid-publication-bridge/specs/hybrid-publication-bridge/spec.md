## Purpose

Conservar el currículo y el recorrido híbrido al entregar un taller desde Architect
a Academy, con aprobación humana y acceso autorizado en Hub.

## ADDED Requirements

### Requirement: Contrato explícito e identidades estables
La publicación v2 SHALL identificar organización, artefacto, revisión y publicación,
así como módulos, lecciones y sesiones por IDs estables independientes del orden.

#### Scenario: Recorrido mixto
- **WHEN** el taller contiene lecciones solo Hub, solo Academy y compartidas
- **THEN** el paquete conserva los tres destinos y referencias válidas
- **AND** las exclusivas Hub no requieren un video de Academy

#### Scenario: Referencia inválida
- **WHEN** una lección queda sin destino, se repite indebidamente o apunta a una sesión ajena
- **THEN** se rechaza el paquete antes de escribir contenido del curso

#### Scenario: Primer envío de un temario histórico
- **WHEN** el temario aprobado carece de IDs persistidos y el taller aún no tiene una revisión de publicación
- **THEN** Architect SHALL reutilizar las identidades que ya resuelve el recorrido aprobado para el currículo completo
- **AND** las revisiones posteriores SHALL exigir IDs persistidos para evitar reasignar el progreso al reordenar el temario

#### Scenario: Archivo fuera de custodia
- **WHEN** el paquete declara un archivo que Academy no puede verificar para esa organización, artefacto y publicación
- **THEN** el receptor SHALL rechazar la entrega sin emitir confirmación RECEIVED

#### Scenario: Video alojado en YouTube o Vimeo
- **WHEN** una lección de Academy usa un ID del proveedor seleccionado o un enlace HTTPS reconocido, incluso un enlace guardado como video directo
- **THEN** Architect SHALL emitir el proveedor y el ID del video en el paquete sin transferir un archivo
- **AND** Architect SHALL rechazar referencias externas inválidas para el proveedor seleccionado e identificar la lección
- **AND** los archivos directos y adjuntos SHALL conservar la validación de custodia

#### Scenario: Render final interno enviado a revisión
- **WHEN** el publicador confirma el envío a revisión y el video de una lección de Academy es un MP4 final de HyperFrames pendiente de QA
- **THEN** Architect SHALL admitirlo solo si es la referencia única del componente vigente y conserva la evidencia de integridad emitida por el servidor
- **AND** el worker SHALL verificar nuevamente el alcance y comprobar el tamaño y la huella al transferir el archivo destinado al video de la lección
- **AND** la decisión de Academy seguirá pendiente de revisión humana

#### Scenario: Video asíncrono grande
- **WHEN** un video original de Academy supera 25 MiB y el receptor anuncia soporte de hasta 256 MiB por video y 1 GiB por publicación
- **THEN** Architect SHALL transferir el original por partes a la reserva privada
- **AND** usará la ruta TUS firmada de Storage para crear, consultar y continuar la carga
- **AND** Academy SHALL verificar tamaño, tipo y SHA-256 antes de confirmar la custodia
- **AND** los adjuntos y materiales del aula conservarán su límite de 25 MiB por archivo

#### Scenario: Reintento tras fallar la carga
- **WHEN** el envío sigue pendiente y vence la reserva de ejecución del worker
- **THEN** la función programada SHALL volver a despachar el envío firmado con el mismo UUID y revisión
- **AND** Architect consultará el estado de esa publicación en Academy antes de repetir la transferencia

#### Scenario: Video aprobado compartido entre artefactos
- **WHEN** varias lecciones de un taller refieren el mismo MP4 de otro artefacto y existe una autorización de servidor para ese taller, organización, archivo y huella
- **THEN** Architect SHALL incluir un único archivo en el paquete y conservar las referencias de todas las lecciones
- **AND** el emisor SHALL comprobar organización, artefacto de origen, aprobación y SHA-256 al preparar y transferir el archivo
- **AND** el permiso no se extiende a otros talleres, otras organizaciones ni adjuntos

#### Scenario: Evaluación guardada en Architect
- **WHEN** una evaluación aprobada guarda sus preguntas en `items` o `questions`
- **THEN** Architect SHALL publicar las preguntas de opción múltiple y verdadero/falso conservando IDs, respuestas y calificación mínima
- **AND** si faltan preguntas, identificadores o un tipo compatible, Architect SHALL identificar la lección y rechazar la preparación antes de encolar

### Requirement: Validación temprana de la preparación de Hub
Architect SHALL validar la consigna y la plantilla como un solo texto de acuerdo con el contrato vigente de preparación de Academy al generar, guardar y aprobar materiales de Hub. Architect SHALL validar la plantilla de entrega completa antes de guardar una generación y antes de aprobar los materiales.

#### Scenario: La consigna y la plantilla juntas exceden el límite de Academy
- **WHEN** el texto combinado de una práctica supera el máximo del contrato
- **THEN** Architect SHALL identificar la práctica y la longitud permitida antes de guardar la generación o aprobar el material
- **AND** una versión previa se conserva sin truncar el contenido
- **AND** el envío de un taller histórico SHALL rechazar la práctica incompatible con un diagnóstico que identifique la sesión

#### Scenario: Un documento contiene un encabezado demasiado largo
- **WHEN** la plantilla de entrega incluye un encabezado que excede el contrato
- **THEN** Architect SHALL identificar la sesión, el documento, la audiencia, la sección y el límite antes de confirmar la generación o la aprobación
- **AND** el diagnóstico SHALL conservar el contenido sin truncarlo

### Requirement: Portada opcional de un taller híbrido
Architect SHALL permitir subir la portada en Publicar mediante una carga autorizada del taller. El puente SHALL transmitir la URL pública verificada de ese archivo en la revisión inmutable.

#### Scenario: Taller con portada
- **WHEN** el autor carga una imagen válida y envía el taller a un receptor compatible
- **THEN** Academy guarda la URL en la misma transacción que aprueba la revisión
- **AND** el curso muestra la portada a través de sus vistas habituales

#### Scenario: Revisión que no incluye portada o se rechaza
- **WHEN** la revisión no trae portada o termina rechazada
- **THEN** se conserva la portada del curso vigente

#### Scenario: Archivo ajeno o receptor sin soporte
- **WHEN** el archivo no pertenece al artefacto o el receptor no confirma soporte de portada
- **THEN** el envío se rechaza antes de encolar la revisión desde Architect

### Requirement: Compatibilidad sin degradación silenciosa
El receptor SHALL reconocer la versión y rechazar metadatos híbridos no soportados,
incluidos los agregados a un paquete v1. Un paquete v2 MUST NOT usar el importador posicional.

#### Scenario: Receptor sin importación v2 activa
- **WHEN** recibe v2 o un v1 que contiene recorrido híbrido
- **THEN** informa incompatibilidad sin publicar parcialmente ni descartar el recorrido

#### Scenario: Importación legacy sobre curso híbrido
- **WHEN** una revisión v1 apunta a un curso ya vinculado por identidad v2
- **THEN** el importador SHALL rechazarla antes de modificar el curso o sus contenidos

#### Scenario: Publicación de un taller híbrido desde Architect
- **WHEN** el autor abre Publicar en un taller híbrido
- **THEN** Architect SHALL mostrar el envío del paquete híbrido a Academy y la entrega a un aula de Hub como acciones distintas
- **AND** el envío a Academy SHALL exigir video para todo su tramo del recorrido aprobado
- **AND** la interfaz SHALL mostrar la recepción y la aprobación a partir del recibo v2

#### Scenario: Revisión previa del envío híbrido
- **WHEN** el autor abre el resumen de envío híbrido
- **THEN** Architect SHALL mostrar el avance de videos de Academy, las lecciones con faltantes, las sesiones previstas y las lecciones exclusivas de Hub
- **AND** la programación de sesiones no es requisito para confirmar el envío a revisión
- **AND** cuando falte un requisito de Academy, el autor podrá conservar el borrador en Architect si el envío no está en curso o a la espera de decisión

#### Scenario: Intención de envío incompatible
- **WHEN** la modalidad solicitada no coincide con la modalidad guardada del curso
- **THEN** Architect SHALL rechazar la solicitud antes de formar o encolar el paquete
- **AND** una solicitud anterior sin modalidad explícita SHALL conservar solamente la intención de envío asíncrono

#### Scenario: Academy deniega la negociación del envío
- **WHEN** Academy rechaza la autorización antes de recibir el paquete
- **THEN** Architect SHALL mostrar el motivo y la referencia de soporte disponible en la pantalla de publicación
- **AND** SHALL distinguir el rechazo del vínculo o revisor de la falta de habilitación del instructor
- **AND** SHALL conservar el borrador para reintentar después de corregir la configuración

#### Scenario: Comprobación al elegir la modalidad híbrida
- **WHEN** un usuario autorizado elige la modalidad híbrida en Base
- **THEN** Architect SHALL comprobar el vínculo, el slug y el acceso del usuario en Academy sin guardar la configuración ni encolar una publicación
- **AND** SHALL ofrecer un reintento y conservar la negociación obligatoria de publicación con el instructor definitivo

#### Scenario: Cambio de un vínculo ya registrado
- **WHEN** se modifica un vínculo o el slug o vigencia de su destino en Academy
- **THEN** Academy SHALL registrar el cambio con los UUID de organización, el momento y el rol de base de datos para correlación operativa
- **AND** operaciones SHALL poder detectar un destino inactivo, incompatible o ausente mediante una consulta de solo lectura

### Requirement: Aprobación atómica y autorizada
Academy SHALL aprobar una revisión en una transacción autorizada por organización,
conservando identidades, progreso y respuestas y detectando conflictos y reintentos.

#### Scenario: Falla durante la aprobación
- **WHEN** falla una escritura de contenido o preparación
- **THEN** no queda una publicación parcial ni se confirma la revisión como aprobada

#### Scenario: Organización ajena
- **WHEN** el emisor o revisor no tiene autoridad sobre la organización del paquete
- **THEN** se rechaza el acceso aunque el JSON declare una identidad válida

### Requirement: Preparación y programación separadas
Las sesiones SHALL conservar preparación y notas reservadas sin inventar fechas
ni crear reuniones. Academy SHALL programarlas explícitamente y proyectar al alumno
únicamente los documentos y actividades autorizados.

#### Scenario: Taller aprobado sin horario confirmado
- **WHEN** se aprueba un paquete con sesiones todavía sin fecha
- **THEN** se conservan sus plantillas y se solicita programación antes de ofrecer la clase
