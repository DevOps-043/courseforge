## ADDED Requirements

### Requirement: Recuperación documental
El sistema SHALL mantener la validación literal y el plazo al recuperar Base.

#### Scenario: Cita inválida
- **WHEN** falla una cita en Base, Temario o Plan y queda tiempo
- **THEN** se permite una corrección de la revisión sobre la misma salida

#### Scenario: Contenido insuficiente
- **WHEN** Base carece de respaldo y queda tiempo
- **THEN** se reescribe una vez con público, resultados, fuentes y los campos rechazados identificados por el auditor, con un prompt documental específico y sin reutilizar las instrucciones comerciales de la plantilla
- **AND** si existe otro modelo configurado se intenta primero para la reescritura, y la nueva salida se verifica antes de guardar
- **AND** la salida rechazada y el comentario del auditor solo se usan en memoria durante la recuperación, sin persistirlos ni registrarlos

#### Scenario: Generación con fuentes propias
- **WHEN** se genera Base con una política documental
- **THEN** el esquema y las instrucciones solicitan títulos, objetivos, público, beneficios de aprendizaje y enfoque dentro del alcance documentado, sin exigir comparaciones de mercado ni garantías externas
- **AND** la auditoría exige respaldo de las afirmaciones factuales de todos los campos y citas literales, reconociendo las decisiones editoriales y de autoría

#### Scenario: Rechazo definitivo
- **WHEN** falla la revisión final
- **THEN** se muestra un diagnóstico seguro y se permite editar con revisión vigente sin perder lotes compatibles

#### Scenario: Editar una Base documental generada
- **WHEN** el autor modifica nombres, objetivos o descripción de una Base generada
- **THEN** se valida la Base completa con las reglas estructurales y las fuentes vigentes, se guarda el texto editado con un nuevo recibo vinculado al contenido exacto y se permite avanzar si la Base está aprobada
- **AND** una revisión inválida, un cambio concurrente o una fuente desactualizada conserva el contenido anterior y comunica el motivo

#### Scenario: Cita parafraseada y edición rechazada
- **WHEN** la revisión de Base cita una frase ausente
- **THEN** el único reintento puede seleccionar una frase literal por índice y se comprueba otra vez toda la salida
- **AND** ante falta de respaldo se comunica la sección reconocida sin revelar el texto del auditor, y ante objetivos inválidos se indican las posiciones y verbos permitidos

#### Scenario: Navegación de autor
- **WHEN** la Base ya está aprobada y el autor no tiene edición ni guardado pendientes
- **THEN** puede continuar a Estructura sin recibir controles de aprobación

#### Scenario: Base con afirmaciones identificadas desde el primer intento
- **WHEN** hay frases citables en la Base documental generada o editada
- **THEN** el auditor recibe las frases numeradas desde la primera revisión y el servidor obtiene el texto exacto del índice elegido
- **AND** si el índice no existe se permite como máximo la corrección de cita ya prevista, sin emitir recibo ante un segundo fallo

#### Scenario: Referencias a fragmentos originales
- **WHEN** se comprueba una Base con frases citables
- **THEN** la IA selecciona parejas de índices de afirmación y fragmento, y el servidor reconstruye identificador y cita de la fuente vigente antes de validar y persistir
- **AND** no se acepta una referencia inexistente, un fragmento insuficiente ni un rechazo de respaldo
