## ADDED Requirements

### Requirement: El prompt de cada sesión envía solo el contexto que la sesión usa

Al generar planes o materiales de una sesión, el sistema SHALL enviar al modelo el contrato de salida una sola vez, por el canal de salida estructurada del proveedor. SHALL incluir las lecciones que la sesión cubre o puede vincular, un esquema compacto de todas las sesiones y los objetivos de las sesiones adyacentes, sin la agenda completa ni lecciones ajenas a la sesión. La generación de agenda SHALL conservar el temario y la agenda completos.

#### Scenario: Contrato de salida sin duplicar
- **WHEN** se genera una agenda, un plan o los materiales de una sesión
- **THEN** el modelo recibe el esquema de salida por la salida estructurada del proveedor
- **AND** el texto del prompt no repite ese esquema

#### Scenario: Plan híbrido con vínculos a lecciones asíncronas
- **WHEN** se genera el plan de una sesión híbrida que puede vincular lecciones asíncronas del recorrido
- **THEN** el prompt incluye las lecciones cubiertas y todas las vinculables
- **AND** no incluye las demás lecciones del curso

#### Scenario: Materiales de una sesión con plan aprobado
- **WHEN** se generan los materiales de una sesión
- **THEN** el prompt incluye las lecciones cubiertas y las que el plan vincula o usa para el quiz

#### Scenario: Continuidad entre sesiones
- **WHEN** se genera el plan o los materiales de una sesión intermedia
- **THEN** el prompt incluye el título y la duración de todas las sesiones y los objetivos de la anterior y la siguiente
- **AND** no incluye la cobertura ni la evidencia de las demás sesiones

#### Scenario: Generación de agenda
- **WHEN** se genera la agenda del curso
- **THEN** el prompt conserva el temario completo y la agenda previa

#### Scenario: Validación con el curso completo
- **WHEN** el modelo devuelve un plan o materiales
- **THEN** las validaciones usan el temario y la agenda completos, igual que antes del cambio
