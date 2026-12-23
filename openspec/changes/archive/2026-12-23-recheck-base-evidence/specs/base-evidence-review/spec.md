## ADDED Requirements

### Requirement: Recuperación del respaldo documental
El sistema SHALL permitir comprobar una Base documental sin cambiar los textos ni conceder aprobación automática.

#### Scenario: Falta respaldo vigente
- **WHEN** el servidor rechaza la aprobación por respaldo vencido
- **THEN** la revisión ofrece verificar con las fuentes actuales y mantiene la aprobación como acción separada

#### Scenario: Revisión sin confirmar
- **WHEN** la versión cambió o falta autorización o evidencia
- **THEN** la interfaz conserva el diagnóstico y no anuncia la aprobación
