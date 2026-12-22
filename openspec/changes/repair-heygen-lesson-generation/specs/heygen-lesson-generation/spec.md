## ADDED Requirements

### Requirement: Generación de lecciones completas
El sistema SHALL conservar el guion y la elección explícita de medios.

#### Scenario: Guion largo
- **WHEN** el video completo supera 5000 caracteres y el audio cabe en el límite
- **THEN** se sintetizan partes y se envía una pista única al avatar

#### Scenario: Tiempo de espera de voz
- **WHEN** Starfish no responde a tiempo durante la narración
- **THEN** se indica la parte afectada y se conservan las anteriores para un reintento explícito

#### Scenario: Escenas pendientes
- **WHEN** se aplica una modalidad a las pendientes
- **THEN** las escenas previamente configuradas y eliminadas se conservan

#### Scenario: Unión de audio en el worker CommonJS
- **WHEN** el worker empaquetado recibe varias partes de voz
- **THEN** usa el FFmpeg del compositor instalado sin depender de import.meta.url

#### Scenario: Saldo de video completo
- **WHEN** la estimación con margen supera el saldo API
- **THEN** se detiene el envío antes de la operación facturable y se conserva la voz existente

#### Scenario: Rechazo del proveedor
- **WHEN** HeyGen rechaza el video después de recibirlo
- **THEN** el monitor abierto actualiza el estado y muestra la causa sin reenviar la generación
