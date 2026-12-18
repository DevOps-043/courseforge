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
