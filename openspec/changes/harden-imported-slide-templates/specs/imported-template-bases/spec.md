## ADDED Requirements

### Requirement: Selección de diseños importados por propósito y capacidad

El sistema SHALL elegir, para cada diapositiva, un diseño importado cuyo propósito corresponda a su tipo y cuyos campos de contenido se llenen exactamente, sin dejar campos vacíos ni con texto de muestra.

#### Scenario: Propósito inferido y editable
- **WHEN** se analiza un HTML con secciones identificadas (por ejemplo `apertura`, `comparacion`, `cierre`)
- **THEN** cada diseño recibe el propósito inferido de su `id` o, si no hay pista, de sus clases, y la persona puede cambiarlo antes de guardar

#### Scenario: Contenido general
- **WHEN** una diapositiva de contenido general se genera con una plantilla que tiene diseños de comparación, proceso o pregunta
- **THEN** no se usan esos diseños; se usa uno general cuyo número de campos coincide con sus textos

#### Scenario: Texto que excede la plantilla
- **WHEN** el texto no cabe en ningún diseño apto
- **THEN** se pagina por oraciones si todas las páginas caben, y si no se reescribe con IA hacia el diseño más cercano
- **AND** lo que aún no cabe se informa como error de QA con la diapositiva, sin truncar

#### Scenario: QA con plantilla importada
- **WHEN** se valida un deck con plantilla importada
- **THEN** la densidad se mide con la capacidad de los campos de la plantilla y no con los presupuestos de la base
