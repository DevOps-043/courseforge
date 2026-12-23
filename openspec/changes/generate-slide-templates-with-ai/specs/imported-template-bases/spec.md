## ADDED Requirements

### Requirement: Diseñar plantillas de diapositivas con IA

El sistema SHALL permitir a un administrador crear una plantilla de diapositivas a partir de una instrucción estética, generando un deck HTML completo que se valida con el mismo pipeline que una plantilla importada.

#### Scenario: Diseño nuevo
- **WHEN** un administrador describe una estética y solicita el diseño
- **THEN** se registra un trabajo en segundo plano y, al completarse, se guarda una versión nueva con procedencia (modelo, huella de la instrucción y revisión) sin almacenar la instrucción

#### Scenario: Resultado inválido
- **WHEN** el modelo devuelve JSON inválido, scripts, recursos externos o una estructura incompleta
- **THEN** se le devuelven los problemas para repararlo y, si tras los intentos sigue sin cumplir, el trabajo falla con esos problemas y la versión anterior se conserva

#### Scenario: Rediseño
- **WHEN** el administrador solicita rediseñar una plantilla generada
- **THEN** el modelo recibe la versión guardada con sus roles y máximos y se guarda una revisión nueva

#### Scenario: Autoridad y concurrencia
- **WHEN** la solicitud proviene de un rol sin permiso, de otra organización o mientras hay un trabajo en curso
- **THEN** se rechaza sin registrar ni despachar el trabajo
