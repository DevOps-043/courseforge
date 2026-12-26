## ADDED Requirements

### Requirement: Recuperación documental de materiales agotados

El sistema SHALL conservar los intentos registrados y exigir respaldo verificable al recuperar materiales.

#### Scenario: Objeción de materiales localizada

- **WHEN** una segunda revisión omite una afirmación cuestionada
- **THEN** se conserva el rechazo sin emitir constancia

#### Scenario: Revisor recupera pendientes

- **WHEN** un revisor amplía lecciones agotadas de cinco intentos en Academy o recupera una ejecución fallida de Hub
- **THEN** Academy permite dos intentos adicionales sin generarlos automáticamente o Hub reserva los pendientes conservando el contenido vigente
