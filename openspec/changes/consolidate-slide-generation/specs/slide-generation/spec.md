## ADDED Requirements

### Requirement: Creación visual compartida

La producción SHALL crear las presentaciones de Academy y de sesión mediante
una única función de generación que recibe el origen y dirige planificación,
compilación y QA.

#### Scenario: Compilar un spec visual admitido

- **WHEN** se produce una presentación de sesión o se ejecuta un trabajo de Academy
- **THEN** el origen se entrega al mismo orquestador y el HTML y el informe de QA se calculan sobre el mismo spec visual resuelto

#### Scenario: Materiales de sesión aprobados

- **WHEN** se produce o recupera una presentación de sesión
- **THEN** se conservan el contenido proyectable aprobado, la paginación, la identidad de versión y el bloqueo de preview ante un error de QA

#### Scenario: Confirmación de un deck nuevo de sesión

- **WHEN** se guarda una presentación recién creada
- **THEN** se verifica el HTML persistido contra el resultado de la misma invocación del generador

#### Scenario: Materiales de sesión con respuesta estructurada

- **WHEN** OpenAI genera conceptos y láminas de una sesión síncrona
- **THEN** el esquema estricto requiere `blockId` y permite `null` cuando no hay bloque asociado. El material guardado omite ese campo cuando su valor es `null`

#### Scenario: Puntos largos en una lámina de sesión

- **WHEN** un punto aprobado excede el presupuesto de una viñeta
- **THEN** se muestra como texto continuo y el paginado conserva las palabras, su orden y sus referencias dentro del presupuesto de cada página

#### Scenario: Ejecución del trabajo Academy

- **WHEN** Academy recibe una solicitud válida
- **THEN** se mantiene la respuesta de cola y la ejecución local o en Netlify usa la misma ruta de generación con las guardas de producción vigentes
