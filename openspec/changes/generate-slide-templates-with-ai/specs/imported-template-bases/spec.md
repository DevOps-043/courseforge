## ADDED Requirements

### Requirement: Diseñar plantillas de diapositivas con IA

El sistema SHALL permitir a un administrador crear una plantilla de diapositivas a partir de una instrucción estética, generando un deck HTML completo que se valida con el mismo pipeline que una plantilla importada.

#### Scenario: Diseño nuevo
- **WHEN** un administrador describe una estética y solicita el diseño
- **THEN** se registra un trabajo en segundo plano y, al completarse, se guarda una versión nueva con procedencia (modelo, huella de la instrucción y revisión) sin almacenar la instrucción

#### Scenario: Resultado inválido
- **WHEN** el modelo devuelve JSON inválido, scripts, recursos externos o una estructura incompleta
- **THEN** se le devuelven los problemas para repararlo y, si tras los intentos sigue sin cumplir, el trabajo falla con esos problemas y la versión anterior se conserva

#### Scenario: Rediseño
- **WHEN** el administrador solicita rediseñar una plantilla generada
- **THEN** el modelo recibe la versión guardada con sus roles y máximos y se guarda una revisión nueva

#### Scenario: Autoridad y concurrencia
- **WHEN** la solicitud proviene de un rol sin permiso, de otra organización o mientras hay un trabajo en curso
- **THEN** se rechaza sin registrar ni despachar el trabajo

#### Scenario: Reserva simultánea y cuota transaccional
- **WHEN** llegan dos solicitudes al mismo tiempo para una conversación
- **THEN** solo una reserva el trabajo y se despacha; la otra recibe conflicto
- **AND** el cupo horario se conserva al terminar los trabajos y se serializa entre conversaciones del mismo actor y organización

#### Scenario: Trabajo sustituido o versión editada durante la generación
- **WHEN** termina un proveedor de un trabajo sustituido, caducado o cuyo spec de partida cambió
- **THEN** no inserta una versión nueva ni tapa el estado del trabajo vigente
- **AND** un trabajo caducado que todavía es el vigente termina FAILED con issues

#### Scenario: Diagnóstico terminal
- **WHEN** falla el despacho, falta proveedor, el HTML es inválido o ocurre un error de ejecución
- **THEN** el estado FAILED incluye metadata.issues no vacío y conserva la versión anterior

#### Scenario: HTML que oculta el contenido
- **WHEN** el HTML del modelo oculta un campo o sus contenedores mediante CSS explícito en reglas, media o estilos inline
- **THEN** se rechaza y se devuelve el problema al modelo sin guardar un diseño aceptado

#### Scenario: Falta la migración transaccional
- **WHEN** no está disponible el RPC de reserva
- **THEN** la solicitud falla antes de llamar al proveedor y no sustituye la reserva por un control local al proceso


#### Scenario: Presupuesto global del diseño
- **WHEN** configuración, proveedor, respaldo y reparaciones consumen el presupuesto global de doce minutos o el margen restante del trabajo
- **THEN** se aborta la petición en curso, no se inicia otro respaldo ni reparación y el trabajo termina FAILED con issues, conservando la versión anterior
- **AND** la cancelación no reduce las validaciones del HTML ni acepta una respuesta tardía

#### Scenario: Consulta de un trabajo abandonado
- **WHEN** un administrador autorizado consulta una plantilla cuyo último trabajo sigue PENDING tras quince minutos
- **THEN** el servidor concilia FAILED con issues mediante el RPC transaccional y devuelve el estado persistido, sin crear otro trabajo
- **AND** la conciliación conserva la identidad del actor original y no altera un trabajo ya terminado o sustituido
