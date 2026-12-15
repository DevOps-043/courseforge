## Purpose

Permitir que una sesión preparada en Architect incluya preguntas interactivas aprobadas que Academy conserve y Hub pueda publicar al grupo durante la impartición.

## ADDED Requirements

### Requirement: Generación de preguntas síncronas válidas
Architect SHALL generar entre una y veinte preguntas de elección única por sesión, vinculadas a bloques existentes y fuentes aprobadas. Cada pregunta SHALL tener identidad única, enunciado de hasta 300 caracteres, entre dos y seis opciones distintas de hasta 120 caracteres, respuesta correcta válida y explicación reservada.

#### Scenario: Generación completa
- **WHEN** se generan materiales de una sesión con plan y fuentes aprobados
- **THEN** la sesión contiene preguntas válidas además de prácticas e instrumentos documentales

#### Scenario: Preguntas inválidas
- **WHEN** una pregunta tiene ID duplicado, opciones repetidas, respuesta fuera de rango, exceso de longitud, bloque ajeno o fuente no aprobada
- **THEN** se rechaza su aprobación sin guardar una preparación parcialmente válida como aprobada

### Requirement: Revisión y materiales históricos
Architect SHALL permitir al autor autorizado agregar, editar y retirar preguntas antes de aprobar. Los materiales históricos sin quizzes SHALL seguir siendo legibles, pero las nuevas aprobaciones y entregas SHALL exigir completarlos explícitamente.

#### Scenario: Cambio de pregunta aprobada
- **WHEN** el autor guarda un cambio en pregunta, opciones, respuesta o explicación
- **THEN** se invalida la aprobación de materiales y se exige nueva revisión antes de enviar

#### Scenario: Recuperación histórica
- **WHEN** se abre una sesión histórica sin quizzes
- **THEN** se conserva su contenido y se indica que debe completarse antes de nueva aprobación o entrega

#### Scenario: Regeneración pendiente
- **WHEN** el autor solicita generar los materiales pendientes de una sesión histórica sin quizzes
- **THEN** la sesión se incluye en la generación sin reiniciar sesiones completas de otras unidades

#### Scenario: Actor sin permiso
- **WHEN** un actor sin autorización del artefacto intenta modificar o enviar preguntas
- **THEN** el servidor rechaza la operación sin alterar datos

### Requirement: Entrega compatible por ambas vías
Architect SHALL incluir las preguntas aprobadas tanto en la preparación individual como en la publicación híbrida, respetando el contrato receptor y sus cuotas, sin truncar contenido.

#### Scenario: Publicación desde datos reales de autoría
- **WHEN** se construye cada tipo de paquete desde una sesión aprobada con preguntas
- **THEN** el paquete contiene las preguntas y respuestas correctas esperadas con IDs estables

#### Scenario: Reintento y límites
- **WHEN** se repite la misma preparación o se supera un límite del receptor
- **THEN** el reintento conserva la identidad y el exceso se rechaza con un error accionable sin envío parcial

### Requirement: Privacidad y publicación controlada
El flujo SHALL conservar las claves y explicaciones fuera de las proyecciones públicas y exportaciones del participante. Las preguntas importadas SHALL permanecer sin publicar hasta una acción del instructor.

#### Scenario: Recorrido autenticado
- **WHEN** el instructor abre en Hub una sesión preparada y publica una pregunta
- **THEN** el participante puede responderla sin recibir la clave ni la explicación reservada y su respuesta persiste tras recargar

#### Scenario: Quiz adicional y trabajo previo
- **WHEN** el instructor crea un quiz adicional en Hub tras importar la preparación
- **THEN** puede publicarlo por el flujo existente y una nueva importación con respuestas previas se rechaza conservando ese trabajo
