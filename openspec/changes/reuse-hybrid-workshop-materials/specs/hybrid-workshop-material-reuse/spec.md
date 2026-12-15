## ADDED Requirements

### Requirement: Reutilización de preparación vigente

Architect SHALL conservar los materiales de una sesión cuando su agenda y plan
siguen siendo compatibles con la distribución guardada, y SHALL mantener la
aprobación explícita de la nueva revisión.

#### Scenario: Distribución ajustada sin efecto en la sesión

- **WHEN** la agenda de la sesión sigue igual, su plan estaba vigente y sus vínculos siguen siendo compatibles
- **THEN** la edición conserva el plan y los materiales y permite revisarlos sin regeneración.

#### Scenario: Cambia una dependencia de una sesión

- **WHEN** se modifica su agenda, cambia su plan o deja de coincidir con el recorrido
- **THEN** Architect exige actualizar la preparación afectada y conserva la preparación compatible de las demás sesiones.

#### Scenario: Se entrega la misma preparación en otra edición

- **WHEN** un revisor elige otra aula autorizada con la misma preparación aprobada y vigente
- **THEN** Architect envía ese contenido al destino elegido, sin solicitar una generación.

#### Scenario: Ajuste de Hub con el mismo contenido de estudio

- **WHEN** el temario y los módulos filtrados que consume Academy siguen idénticos
- **THEN** Architect valida los planes y componentes de Academy contra la misma huella.
- **AND** Si cambia la selección de lecciones asíncronas, se exige validar la nueva distribución.

### Requirement: Recuperación revisable del diseño histórico

Architect SHALL permitir a un revisor recuperar como borrador una revisión
anterior coherente del mismo curso, organización y temario aprobado, conservando
el historial y retirando aprobaciones sin generar materiales.

#### Scenario: Recuperación confirmada tras previsualizar

- **WHEN** el revisor confirma el hash histórico consultado y la revisión actual no cambió
- **THEN** se recuperan recorrido, plan y materiales de Hub sin modificar Academy ni ediciones programadas
- **AND** se registran el origen y sus dependencias pendientes, retirando las aprobaciones.

#### Scenario: Historial ajeno o dependencias distintas

- **WHEN** el historial es ajeno, cambió el temario, faltan aprobaciones coherentes o cambió el contenido consultado
- **THEN** la recuperación se deniega sin escrituras ni generación.

#### Scenario: Plan asíncrono posterior

- **WHEN** el plan actual de Academy no coincide con el de la revisión histórica
- **THEN** la previsualización exige reconciliar y validar esa parte por separado, sin reemplazar sus marcas de vigencia.
