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

### Requirement: Seguimiento del plan de Academy
El sistema SHALL conservar el estado del envío del plan hasta confirmar el resultado.

#### Scenario: Reserva lenta
- **WHEN** un envío de Academy sigue pendiente
- **THEN** el formulario permanece visible, sin duplicar el envío ni recuperar un fallo previo

#### Scenario: Respaldo insuficiente
- **WHEN** el contenido no supera las correcciones permitidas
- **THEN** se informa del fallo sin emitir un recibo y se permite reintentar

### Requirement: Citas documentales del plan de Academy
El sistema SHALL vincular las afirmaciones indexables del plan a pasajes del contexto vigente sin pedir al modelo que copie los identificadores.

#### Scenario: Referencia corregida
- **WHEN** el revisor corrige un índice inválido en el único reintento permitido
- **THEN** se valida el texto original y se conserva la fuente correspondiente

#### Scenario: Referencia desconocida
- **WHEN** persiste una referencia fuera de rango
- **THEN** se rechaza la revisión sin recibo y se orienta al usuario para reintentar

