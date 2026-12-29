## ADDED Requirements

### Requirement: Identidad visual compartida

La interfaz MUST utilizar fuentes y tokens semánticos SofLIA conservando ambos temas.

#### Scenario: Cambiar el tema

- **WHEN** el usuario cambia entre claro y oscuro
- **THEN** los controles conservan texto legible, foco visible y superficies coherentes
- **AND** la acción principal es navy/blanco en claro y aqua/navy en oscuro

#### Scenario: Compilar sin descargar tipografías

- **WHEN** se compila la interfaz
- **THEN** Newsreader, Inter Tight e IBM Plex Sans provienen de archivos locales licenciados

### Requirement: Controles estándar y compactos

Botones, campos y selectores MUST ofrecer tamaños standard y compact sin alterar valores ni eventos.

#### Scenario: Usar un formulario o inspector

- **WHEN** se utiliza la variante estándar o compacta
- **THEN** el campo mantiene su label, tipo, límites, valor y callback
- **AND** iconos y controles respetan dimensiones y trazo compartidos

#### Scenario: Comunicar error y carga

- **WHEN** un campo recibe ayuda o error o un botón está cargando
- **THEN** el campo asocia esos textos mediante aria-describedby e indica aria-invalid
- **AND** el botón mantiene su nombre, comunica aria-busy y bloquea nuevos clics

#### Scenario: Navegar con teclado y ventana pequeña

- **WHEN** se recorre un formulario a 320 px con teclado y movimiento reducido
- **THEN** el foco permanece visible, las etiquetas no se recortan y los controles no generan overflow
- **AND** el selector conserva su interacción y el diálogo restaura el foco

### Requirement: Lecciones del flujo documental coherentes

La edición y revisión de lecciones importadas desde documentos MUST reutilizar
los tokens y controles compartidos, conservando las operaciones del flujo.

#### Scenario: Revisar lecciones de un temario importado

- **WHEN** se editan títulos, objetivos o temas y se reordenan módulos o lecciones
- **THEN** los campos y acciones usan el estándar en claro y oscuro
- **AND** se conservan identificadores, valores, límites y callbacks
- **AND** los controles bloqueados no permiten cambios

#### Scenario: Consultar evidencia documental por lección

- **WHEN** se abre una lección en la etapa de fuentes
- **THEN** sus evidencias y conteos permanecen legibles a 320 px y en escritorio
- **AND** la elección de evidencia conserva el filtrado por política y lección
- **AND** continuar a Materiales mantiene las condiciones actuales de disponibilidad

#### Scenario: Subir documentos para un temario

- **WHEN** el usuario selecciona un archivo válido o recibe un error de carga
- **THEN** la zona de subida, archivos y mensajes utilizan el tema activo
- **AND** se conservan los formatos, límites y payloads existentes sin llamadas reales durante la QA
