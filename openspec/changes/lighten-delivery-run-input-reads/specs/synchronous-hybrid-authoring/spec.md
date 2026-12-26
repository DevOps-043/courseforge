## ADDED Requirements

### Requirement: El job comprueba entradas por unidad sin lecturas innecesarias

Antes de generar cada unidad, el job de impartición SHALL comprobar que el temario, y en materiales también el plan Nexus y las fuentes, no cambiaron desde la reserva, con las mismas huellas que la aprobación. SHALL leer solo los datos que la operación consume, y SHALL leer el documento completo del curso una vez por invocación, comprobando solo su revisión en las unidades siguientes.

#### Scenario: Temario cambiado durante la ejecución
- **WHEN** el temario aprobado cambia mientras una ejecución de planes o materiales está en curso
- **THEN** la siguiente unidad falla por entradas cambiadas sin llamar al modelo
- **AND** las unidades ya guardadas se conservan

#### Scenario: Fuentes o plan Nexus cambiados durante materiales
- **WHEN** cambian las fuentes aprobadas o el plan Nexus mientras se generan materiales
- **THEN** la siguiente unidad falla por entradas cambiadas sin llamar al modelo

#### Scenario: Otra edición sustituye la ejecución
- **WHEN** otra edición guarda el curso entre dos unidades de la misma invocación
- **THEN** la siguiente unidad falla sin llamar al modelo y no sobrescribe la edición

#### Scenario: Unidades consecutivas en la misma invocación
- **WHEN** una invocación genera varias unidades seguidas sin ediciones externas
- **THEN** cada unidad parte del documento que incluye todas las unidades confirmadas antes
- **AND** el documento completo del curso se lee una sola vez en la invocación

#### Scenario: Datos que la operación no consume
- **WHEN** el job comprueba las entradas de una unidad de plan
- **THEN** no lee el paquete de materiales, la curación, las fuentes ni el plan Nexus
- **AND** cuando la unidad es de materiales tampoco lee el paquete de materiales

#### Scenario: Curso de otra organización
- **WHEN** la ejecución apunta a un curso que no pertenece a su organización
- **THEN** la comprobación falla antes de leer tablas sin organización y no se genera contenido
