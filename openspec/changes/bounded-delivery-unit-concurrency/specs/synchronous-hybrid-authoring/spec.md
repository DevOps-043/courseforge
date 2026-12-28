## ADDED Requirements

### Requirement: El job genera varias sesiones a la vez con un límite por operación

El job de impartición SHALL generar a la vez hasta el número de sesiones configurado para planes y para materiales, y SHALL guardar sus resultados de uno en uno sobre el último documento confirmado, sin perder el resultado de otra sesión. Un fallo que detiene el lote SHALL cancelar las sesiones en curso sin guardarlas ni consumirles un intento. La generación de agenda SHALL seguir siendo de una unidad.

#### Scenario: Límite de sesiones simultáneas
- **WHEN** una ejecución de planes tiene más sesiones pendientes que el límite configurado
- **THEN** nunca se generan más sesiones a la vez que ese límite
- **AND** todas las sesiones pendientes se procesan

#### Scenario: Guardados que terminan en otro orden
- **WHEN** varias sesiones terminan de generarse en un orden distinto al de la agenda
- **THEN** cada guardado conserva los resultados ya guardados de las demás sesiones
- **AND** la revisión del curso avanza de uno en uno

#### Scenario: Fallo que detiene el lote con sesiones en curso
- **WHEN** una sesión falla por entradas cambiadas, persistencia o acceso al proveedor mientras otras se generan
- **THEN** las demás sesiones en curso se cancelan sin guardarse ni consumir un intento
- **AND** no empieza ninguna sesión nueva en esa invocación

#### Scenario: Fallo recuperable de una sesión
- **WHEN** una sesión falla por una causa recuperable mientras otras se generan
- **THEN** las demás sesiones continúan y se guardan

#### Scenario: Fuentes documentales por sesión
- **WHEN** varias sesiones con fuentes documentales distintas se generan a la vez
- **THEN** cada generación recibe solo las fuentes de su sesión

#### Scenario: Límite de uno
- **WHEN** el límite configurado es uno
- **THEN** el job genera y guarda las sesiones en serie, como antes del cambio
