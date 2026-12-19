## ADDED Requirements

### Requirement: Ejecuciones terminadas liberan su instantánea

El sistema SHALL descartar la instantánea privada de una ejecución de impartición cuando esta
termina o se cancela, y SHALL conservarla mientras la ejecución pueda reclamarse, reanudarse o
reintentarse.

#### Scenario: Ejecución completada

- **WHEN** una ejecución pasa a completada
- **THEN** su instantánea queda vacía
- **AND** se conservan la fila, el estado, las unidades y el error

#### Scenario: Ejecución cancelada por edición o por solicitud

- **WHEN** una edición del curso o una cancelación explícita cancela la ejecución
- **THEN** su instantánea queda vacía
- **AND** un resultado tardío de esa ejecución sigue rechazado sin cambiar la revisión

#### Scenario: Ejecución en pausa, fallida o con reintentos pendientes

- **WHEN** una ejecución queda en pausa, fallida o vuelve a la cola por reintentos pendientes
- **THEN** conserva su instantánea para reanudar o reintentar

#### Scenario: Ejecuciones terminadas antes del cambio

- **WHEN** se aplica la migración
- **THEN** las ejecuciones ya completadas o canceladas liberan su instantánea
- **AND** las ejecuciones activas no cambian
