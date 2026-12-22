## ADDED Requirements

### Requirement: Herencia del perfil de producción
El sistema SHALL usar el perfil guardado de la revisión activa para iniciar la producción manual.

#### Scenario: Producción con excepción de lección
- **WHEN** se guarda un perfil de video completo y una excepción por escenas para otra lección
- **THEN** cada componente abre Avatares con su configuración efectiva sin generar medios ni editar textos

#### Scenario: Configuración individual
- **WHEN** una escena ya tiene ajustes propios
- **THEN** se conservan al abrir la lección con el perfil del curso
