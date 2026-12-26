## ADDED Requirements

### Requirement: Reanudación de materiales híbridos incompletos
El sistema SHALL conservar los resultados vigentes y distinguir los materiales generados de los validados.

#### Scenario: Refuerzo aislado
- **WHEN** el auditor identifica solo el contenido del refuerzo aplicable
- **THEN** se revisa de nuevo la sesión completa tras ajustar el refuerzo sin regenerar las diapositivas

#### Scenario: Cobertura insuficiente
- **WHEN** una lección sin otros errores carece de referencias suficientes
- **THEN** se elige un componente para corregir la cobertura en lugar de repetir una validación idéntica

#### Scenario: Intentos agotados
- **WHEN** todas las lecciones pendientes han agotado sus intentos
- **THEN** el resumen muestra el límite y deshabilita la reanudación global
