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

#### Scenario: Convertir insumos de sesión en contenido educativo

- **WHEN** el worker genera los materiales de una sesión
- **THEN** el borrador de láminas y los conceptos públicos pasan por la síntesis editorial compartida con Academy antes del respaldo documental y la aprobación
- **AND** las notas, preparación, respuestas e instrumentos reservados no se envían al sintetizador ni al deck público

#### Scenario: Un borrador instruccional no es una presentación terminada

- **WHEN** el copy conserva rótulos de contenido base o las frases de organización detectadas en el piloto
- **THEN** el QA compartido rechaza esa salida, incluso si procede del fallback

#### Scenario: Copy generado fuera de presupuesto

- **WHEN** el proveedor devuelve texto o viñetas que exceden el presupuesto
- **THEN** el texto se evalúa completo y se solicita reparación dentro del plazo, sin truncar caracteres ni descartar viñetas antes del QA

#### Scenario: Recuperar contenido ya aprobado

- **WHEN** se produce, consulta o descarga el deck de una sesión aprobada
- **THEN** se usa el copy persistido y no se vuelve a solicitar síntesis al modelo
