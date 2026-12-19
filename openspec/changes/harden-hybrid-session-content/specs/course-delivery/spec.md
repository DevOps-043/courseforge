## ADDED Requirements

### Requirement: Sesión híbrida ejecutable
El servidor SHALL validar tiempos, referencias y entregables antes de entregar.

#### Scenario: Revisión de material
- **WHEN** el material contiene alertas o preguntas incompletas
- **THEN** el editor informa el defecto y se impide aprobarlo

#### Scenario: Guía y presentación
- **WHEN** se consulta la guía
- **THEN** se agrupan preparación, bloques y cierre sin exponer soluciones en la presentación
