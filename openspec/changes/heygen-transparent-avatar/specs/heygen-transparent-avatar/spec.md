## ADDED Requirements

### Requirement: Transparencia del avatar de producción

El sistema SHALL permitir seleccionar fondo transparente para Video completo y
Clips por escena, en el flujo manual y en automatización.

#### Scenario: Generar una capa transparente

- **WHEN** el usuario activa fondo transparente y genera una toma completa o selecciona escenas de avatar
- **THEN** cada trabajo de avatar solicita WebM a HeyGen y conserva el formato al importar el medio

#### Scenario: Generar con fondo configurado o avatar incompatible

- **WHEN** la solicitud WebM incluye un fondo o el catálogo declara que un avatar seleccionado no admite separación de fondo
- **THEN** el sistema identifica el conflicto antes de generar locución o video para la solicitud

#### Scenario: Resultado opaco con un formato distinto

- **WHEN** un trabajo de avatar configurado para WebM devuelve un MP4
- **THEN** el trabajo se marca como fallido y el archivo no se incorpora a la composición

#### Scenario: WebM sin transparencia real

- **WHEN** el proveedor devuelve un WebM sin píxeles transparentes en los fotogramas decodificados
- **THEN** el trabajo se marca como fallido antes de registrar el medio

#### Scenario: Perfil automático aplicado a escenas existentes

- **WHEN** se despacha un perfil transparente con clips MP4 completados
- **THEN** se regeneran esos clips con WebM, conservando la voz sincronizada y los clips existentes en WebM

#### Scenario: Flujo histórico

- **WHEN** el usuario conserva la configuración predeterminada
- **THEN** el sistema sigue solicitando MP4
