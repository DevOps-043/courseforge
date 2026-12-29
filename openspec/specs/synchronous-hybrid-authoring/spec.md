# synchronous-hybrid-authoring Specification

## Purpose
TBD - created by archiving change add-synchronous-hybrid-course-flow. Update Purpose after archive.
## Requirements
### Requirement: Autoría por modalidad conserva las ocho etapas

El sistema SHALL resolver los requisitos de Nexus, sincrónico e híbrido dentro de Base, Temario, Plan, Fuentes, Materiales, Producción, Ensamble y Publicar/Entregar, sin añadir aprobaciones obligatorias de agenda, guía o coordinación híbrida.

#### Scenario: Curso existente sin modalidad explícita
- **WHEN** se abre un curso existente sin la nueva configuración
- **THEN** conserva el comportamiento Nexus compatible sin exigir una agenda sincrónica

#### Scenario: Sincrónico sin audiovisual
- **WHEN** un curso sincrónico prepara sus entregables sin video
- **THEN** Ensamble indica que no es requerido y continuar omite ese espacio sin simular renders

#### Scenario: Acceso a espacios finales
- **WHEN** Materiales está aprobado
- **THEN** Producción, Ensamble aplicable y Publicar/Entregar son accesibles sin una nueva cadena secuencial, mientras cada acción final conserva sus validaciones

### Requirement: Agenda mantiene identidad y cobertura curricular

El sistema SHALL permitir proponer y editar sesiones desde el syllabus aprobado, con identidad estable y referencias al alcance de lecciones y objetivos, dentro de Temario.

#### Scenario: Cantidad configurada distinta de módulos
- **WHEN** el creador establece una cantidad de sesiones distinta del número de módulos
- **THEN** la propuesta respeta esa cantidad o muestra un conflicto fundamentado sin eliminar objetivos silenciosamente

#### Scenario: Lección dividida entre sesiones
- **WHEN** una lección aparece en más de una sesión
- **THEN** se identifica el alcance cubierto o el repaso deliberado para comprobar cobertura y evitar duplicación accidental

#### Scenario: Tiempo insuficiente
- **WHEN** los bloques requeridos no caben en el tiempo disponible de la sesión
- **THEN** la aprobación del plan se bloquea con un diagnóstico dentro de la etapa existente

### Requirement: Plan se aprueba como conjunto vigente

El sistema SHALL mantener planes por sesión separados del contrato Nexus por lección y aprobar en una única decisión las partes requeridas, incluida la agenda utilizada, mediante comprobación atómica de versiones.

#### Scenario: Híbrido con parte incompleta
- **WHEN** el plan Nexus está listo y el plan de sesiones requerido no lo está
- **THEN** el Plan completo no se puede aprobar aunque sus partes puedan corregirse por separado

#### Scenario: Agenda editada durante aprobación
- **WHEN** cambia la agenda después de leer el plan y antes de confirmar su aprobación
- **THEN** se rechaza la aprobación obsoleta y se conserva el contenido para reconciliación

### Requirement: Generación utiliza configuración de IA editable y trazable

El sistema SHALL integrar agenda, plan y materiales sincrónicos con Configuración de modelos y prompts, resolver organización/global y herencia explícita, y fijar la configuración efectiva por ejecución sin modificar Nexus accidentalmente.

#### Scenario: Capacidad sincrónica personalizada por organización
- **WHEN** existe configuración propia activa para esa organización y capacidad
- **THEN** se utiliza en lugar de la global o heredada, se muestra su procedencia y otras organizaciones conservan su configuración

#### Scenario: Ausencia de configuración propia
- **WHEN** no existe configuración propia de la capacidad nueva
- **THEN** se aplica únicamente la herencia de etapa declarada y visible, respetando su resolución por organización y global

#### Scenario: Fallo al consultar configuración requerida
- **WHEN** la consulta de configuración falla
- **THEN** la nueva ejecución se detiene con un error seguro y no interpreta el fallo como permiso para seleccionar otro modelo silenciosamente

#### Scenario: Edición durante una ejecución
- **WHEN** se modifica un prompt o modelo mientras se generan varias sesiones
- **THEN** la ejecución y sus reintentos técnicos conservan la configuración fijada y la edición solo aplica a nuevas ejecuciones

#### Scenario: Uso de respaldo
- **WHEN** la política permite utilizar un modelo de respaldo compatible
- **THEN** se registra el modelo realmente utilizado y se validan las mismas invariantes de salida

#### Scenario: Instrucción temporal contradice el contrato
- **WHEN** un ajuste de prompt intenta omitir cobertura, permisos o separación de audiencia
- **THEN** los validadores del servidor impiden aprobar un resultado incompatible

### Requirement: Fuentes se comparten por suficiencia comprobada

El sistema SHALL incorporar necesidades de ambos planes a la curación existente, reutilizando fuentes pertinentes y buscando brechas sin exigir un plan Nexus ficticio para sincrónico.

#### Scenario: Fuente cubre ambas experiencias
- **WHEN** una fuente aprobada fundamenta una necesidad de Nexus y una de sesión
- **THEN** ambas pueden referenciarla sin duplicar su búsqueda por modalidad

#### Scenario: Fuente compartida rechazada
- **WHEN** se rechaza una fuente utilizada por varias unidades
- **THEN** se identifican las unidades dependientes para revisión y no se declara vigente su fundamentación

### Requirement: Materiales de sesión alimentan salidas coherentes

El sistema SHALL producir contenido estructurado común para presentación, guía y cuaderno, con identidad de actividades, fuentes y preparación del facilitador, sin tres generaciones conceptuales independientes.

#### Scenario: Corrección de consigna
- **WHEN** se corrige una actividad de sesión
- **THEN** las salidas que la utilizan se preparan desde la misma revisión o se marcan pendientes, sin entregar consignas y respuestas incompatibles

#### Scenario: Exportación determinista
- **WHEN** se recompone una guía desde contenido aprobado sin solicitar síntesis nueva
- **THEN** no se realiza una llamada a IA para volver a desarrollar el tema

### Requirement: Ejecución se recupera por unidad y versión

El sistema SHALL guardar progreso por sesión o lección, limitar concurrencia, controlar duplicados y rechazar escrituras obsoletas sin perder resultados aprobados. La generación de planes de sesión SHALL continuar sin intervención cuando se agota el presupuesto de una invocación y SHALL procesar las demás sesiones cuando una falla por causas recuperables.

#### Scenario: Fallo de una sesión
- **WHEN** falla una unidad y las demás tienen resultados válidos
- **THEN** el reintento técnico procesa las unidades pendientes o fallidas con la configuración fijada, conservando las válidas

#### Scenario: Resultado tardío
- **WHEN** llega un resultado de una revisión anterior o de una ejecución cancelada
- **THEN** no sobrescribe la revisión actual ni se incorpora al paquete aprobado

#### Scenario: Presupuesto agotado durante la generación de planes
- **WHEN** una ejecución de planes guarda al menos una sesión y el presupuesto de la invocación no alcanza para la siguiente
- **THEN** la ejecución vuelve a la cola con la misma configuración fijada y continúa con las sesiones pendientes sin que la persona la reanude
- **AND** el panel sigue mostrando el progreso mientras continúa

#### Scenario: Ejecución de planes cancelada o sustituida antes de continuar
- **WHEN** la ejecución se cancela, otra edición guarda el curso o vence su reserva antes de volver a la cola
- **THEN** no vuelve a la cola ni genera más sesiones

#### Scenario: Fallo recuperable de una sesión de plan
- **WHEN** la generación, validación o respaldo de una sesión de plan falla y quedan otras sesiones pendientes
- **THEN** la sesión registra su error y la ejecución continúa con las siguientes
- **AND** la ejecución termina como fallida si alguna sesión quedó sin guardar
- **AND** el panel de Plan muestra qué sesiones se guardaron y cuáles requieren atención

#### Scenario: Fallo que detiene el lote de planes
- **WHEN** falla el acceso al proveedor, la preparación, el guardado o cambian las entradas del curso
- **THEN** la ejecución se detiene sin intentar las sesiones siguientes y conserva las sesiones ya guardadas

#### Scenario: Sesión fallida en la continuación automática
- **WHEN** la ejecución de planes vuelve a la cola después de que una sesión falló
- **THEN** la continuación automática no vuelve a generar esa sesión
- **AND** solo «Reanudar pendientes», solicitado por la persona, la procesa de nuevo

### Requirement: Recursos y audiencias se autorizan en servidor

El sistema SHALL comprobar identidad, organización, rol y acceso al curso en lecturas, modificaciones, jobs y descargas, y excluir respuestas privadas de las salidas destinadas al participante.

#### Scenario: Referencia a otra organización
- **WHEN** una operación autorizada para un curso incluye una sesión o fuente ajena
- **THEN** se rechaza antes de acceder o modificar el recurso privilegiado

#### Scenario: Descarga de participante
- **WHEN** se prepara el paquete destinado al participante
- **THEN** sus archivos y respuestas de API excluyen claves de respuesta, preparación y notas privadas aunque no se muestren en pantalla

### Requirement: Entrega utiliza versiones compatibles y destino explícito

El sistema SHALL preparar el paquete desde revisiones concretas y compatibles, conservar la publicación Nexus y distinguir entrega en Engine de publicación externa.

#### Scenario: Cambio durante preparación del paquete
- **WHEN** cambia una entrada relevante mientras se preparan los archivos
- **THEN** no se entrega una mezcla de revisiones y se solicita reconciliación o una nueva preparación

#### Scenario: Híbrido con descarga local
- **WHEN** Nexus se publica y el paquete sincrónico solo se prepara en Engine
- **THEN** ambos resultados se muestran separadamente y no se declara publicada la parte sincrónica en SofLIA

### Requirement: Modificaciones y reversión conservan trabajo válido

El sistema SHALL invalidar dependencias según su impacto, conservar resultados aprobados y permitir deshabilitar nuevas operaciones sin borrar datos ni reinterpretar cursos sincrónicos como Nexus.

#### Scenario: Ajuste exclusivamente visual
- **WHEN** se cambia el diseño de la presentación sin modificar contenido
- **THEN** solo se actualizan salidas visuales dependientes y no se vuelve a ejecutar curación o generación pedagógica

#### Scenario: Deshabilitación de la capacidad
- **WHEN** se revierte la aplicación o se deshabilita la creación sincrónica
- **THEN** se detienen nuevas reservas, se preservan datos y se ofrece lectura compatible o indisponibilidad explícita, sin borrar entregas ni convertir la modalidad

### Requirement: Corrección de respaldo de materiales de Hub
El sistema SHALL revisar el material final y distinguir un rechazo documental de una ejecución en curso.

#### Scenario: Rechazo tras ajuste editorial
- **WHEN** el material corregido editorialmente falla por falta de respaldo y queda tiempo suficiente
- **THEN** se permite una corrección documental guiada por campos verificados y se vuelve a auditar antes de guardar

#### Scenario: Rechazo persistente
- **WHEN** la revisión vuelve a rechazar la sesión
- **THEN** la sesión queda sin confirmar y al finalizar con fallo QA mantiene el bloqueo sin indicar que Hub sigue generando

### Requirement: El job comprueba entradas por unidad sin lecturas innecesarias

Antes de generar cada unidad, el job de impartición SHALL comprobar que el temario, y en materiales también el plan Nexus y las fuentes, no cambiaron desde la reserva, con las mismas huellas que la aprobación. SHALL leer solo los datos que la operación consume, y SHALL leer el documento completo del curso una vez por invocación, comprobando solo su revisión en las unidades siguientes.

#### Scenario: Temario cambiado durante la ejecución
- **WHEN** el temario aprobado cambia mientras una ejecución de planes o materiales está en curso
- **THEN** la siguiente unidad falla por entradas cambiadas sin llamar al modelo
- **AND** las unidades ya guardadas se conservan

#### Scenario: Fuentes o plan Nexus cambiados durante materiales
- **WHEN** cambian las fuentes aprobadas o el plan Nexus mientras se generan materiales
- **THEN** la siguiente unidad falla por entradas cambiadas sin llamar al modelo

#### Scenario: Otra edición sustituye la ejecución
- **WHEN** otra edición guarda el curso entre dos unidades de la misma invocación
- **THEN** la siguiente unidad falla sin llamar al modelo y no sobrescribe la edición

#### Scenario: Unidades consecutivas en la misma invocación
- **WHEN** una invocación genera varias unidades seguidas sin ediciones externas
- **THEN** cada unidad parte del documento que incluye todas las unidades confirmadas antes
- **AND** el documento completo del curso se lee una sola vez en la invocación

#### Scenario: Datos que la operación no consume
- **WHEN** el job comprueba las entradas de una unidad de plan
- **THEN** no lee el paquete de materiales, la curación, las fuentes ni el plan Nexus
- **AND** cuando la unidad es de materiales tampoco lee el paquete de materiales

#### Scenario: Curso de otra organización
- **WHEN** la ejecución apunta a un curso que no pertenece a su organización
- **THEN** la comprobación falla antes de leer tablas sin organización y no se genera contenido

### Requirement: Reanudación de materiales híbridos incompletos
El sistema SHALL conservar los resultados vigentes y distinguir los materiales generados de los validados.

#### Scenario: Refuerzo aislado
- **WHEN** el auditor identifica solo el contenido del refuerzo aplicable
- **THEN** se revisa de nuevo la sesión completa tras ajustar el refuerzo sin regenerar las diapositivas

#### Scenario: Cobertura insuficiente
- **WHEN** una lección sin otros errores carece de referencias suficientes
- **THEN** se elige un componente para corregir la cobertura en lugar de repetir una validación idéntica

#### Scenario: Intentos agotados
- **WHEN** todas las lecciones pendientes han agotado sus intentos
- **THEN** el resumen muestra el límite y deshabilita la reanudación global

### Requirement: Revisión localizada de materiales
El sistema SHALL mantener la verificación completa del contenido corregido y separar propuestas de evidencia.

#### Scenario: Varios textos rechazados
- **WHEN** existen propuestas que coinciden exactamente con campos permitidos de la sesión
- **THEN** se verifican las correcciones sin cambiar referencias y se audita la sesión antes del guardado

#### Scenario: Reintento individual
- **WHEN** una sesión se encola individualmente desde una ejecución detenida
- **THEN** no se inician las demás sesiones pendientes salvo petición explícita

### Requirement: Revisión de instrumentos de sesión
El sistema SHALL verificar la métrica y las respuestas reservadas con la evidencia de la sesión.

#### Scenario: Cambios relacionados
- **WHEN** se proponen ajustes a un punto de lámina y una respuesta de instrumento
- **THEN** se validan ambos textos y se rechaza la inserción de la respuesta completa en el punto modificado

### Requirement: Recuperación documental de materiales agotados

El sistema SHALL conservar los intentos registrados y exigir respaldo verificable al recuperar materiales.

#### Scenario: Objeción de materiales localizada

- **WHEN** una segunda revisión omite una afirmación cuestionada
- **THEN** se conserva el rechazo sin emitir constancia

#### Scenario: Revisor recupera pendientes

- **WHEN** un revisor amplía lecciones agotadas de cinco intentos en Academy o recupera una ejecución fallida de Hub
- **THEN** Academy permite dos intentos adicionales sin generarlos automáticamente o Hub reserva los pendientes conservando el contenido vigente

### Requirement: El prompt de cada sesión envía solo el contexto que la sesión usa

Al generar planes o materiales de una sesión, el sistema SHALL enviar al modelo el contrato de salida una sola vez, por el canal de salida estructurada del proveedor. SHALL incluir las lecciones que la sesión cubre o puede vincular, un esquema compacto de todas las sesiones y los objetivos de las sesiones adyacentes, sin la agenda completa ni lecciones ajenas a la sesión. La generación de agenda SHALL conservar el temario y la agenda completos.

#### Scenario: Contrato de salida sin duplicar
- **WHEN** se genera una agenda, un plan o los materiales de una sesión
- **THEN** el modelo recibe el esquema de salida por la salida estructurada del proveedor
- **AND** el texto del prompt no repite ese esquema

#### Scenario: Plan híbrido con vínculos a lecciones asíncronas
- **WHEN** se genera el plan de una sesión híbrida que puede vincular lecciones asíncronas del recorrido
- **THEN** el prompt incluye las lecciones cubiertas y todas las vinculables
- **AND** no incluye las demás lecciones del curso

#### Scenario: Materiales de una sesión con plan aprobado
- **WHEN** se generan los materiales de una sesión
- **THEN** el prompt incluye las lecciones cubiertas y las que el plan vincula o usa para el quiz

#### Scenario: Continuidad entre sesiones
- **WHEN** se genera el plan o los materiales de una sesión intermedia
- **THEN** el prompt incluye el título y la duración de todas las sesiones y los objetivos de la anterior y la siguiente
- **AND** no incluye la cobertura ni la evidencia de las demás sesiones

#### Scenario: Generación de agenda
- **WHEN** se genera la agenda del curso
- **THEN** el prompt conserva el temario completo y la agenda previa

#### Scenario: Validación con el curso completo
- **WHEN** el modelo devuelve un plan o materiales
- **THEN** las validaciones usan el temario y la agenda completos, igual que antes del cambio

### Requirement: El historial de versiones conserva lo restaurable y poda el resto

El sistema SHALL conservar, para cada curso, las 20 versiones más recientes del taller y todas las versiones con plan y materiales aprobados. SHALL podar las demás al crear cada versión nueva, sin conceder permisos de borrado a los roles de servidor ni de navegador. La restauración SHALL seguir aceptando las mismas versiones que antes del cambio.

#### Scenario: Muchos guardados sin aprobación
- **WHEN** un curso acumula más de 20 versiones sin plan y materiales aprobados
- **THEN** solo se conservan las 20 más recientes

#### Scenario: Versión aprobada antigua
- **WHEN** una versión con plan y materiales aprobados queda fuera de las 20 más recientes
- **THEN** la versión se conserva y sigue pudiendo restaurarse

#### Scenario: Cursos independientes
- **WHEN** se poda el historial de un curso
- **THEN** las versiones de los demás cursos no cambian

#### Scenario: Revisión podada
- **WHEN** un revisor pide restaurar una revisión que ya no se conserva
- **THEN** recibe un error que explica qué revisiones se conservan

#### Scenario: Permisos
- **WHEN** se aplica la retención
- **THEN** ningún rol de servidor ni de navegador obtiene permiso para borrar versiones directamente
