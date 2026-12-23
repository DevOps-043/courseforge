## ADDED Requirements

### Requirement: Localizar un rechazo sin revelar material reservado

El sistema SHALL conservar el rechazo de respaldo e identificar solo rutas
existentes del material. El diagnostico del autor SHALL incluir el texto del
campo solo si es un titulo o punto publico de una diapositiva.

#### Scenario: Rechazo de una diapositiva publica

- **WHEN** la revision rechaza un punto publico de una diapositiva
- **THEN** el diagnostico identifica su ruta y el texto validado en servidor
- **AND** no se guarda el material rechazado ni el motivo libre del proveedor

#### Scenario: Rechazo de un campo reservado

- **WHEN** el campo rechazado es una solucion, respuesta o nota reservada
- **THEN** el diagnostico muestra solo la ruta existente, sin su contenido
