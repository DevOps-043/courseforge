## ADDED Requirements

### Requirement: Revisión localizada de materiales
El sistema SHALL mantener la verificación completa del contenido corregido y separar propuestas de evidencia.

#### Scenario: Varios textos rechazados
- **WHEN** existen propuestas que coinciden exactamente con campos permitidos de la sesión
- **THEN** se verifican las correcciones sin cambiar referencias y se audita la sesión antes del guardado

#### Scenario: Reintento individual
- **WHEN** una sesión se encola individualmente desde una ejecución detenida
- **THEN** no se inician las demás sesiones pendientes salvo petición explícita
