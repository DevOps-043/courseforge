## ADDED Requirements

### Requirement: Plantilla e imágenes en la presentación de sesión

El sistema SHALL permitir elegir la plantilla HTML de la organización y la generación de imágenes con IA al producir la presentación de una sesión, con la misma resolución de plantillas que Academy.

#### Scenario: Producir con plantilla e imágenes
- **WHEN** un autor produce la presentación de una sesión aprobada con una plantilla `PACKAGED` de su organización y con imágenes
- **THEN** se guarda de inmediato el deck con la plantilla aplicada y las imágenes se generan en segundo plano
- **AND** al completarse se reemplaza el deck solo si sigue siendo la versión despachada

#### Scenario: Plantilla ajena o no lista
- **WHEN** el identificador de plantilla no pertenece a la organización de la sesión o no está empaquetado
- **THEN** se rechaza la producción sin modificar el deck guardado

#### Scenario: Imágenes no disponibles
- **WHEN** no hay clave del proveedor, ninguna imagen se genera o el QA con imágenes falla
- **THEN** se conserva el deck sin imágenes y se informa el motivo para reintentar

#### Scenario: Lectura del deck guardado
- **WHEN** se consulta, previsualiza o descarga la presentación
- **THEN** se sirve el snapshot solo si su checksum coincide y los materiales aprobados siguen vigentes, con una CSP que admite imágenes del storage del proyecto y ningún otro origen externo

#### Scenario: Dos producciones pendientes con el mismo HTML
- **WHEN** un autor cambia la plantilla mientras la producción anterior sigue pendiente de ajuste
- **THEN** cada producción tiene un identificador de trabajo distinto aunque el HTML esté vacío
- **AND** el worker anterior devuelve SKIPPED y no sobrescribe las opciones ni el contenido de la producción nueva
