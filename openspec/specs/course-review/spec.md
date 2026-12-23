# course-review Specification

## Purpose
Permitir la consulta externa temporal de una copia del temario o las agendas.
## Requirements
### Requirement: Enlace externo de consulta
El sistema SHALL mostrar únicamente el contenido compartido mediante un enlace vigente.

#### Scenario: Consulta sin cuenta
- **WHEN** se recibe un enlace válido al temario o las sesiones
- **THEN** se muestra la copia guardada del alcance elegido sin edición, comentarios ni acceso a otras fases

#### Scenario: Acceso inválido
- **WHEN** el enlace vence, se reemplaza, se revoca o cambia la organización del curso
- **THEN** la consulta no entrega contenido

### Requirement: Selección explícita de elementos
El sistema SHALL incluir en la copia de consulta únicamente las lecciones y sesiones elegidas y sus títulos de contexto.

#### Scenario: Selección parcial
- **WHEN** se comparte una lección y una sesión
- **THEN** la consulta sin cuenta conserva sus posiciones originales y excluye el resto

#### Scenario: Selección desactualizada
- **WHEN** la selección está vacía o cambió el contenido
- **THEN** no se genera ni reemplaza el enlace

