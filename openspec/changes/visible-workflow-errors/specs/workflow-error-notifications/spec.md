Estado: requisitos propuestos para el panel futuro; Entrega 0 solo activa Sonner
y mitiga avisos de sondeo. Estos requisitos no se presentan como implementados.

## ADDED Requirements

### Requirement: Presentación contextual persistente
El sistema SHALL mostrar errores reportados por los flujos integrados en una
región superior derecha independiente del scroll y de los contenedores de UI.

#### Scenario: Error durante un flujo
- **WHEN** una operación integrada reporta un error
- **THEN** aparece un aviso con el nombre del flujo y su mensaje
- **AND** permanece hasta su cierre manual durante la navegación interna

#### Scenario: Repetición y acumulación
- **WHEN** se repite la misma ocurrencia de recurso y operación
- **THEN** se conserva un solo aviso abierto
- **AND** los mensajes distintos siguen accesibles mediante scroll del panel

### Requirement: Reporte explícito y contrato de ocurrencia
El sistema SHALL reportar desde catch o rama de fallo, con flujo, operación,
tipo de caso, mensaje seguro, recurso e identidad de intento/transición.
Un ID de solicitud SHALL incluirse solo si existe. Los espejos genéricos de estado
mediante useEffect SHALL requerir una excepción justificada individualmente.

#### Scenario: Dos cursos con el mismo mensaje
- **WHEN** dos recursos producen errores con el mismo texto
- **THEN** sus ocurrencias y cierres siguen siendo independientes

#### Scenario: Racha de errores en sondeo
- **WHEN** una consulta falla sucesivamente
- **THEN** se emite un solo aviso con identidad estable del recurso
- **AND** cerrar el aviso no lo reabre en la misma racha ni altera el sondeo
- **AND** una consulta correcta habilita el aviso de una racha posterior

### Requirement: Mecanismo único y aceptación humana
El sistema SHALL dirigir todos los errores del alcance habilitado al panel sin
fallback a Sonner por opciones o contenido enriquecido. Sonner SHALL conservar
éxito, información y carga. El piloto de Fase 2 SHALL requerir aceptación humana
antes de continuar con HeyGen y Publicación.

#### Scenario: Resultado de operación sin confirmar
- **WHEN** el contrato existente no acredita si terminó una operación
- **THEN** el aviso usa redacción neutral y no autoriza repetirla automáticamente

### Requirement: Accesibilidad y separación de mensajes
El sistema SHALL permitir lectura y cierre por teclado sin bloquear la página.

#### Scenario: Pantalla pequeña y overlays
- **WHEN** hay avisos con un overlay abierto o a 320 px de ancho
- **THEN** los errores siguen visibles, legibles y cerrables sin overflow horizontal

#### Scenario: Mensajes locales y éxito
- **WHEN** se informa un error también junto al campo afectado
- **THEN** se conserva esa ayuda local
- **AND** los éxitos e información mantienen su semántica temporal
