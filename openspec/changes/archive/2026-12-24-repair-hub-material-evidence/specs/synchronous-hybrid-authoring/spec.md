## ADDED Requirements

### Requirement: Corrección de respaldo de materiales de Hub
El sistema SHALL revisar el material final y distinguir un rechazo documental de una ejecución en curso.

#### Scenario: Rechazo tras ajuste editorial
- **WHEN** el material corregido editorialmente falla por falta de respaldo y queda tiempo suficiente
- **THEN** se permite una corrección documental guiada por campos verificados y se vuelve a auditar antes de guardar

#### Scenario: Rechazo persistente
- **WHEN** la revisión vuelve a rechazar la sesión
- **THEN** la sesión queda sin confirmar y al finalizar con fallo QA mantiene el bloqueo sin indicar que Hub sigue generando
