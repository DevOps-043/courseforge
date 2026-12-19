## ADDED Requirements

### Requirement: Autoría híbrida recuperable
El sistema SHALL conservar los campos del borrador documental, controlar cambios concurrentes y distinguir guardar de generar.

#### Scenario: Retomar la creación
- **WHEN** el autor abre un borrador guardado
- **THEN** puede editar los datos sin generar y una revisión obsoleta no sobrescribe cambios

#### Scenario: Reordenar e iterar
- **WHEN** el autor mueve una lección o solicita una iteración
- **THEN** el movimiento conserva los identificadores y la iteración espera la respuesta de inicio antes de consultar el estado

#### Scenario: Reordenar un temario documental (H-07)
- **WHEN** el autor arrastra un módulo o una lección de un temario respaldado por documentos
- **THEN** el sistema conserva las identidades y verifica las citas vigentes para emitir un recibo vinculado al nuevo orden
- **AND** guarda el orden y su recibo conjuntamente, rechaza revisiones obsoletas y exige una nueva revisión documental si cambia el contenido o el respaldo pierde vigencia
- **AND** al recargar se recupera el orden guardado

#### Scenario: Preparar la entrega
- **WHEN** el autor organiza la agenda
- **THEN** identifica destinos por módulo y distingue la programación posterior en Academy

#### Scenario: Deshacer varias altas seguidas en el borrador (H-09)
- **WHEN** el autor añade una sesión de Hub y un tramo de Academy al recorrido híbrido
- **THEN** puede deshacer ambas altas en orden inverso desde los controles para añadir tramos
- **AND** el editor conserva el foco en los controles al añadir, y omite los tramos retirados individualmente del borrador

#### Scenario: Revisar la distribución de un vistazo (H-10)
- **WHEN** el autor abre la agenda híbrida o revisa una propuesta
- **THEN** puede saltar al recorrido desde los controles de asignación y revisar las lecciones en módulos plegables
- **AND** el recorrido muestra el nombre y el destino de cada tramo, junto con los conteos y las duraciones por modalidad

#### Scenario: Elegir destinos y retomar una modalidad (H-11)
- **WHEN** el autor reparte las lecciones entre Hub y Academy
- **THEN** el editor explica los destinos con ejemplos y permite aplicar uno al módulo y ajustar cada lección
- **AND** cuando incorpora una modalidad sin un tramo elegido, prioriza los tramos existentes con lecciones del mismo módulo y muestra la sesión de Hub cuando hay una sola

#### Scenario: Trasladar con teclado
- **WHEN** el autor usa las flechas en los extremos de un módulo
- **THEN** puede pasar la lección al módulo vecino sin vaciar el origen ni superar veinte lecciones y ve el aviso de revisión antes de moverla

### Requirement: Propuesta, revisión y perfiles
El sistema SHALL preparar una distribución editable desde Base y verificar al guardar la revisión del temario y el ámbito de los componentes.

#### Scenario: Nueva distribución tras reordenar
- **WHEN** el autor guarda una distribución válida contra el temario aprobado vigente
- **THEN** se conservan los identificadores y se invalidan las dependencias obsoletas

#### Scenario: Cita no literal
- **WHEN** una verificación de Base devuelve una cita inexacta
- **THEN** cabe una corrección acotada y el rechazo no aplica contenido ni emite recibos

#### Scenario: Perfil general
- **WHEN** un revisor restaura la herencia de un componente autorizado
- **THEN** el perfil personalizado se retira sin borrar los demás datos y se mantienen los requisitos de aprobación
