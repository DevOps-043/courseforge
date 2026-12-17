## ADDED Requirements
### Requirement: QA visible por destino y aprobación conjunta
La vista híbrida SHALL mostrar la revisión conjunta de Materiales fuera de los
apartados de destino, indicando requisitos pendientes y el permiso de revisión.
Academy SHALL conservar sus controles existentes de envío, notas, aprobación y
rechazo. La aprobación conjunta SHALL usar el comando autorizado existente y no
modificar estados ni saltar validadores desde el cliente.
#### Scenario: Ambos destinos generados
- **WHEN** Hub terminó sus sesiones y Academy está listo para QA
- **THEN** el revisor encuentra la aprobación conjunta sin cambiar de apartado
- **AND** puede revisar y rechazar Academy con sus acciones existentes
#### Scenario: Materiales pendientes o usuario sin permiso
- **WHEN** falta contenido o validación, existe generación activa o no hay permiso
- **THEN** se informa el bloqueo y no se habilita la aprobación conjunta
#### Scenario: Una regeneración parcial conserva un componente de otra distribución
- **WHEN** la última iteración de un tipo de componente de Academy carece de la huella del recorrido vigente
- **THEN** tanto la validación de materiales como la aprobación conjunta rechazan la lección e identifican el componente
- **AND** el reintento automático conserva los componentes vigentes y selecciona los tipos pendientes según su última iteración
#### Scenario: El plan vigente requiere un componente ausente
- **WHEN** falta un tipo requerido por el plan actual aunque la ficha de materiales anterior no lo enumere
- **THEN** la aprobación identifica el componente ausente y mantiene la etapa pendiente

### Requirement: Inicio coordinado con destinos independientes
La vista de Materiales SHALL permitir iniciar los destinos requeridos y conservar progreso y controles separados de Hub y Academy.
#### Scenario: Fallo parcial de inicio
- **WHEN** falla el inicio de Hub y Academy sí inicia
- **THEN** Academy continúa y Hub muestra una recuperación independiente.
### Requirement: Reintentos durante la tanda
Los motores SHALL aceptar un reintento acotado de una unidad fallida mientras otras unidades continúan, sin ejecutar dos veces la misma unidad concurrentemente.
#### Scenario: Reintento de Hub con otra sesión activa
- **WHEN** una sesión falla y otra está generándose
- **THEN** el autor puede poner la sesión fallida en cola prioritaria sin cancelar la activa.
#### Scenario: Reintento de Academy con otra lección activa
- **WHEN** una lección falla y otra está generándose
- **THEN** el autor puede reservar su reintento si queda capacidad y se conservan los componentes válidos.
### Requirement: Confirmación segura del estado
Los workers SHALL comprobar reservas, versiones y unidades activas al guardar o finalizar y conservar diagnósticos seguros por etapa.
#### Scenario: Finalización concurrente con reintento
- **WHEN** se solicita un reintento al terminar la tanda
- **THEN** se conserva la solicitud o se informa un conflicto recuperable sin marcar el contenido activo como completado.

### Requirement: Vista previa del instructor en Materiales

Architect SHALL ofrecer una vista de lectura por sesión en el paso Materiales de los cursos síncronos e híbridos, usando el material guardado y la proyección existente del facilitador.

#### Scenario: Revisión antes de aprobar
- **WHEN** un autor con acceso al curso abre una sesión generada en Materiales
- **THEN** puede consultar la guía del instructor, incluidas las notas, respuestas e instrumentos disponibles, sin salir del paso
- **AND** puede volver a editar o marcar la misma sesión para regenerarla

#### Scenario: Material pendiente o desactualizado
- **WHEN** la sesión aún no tiene material guardado
- **THEN** se muestra un estado pendiente
- **AND** si existe una versión desactualizada, se puede revisar con el estado correspondiente
