## ADDED Requirements

### Requirement: Agenda editable
Architect SHALL proponer una agenda local con los ajustes de Base sin sobrescribir trabajo.

#### Scenario: Taller complementario
- **WHEN** hay cuatro sesiones de noventa minutos
- **THEN** se proponen cuatro encuentros de esa duración y todas las lecciones compartidas

#### Scenario: Destino ausente
- **WHEN** se elige una modalidad sin tramo disponible
- **THEN** se crea el destino o se indica el impedimento junto al selector

#### Scenario: Persistencia
- **WHEN** se abre una agenda guardada
- **THEN** se conserva hasta que el autor confirma la sustitución y guarda

#### Scenario: Versión en vivo
- **WHEN** se solicita la versión en vivo de la clase
- **THEN** todas las lecciones quedan en Hub y solo la primera se comparte con Academy

#### Scenario: Cambio de temario
- **WHEN** el autor sustituye una agenda obsoleta
- **THEN** se exige la huella aprobada vigente y se invalidan las dependencias
