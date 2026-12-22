# heygen-scene-presets Specification

## Purpose
Reutilizar los ajustes de las escenas de HeyGen dentro del curso sin alterar los guiones ni los nombres.
## Requirements
### Requirement: Presets compartidos por curso
El sistema SHALL reutilizar configuración de producción sin copiar contenido editorial.

#### Scenario: Aplicación explícita
- **WHEN** se aplica a una escena, pendientes o lección
- **THEN** solo cambian los ajustes de las escenas activas del alcance y se preservan guiones y nombres

#### Scenario: Predeterminado
- **WHEN** se abre una lección con escenas sin modalidad o se inserta una escena
- **THEN** se propone el predeterminado del curso sin sustituir modalidades existentes

#### Scenario: Aislamiento
- **WHEN** una solicitud intenta elegir otra organización o curso mediante el cuerpo
- **THEN** se rechaza y la autoridad se deriva del componente autorizado

### Requirement: Herencia del perfil de producción
El sistema SHALL usar el perfil guardado de la revisión activa para iniciar la producción manual.

#### Scenario: Producción con excepción de lección
- **WHEN** se guarda un perfil de video completo y una excepción por escenas para otra lección
- **THEN** cada componente abre Avatares con su configuración efectiva sin generar medios ni editar textos

#### Scenario: Configuración individual
- **WHEN** una escena ya tiene ajustes propios
- **THEN** se conservan al abrir la lección con el perfil del curso

