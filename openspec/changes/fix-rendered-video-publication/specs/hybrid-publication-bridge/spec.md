## ADDED Requirements

### Requirement: Consumidor de integridad del despliegue web
El despliegue SHALL ofrecer un consumidor de la cola de integridad existente,
habilitado explícitamente por HYPERFRAMES_VIDEO_INTEGRITY_WORKER_ENABLED=true.
SHALL exigir invocación programada para el dispatcher y firma/nonce para el
background. SHALL consumir un solo claim por ejecución y conservar verificación
de linaje, tenant, tamaño y SHA-256, leases y reintentos actuales.

#### Scenario: Contrato de invocación programada
- **WHEN** Netlify entrega el cuerpo JSON con next_run sin método ni cabeceras HTTP
- **THEN** el dispatcher valida el cuerpo y despacha si está habilitado, sin exigir campos HTTP ajenos al contrato
- **AND** conserva el registro de cron que impide invocar la función por URL pública

#### Scenario: MP4 pendiente
- **WHEN** termina una importación y el asset no tiene checksum o método verificado
- **THEN** publicación lo rechaza y el consumidor habilitado procesa la cola

#### Scenario: MP4 verificado
- **WHEN** el worker verifica el objeto y persiste evidencia por el RPC existente
- **THEN** un video válido puede prepararse y transferirse sin aprobar QA automáticamente

#### Scenario: Fallo o cancelación
- **WHEN** el archivo es inválido o se agota el tiempo de ejecución
- **THEN** no se fabrica integridad y se conserva la política de reintento o fallo del lease

#### Scenario: Proveedores externos
- **WHEN** una referencia válida de YouTube o Vimeo pasa por publicación
- **THEN** conserva la resolución de proveedor e ID sin consumir Storage
