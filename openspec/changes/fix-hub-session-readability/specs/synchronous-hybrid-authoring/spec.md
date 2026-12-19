## ADDED Requirements

### Requirement: Contenido de sesión sin identificadores internos
El sistema SHALL mostrar y guardar el texto de planes y materiales de sesión con nombres de lecciones y fuentes en lugar de identificadores internos, sin modificar los identificadores estructurales.

#### Scenario: Versión histórica con IDs
- **WHEN** el editor abre materiales que citan `lesson-1-1` o el UUID de una fuente
- **THEN** los campos muestran el título de la lección o de la fuente, avisan del reemplazo y lo persisten solo al guardar

#### Scenario: Citas formadas solo por identificadores
- **WHEN** un texto contiene `[uuid; uuid]` o restos vacíos como `[; ]`
- **THEN** la vista previa, la guía exportada y la generación nueva los retiran sin dejar conectores colgantes

#### Scenario: Generación que copia IDs del contexto
- **WHEN** el modelo devuelve IDs de lección o fuente en texto libre
- **THEN** la salida se normaliza antes de validarse y `id`, `blockId`, `lessonId` y `sourceRefs` permanecen intactos
