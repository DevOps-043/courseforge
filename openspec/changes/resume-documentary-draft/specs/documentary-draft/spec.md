## ADDED Requirements

### Requirement: Borrador recuperable
El sistema MUST guardar los datos de autoría en el mismo artefacto sin iniciar IA.

#### Scenario: Reabrir
- **WHEN** el creador guarda y recarga la ficha
- **THEN** recupera título, descripción, público, resultados y ajustes guardados en un borrador editable

#### Scenario: Evitar sobrescrituras
- **WHEN** una edición corresponde a una versión anterior o Base ya comenzó
- **THEN** el servidor rechaza la escritura y conserva los datos vigentes
