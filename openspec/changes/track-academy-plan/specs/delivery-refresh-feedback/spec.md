## ADDED Requirements

### Requirement: Seguimiento del plan de Academy
El sistema SHALL conservar el estado del envío del plan hasta confirmar el resultado.

#### Scenario: Reserva lenta
- **WHEN** un envío de Academy sigue pendiente
- **THEN** el formulario permanece visible, sin duplicar el envío ni recuperar un fallo previo

#### Scenario: Respaldo insuficiente
- **WHEN** el contenido no supera las correcciones permitidas
- **THEN** se informa del fallo sin emitir un recibo y se permite reintentar
