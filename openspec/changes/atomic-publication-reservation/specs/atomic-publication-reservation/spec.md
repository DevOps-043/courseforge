## ADDED Requirements

### Requirement: Borrador y reserva de publicación atómicos

Los recorridos NEXUS e híbrido SHALL reservar el contenido de la revisión del
borrador observada al preparar el paquete. El guardado y la reserva SHALL
coordinarse mediante una transacción en el servidor y tener en cuenta el artefacto
y la organización autorizados.

#### Scenario: El guardado gana a la preparación de publicación
- **WHEN** se guarda contenido diferente después de leer la revisión del borrador
- **THEN** la reserva obsoleta devuelve conflicto y no encola ni despacha el payload anterior

#### Scenario: La reserva gana al guardado
- **WHEN** una publicación queda QUEUED o RUNNING antes del guardado
- **THEN** el guardado devuelve conflicto sin modificar el borrador o la reserva
- **AND** el worker puede reclamar, finalizar o liberar válidamente la reserva

#### Scenario: Solicitudes de reserva repetidas
- **WHEN** dos solicitudes compiten por la misma revisión vigente
- **THEN** solo una obtiene la reserva y despacha el worker
- **AND** la otra recibe confirmación de la ejecución ya en curso

#### Scenario: Decisión pendiente y nueva publicación
- **WHEN** Academy ha recibido un paquete híbrido y su decisión está pendiente
- **THEN** el borrador no se modifica hasta la decisión
- **AND** una nueva publicación válida conserva la secuencia de revisiones

#### Scenario: Escritor no autorizado
- **WHEN** el artefacto pertenece a otra organización o el rol de navegador intenta modificar la solicitud
- **THEN** el servidor y PostgreSQL deniegan la escritura sin alterar la reserva
