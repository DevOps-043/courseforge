## ADDED Requirements

### Requirement: Sondeo ligero del progreso de generación

Mientras una ejecución de impartición está en cola o en curso, el panel SHALL consultar
una vista de progreso que solo devuelva la revisión vigente y la ejecución más reciente,
autorizada en servidor por identidad, rol y organización, y SHALL recargar el snapshot
completo solo cuando el progreso indique un cambio de contenido o de ejecución.

#### Scenario: Unidad en curso sin cambios de contenido

- **WHEN** el sondeo devuelve la misma revisión y la misma ejecución en curso
- **THEN** el panel actualiza solo el estado de la ejecución y de sus unidades
- **AND** el servidor no lee el documento del curso ni su contexto

#### Scenario: Unidad confirmada durante el sondeo

- **WHEN** el sondeo devuelve una revisión distinta de la mostrada
- **THEN** el panel recarga el snapshot completo con el contenido confirmado

#### Scenario: Ejecución terminada

- **WHEN** el sondeo devuelve la ejecución en un estado distinto de en cola o en curso
- **THEN** el panel recarga el snapshot completo y deja de sondear

#### Scenario: Acceso de otra organización

- **WHEN** una persona sin acceso al curso en la organización activa solicita la vista de progreso
- **THEN** el servidor rechaza la solicitud sin revelar la revisión ni la ejecución

#### Scenario: Cliente anterior durante el despliegue

- **WHEN** un cliente con la versión anterior consulta el progreso con el parámetro existente
- **THEN** recibe la misma respuesta completa que antes del cambio

#### Scenario: Consulta manual durante el sondeo

- **WHEN** la persona solicita una consulta manual mientras hay un sondeo pendiente
- **THEN** las respuestas obsoletas y los eventos de foco no interrumpen la consulta manual
- **AND** el panel conserva el resultado de la consulta manual

#### Scenario: Cambio de curso con una lectura pendiente

- **WHEN** el panel cambia de curso antes de recibir una respuesta del curso anterior
- **THEN** conserva únicamente el estado del nuevo curso
- **AND** no inicia sondeos a partir de la respuesta obsoleta
