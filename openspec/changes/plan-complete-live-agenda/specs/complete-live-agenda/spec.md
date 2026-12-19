## ADDED Requirements

### Requirement: Distribución generada y revisable
Architect SHALL generar una agenda completa desde el temario aprobado y preservar las sesiones protegidas.

#### Scenario: Regeneración parcial
- **WHEN** el autor protege una sesión de la revisión actual
- **THEN** se conservan sus datos, identidad y posición al validar la agenda generada

#### Scenario: Cobertura insuficiente
- **WHEN** falta cobertura principal o una referencia es ajena
- **THEN** se rechaza la propuesta sin sustituir el documento

### Requirement: Entrega del curso
Architect SHALL separar la distribución académica y las reservas autorizadas en Academy.

#### Scenario: Datos de programación de una sesión híbrida
- **WHEN** el autor consulta o añade una sesión en Hub desde el editor híbrido
- **THEN** Architect SHALL indicar que el correo del instructor se elige en Publicar
- **AND** SHALL indicar dónde programar la fecha y hora, comprobar la zona y consultar el acceso al aula y sus participantes

#### Scenario: Entrega conjunta
- **WHEN** el curso síncrono tiene una única aula por título en orden y el usuario confirma
- **THEN** se entrega cada preparación mediante el contrato vigente con su revisión

#### Scenario: Destino ambiguo
- **WHEN** dos aulas del curso coinciden por título
- **THEN** se conserva la entrega individual sin sustitución automática
