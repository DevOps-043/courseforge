## ADDED Requirements

### Requirement: Continuidad de la edición en producción
El sistema SHALL conservar el formulario abierto durante las actualizaciones del mismo curso y alcance.

#### Scenario: Regreso a la pestaña
- **WHEN** se vuelve a consultar la misma lista de lecciones y se actualizan sus archivos
- **THEN** se conservan el foco y los datos sin guardar de la lección y del perfil

#### Scenario: Fallo de guardado o de generación
- **WHEN** falla un guardado o permanece una voz en un trabajo fallido
- **THEN** no se repite indefinidamente la operación y el estado de otros trabajos puede actualizarse sin reemplazar el borrador
