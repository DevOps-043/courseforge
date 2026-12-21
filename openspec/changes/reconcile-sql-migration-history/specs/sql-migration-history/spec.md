## ADDED Requirements

### Requirement: Historial local verificable de migraciones

La compuerta de versiones SHALL exigir composición y contenido de los grupos
ambiguos registrados. SHALL ofrecer un inventario local de archivos versionados
con huellas y registrar los volcados excluidos.

#### Scenario: Deriva de un grupo ambiguo

- **WHEN** cambia el contenido o el conjunto de archivos de una versión histórica ambigua
- **THEN** la compuerta falla incluso cuando solo queda un archivo de esa versión

#### Scenario: Inventario aprobado

- **WHEN** el historial coincide con la línea base y se solicita un inventario
- **THEN** el inventario distingue versiones ambiguas y volcados, sin emitir contenido SQL
