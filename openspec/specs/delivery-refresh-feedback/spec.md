# delivery-refresh-feedback Specification

## Purpose
Mostrar el resultado de actualizar la impartición en Base y permitir reintentos sin perder la última vista disponible.

## Requirements
### Requirement: Estado de la consulta manual
El panel MUST informar del progreso y resultado de actualizar la impartición del curso activo.

#### Scenario: Consulta sin cambios
- **WHEN** el usuario actualiza y el servidor devuelve la misma revisión
- **THEN** se anuncia la comprobación con su hora y se habilita otra consulta

#### Scenario: Consulta concurrente
- **WHEN** hay una actualización manual pendiente
- **THEN** el botón se deshabilita y el sondeo automático no reemplaza la consulta manual

#### Scenario: Error recuperable
- **WHEN** falla la consulta
- **THEN** se informa del error, se conserva la última vista disponible y se permite reintentar
