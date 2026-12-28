## ADDED Requirements

### Requirement: Temario con fuentes documentales largas
El sistema MUST generar Temario sobre conjuntos documentales que superan el contexto directo de 120,000 unidades, usando únicamente citas literales verificadas de la lectura completa de Base para la revisión vigente.

#### Scenario: Fuente corta
- **WHEN** las fuentes READY del curso suman hasta 120,000 unidades
- **THEN** Temario usa el contexto directo de todos los fragmentos sin consultar la evidencia de Base

#### Scenario: Fuente larga con lectura completa de Base
- **WHEN** las fuentes superan 120,000 unidades y existe una lectura de Base completa para la revisión vigente
- **THEN** el contexto de Temario contiene solo las citas confirmadas, revalidadas contra el texto actual
- **AND** el snapshot registra el manifiesto completo del curso

#### Scenario: Fuente larga sin lectura completa
- **WHEN** las fuentes superan 120,000 unidades y no hay lectura de Base completa para la revisión vigente
- **THEN** la solicitud se rechaza con 409 e indica generar o regenerar Base

#### Scenario: Revisión obsoleta o cita sin respaldo
- **WHEN** la revisión de la evidencia difiere de la vigente o una cita ya no aparece en su fragmento
- **THEN** la preparación se rechaza con 409 sin registrar snapshot

#### Scenario: Sin consumo de iteración
- **WHEN** la comprobación previa de fuentes rechaza una solicitud de Temario
- **THEN** el POST responde con el motivo y no reserva ni modifica la fila del temario

#### Scenario: Flujo web e histórico
- **WHEN** el curso no tiene política documental o usa WEB_ONLY
- **THEN** la comprobación previa no consulta fuentes y la generación conserva su comportamiento
