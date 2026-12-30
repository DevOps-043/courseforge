## ADDED Requirements

### Requirement: Invalidación documental durante eliminación
El sistema SHALL permitir invalidar exclusivamente marcas sin exigir el temario recién eliminado, conservando la confirmación y atomicidad existentes.

#### Scenario: Curso documental avanzado
- **GIVEN** curso DOCUMENTS_ONLY o DOCUMENTS_AND_WEB con temario, curación PHASE2_APPROVED y materiales PHASE3_APPROVED
- **WHEN** se confirma el manifiesto vigente
- **THEN** devuelve DELETED y elimina las filas dependientes

#### Scenario: Compatibilidad histórica
- **GIVEN** curso WEB_ONLY o sin fuentes
- **WHEN** se confirma su eliminación
- **THEN** devuelve DELETED

#### Scenario: Marcas sin cambio sustantivo
- **GIVEN** fila aprobada con contexto inválido
- **WHEN** solo cambian upstream_dirty y upstream_dirty_source, opcionalmente updated_at
- **THEN** se permite la actualización

#### Scenario: Generación y aprobación protegidas
- **GIVEN** contexto documental inválido
- **WHEN** se inserta, se entra en PHASE2_APPROVED, PHASE3_GENERATING o PHASE3_APPROVED, o se reinicia generación
- **THEN** el guard conserva su error y revierte la escritura

#### Scenario: Diagnóstico seguro
- **WHEN** PostgreSQL rechaza la eliminación
- **THEN** el log correlacionado conserva código y message sin detail y la UI mantiene el mensaje seguro
