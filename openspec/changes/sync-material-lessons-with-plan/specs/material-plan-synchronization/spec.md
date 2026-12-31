## ADDED Requirements

### Requirement: Sincronizar entradas con el plan aprobado
El sistema SHALL reconciliar el objetivo, componentes, quiz y metadatos de una
lección con el plan aprobado antes de generar o reanudar su contenido.

#### Scenario: Plan regenerado con las mismas identidades
- **WHEN** el plan aprobado cambia conservando el ID curricular de la lección
- **THEN** la lección conserva su ID persistido y recibe las entradas actuales
- **AND** un reinicio incluye las lecciones afectadas aunque antes fueran aprobables

### Requirement: Conservar resultados que siguen siendo válidos
El sistema SHALL conservar los IDs, contenido y assets de los componentes no
afectados y SHALL mantener pendientes los afectados hasta completar generación.

#### Scenario: Solo cambia el contrato del quiz
- **WHEN** cambia el quiz y permanecen el objetivo y los otros componentes
- **THEN** solo el quiz queda pendiente por ese cambio
- **AND** las verificaciones de fuentes y distribución siguen aplicándose

#### Scenario: Sale un tipo del plan
- **WHEN** el plan deja de exigir un componente existente
- **THEN** el contenido permanece almacenado
- **AND** no integra los componentes activos para validación o publicación

### Requirement: Rechazar trabajo obsoleto y diagnosticar su causa
El sistema SHALL verificar versión, iteración y plan bajo bloqueos antes de
sincronizar o confirmar una generación y SHALL devolver diagnósticos seguros.

#### Scenario: Cambia el plan durante una llamada al proveedor
- **WHEN** se intenta confirmar un resultado creado con otro plan
- **THEN** el resultado no sustituye los componentes guardados
- **AND** el diagnóstico identifica el cambio de plan sin recomendar repetir la entrada obsoleta

#### Scenario: Falta el contrato de sincronización
- **WHEN** no está disponible el RPC de sincronización
- **THEN** se informa que soporte debe revisar la migración
- **AND** no se habilita un fallback con datos obsoletos
