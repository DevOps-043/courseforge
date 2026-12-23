## ADDED Requirements

### Requirement: Selección explícita de elementos
El sistema SHALL incluir en la copia de consulta únicamente las lecciones y sesiones elegidas y sus títulos de contexto.

#### Scenario: Selección parcial
- **WHEN** se comparte una lección y una sesión
- **THEN** la consulta sin cuenta conserva sus posiciones originales y excluye el resto

#### Scenario: Selección desactualizada
- **WHEN** la selección está vacía o cambió el contenido
- **THEN** no se genera ni reemplaza el enlace
