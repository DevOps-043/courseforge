## ADDED Requirements

### Requirement: Sesión híbrida ejecutable
El servidor SHALL validar tiempos, referencias y entregables antes de entregar.

#### Scenario: Revisión de material
- **WHEN** el material contiene alertas o preguntas incompletas
- **THEN** el editor informa el defecto y se impide aprobarlo

#### Scenario: Guía y presentación
- **WHEN** se consulta la guía
- **THEN** se agrupan preparación, bloques y cierre sin exponer soluciones en la presentación

### Requirement: Coherencia de la proyección por audiencia
La guía SHALL mantener la solución en su bloque sin repetirla en la rúbrica.
La presentación SHALL preferir cortes entre oraciones cuando la distribución
completa respete los límites del diseño.

#### Scenario: Caso con varias oraciones y una tasa
- **WHEN** una oración con una cifra puede trasladarse íntegra a la siguiente lámina
- **THEN** se conserva la cifra junto a su contexto y no se pierde ninguna palabra

#### Scenario: Mismo texto de solución en el instrumento y la actividad
- **WHEN** se prepara la guía
- **THEN** se muestra una sola vez y se conserva el resto de la retroalimentación
