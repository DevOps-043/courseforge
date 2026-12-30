Estado: base compartida de Fase 1 implementada sin consumidores de negocio.
La cobertura de flujos sigue propuesta para fases posteriores; no se afirma
que sus errores ya lleguen al panel. Entrega 0 mantiene Sonner sin cambios.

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
- **AND** el contador de esa tarjeta aumenta sin otra alta accesible
- **AND** las ocurrencias distintas siguen accesibles mediante scroll del panel

### Requirement: Reporte explícito y contrato de ocurrencia
El sistema SHALL reportar desde catch o rama de fallo, con flujo, operación,
tipo de caso, mensaje seguro, recurso e identidad de intento/transición.
Un ID de solicitud SHALL incluirse solo si existe y está destinado al usuario.
La clave SHALL usar flow, operation, resource.type y resource.id, nunca texto.
El tipo SHALL ser failure o unconfirmed; validation queda fuera de v1.
El consumidor SHALL sellar contexto al iniciar y resolver en el éxito;
no SHALL emitir desde useEffect observando estado de error.

#### Scenario: Dos cursos con el mismo mensaje
- **WHEN** dos recursos producen errores con el mismo texto
- **THEN** sus ocurrencias y cierres siguen siendo independientes

#### Scenario: Racha de errores en sondeo
- **WHEN** una consulta falla sucesivamente
- **THEN** se emite un solo aviso con identidad estable del recurso
- **AND** cerrar el aviso no lo reabre en la misma racha ni altera el sondeo
- **AND** una consulta correcta habilita el aviso de una racha posterior

#### Scenario: Cierre e intento nuevo
- **WHEN** se cierra una racha y llegan más fallos del mismo intento
- **THEN** no reaparece la tarjeta
- **AND** un éxito seguido de fallo o un attempt distinto permite otra alta

### Requirement: Mecanismo único y aceptación humana
El sistema SHALL dirigir todos los errores del alcance habilitado al panel sin
fallback a Sonner por opciones o contenido enriquecido. Sonner SHALL conservar
éxito, información y carga. El piloto de Fase 2 SHALL requerir aceptación humana
antes de continuar con HeyGen y Publicación.

#### Scenario: Resultado de operación sin confirmar
- **WHEN** el contrato existente no acredita si terminó una operación
- **THEN** el aviso usa redacción neutral y no autoriza repetirla automáticamente
- **AND** usa «No pudimos confirmar el resultado. Consulta el estado antes de repetir la operación.»

### Requirement: Accesibilidad y separación de mensajes
El sistema SHALL permitir lectura y cierre por teclado sin bloquear la página.

#### Scenario: Pantalla pequeña y overlays
- **WHEN** hay avisos con un overlay abierto o a 320 px de ancho
- **THEN** los errores siguen visibles, legibles y cerrables sin overflow horizontal

#### Scenario: Mensajes locales y éxito
- **WHEN** se informa un error también junto al campo afectado
- **THEN** se conserva esa ayuda local
- **AND** los éxitos e información mantienen su semántica temporal

### Requirement: Frontera verificada de identidad
El sistema SHALL recibir usuario y organización del servidor en los seis layouts
admin, architect y builder, globales y tenant. Platform SHALL permanecer fuera de
v1. Global SHALL validar cf_active_org con resolveTenantContextByOrganizationId;
ausencia o fallo SHALL producir null sin modificar cookies o sesión.

#### Scenario: Cambio de identidad o respuesta tardía
- **WHEN** cambia usuario u organización
- **THEN** se vacían las ocurrencias antes de mostrarlas en el nuevo contexto
- **AND** se descartan reportes sellados con el contexto anterior, incluso A→B→A

#### Scenario: Navegación y desmontaje
- **WHEN** no queda ninguna frontera montada
- **THEN** el panel se oculta y rechaza reportes conservando sus rachas en memoria
- **AND** la misma identidad restaura el estado sin anuncios nuevos
- **AND** una recarga completa inicia el estado vacío y SSR ofrece snapshot vacío estable

### Requirement: Capas y anuncios de altas
El sistema SHALL usar una sola región aria-live polite que anuncie únicamente
altas, sin role=alert por tarjeta, robo de foco o anuncios de contador/cierre.
El panel SHALL usar popover manual y portal al diálogo modal activo por orden
de apertura, gestionando cierre y eliminación del anfitrión.

#### Scenario: Dos diálogos y cambio de anfitrión
- **WHEN** dos diálogos se abren en orden contrario al DOM
- **THEN** el panel sigue el último abierto y conserva sus controles accesibles
- **AND** al cerrar o eliminar ese diálogo pasa al modal restante sin repetir anuncios

#### Scenario: Capacidad y texto seguro
- **WHEN** se acumulan avisos o un mensaje contiene etiquetas HTML
- **THEN** no se descartan tarjetas por un límite silencioso y la lista tiene scroll propio
- **AND** las etiquetas se muestran literalmente, sin ejecutar HTML
