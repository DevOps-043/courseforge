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
