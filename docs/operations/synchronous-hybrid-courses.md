# Operación de cursos sincrónicos e híbridos

La [ampliación de preparación hacia Academy y Hub](../architecture/live-preparation-expansion.md) documenta la entrega local de bloques, tiempos y notas privadas y el orden de publicación requerido.

La funcionalidad exige habilitación explícita. La [evidencia de ejecución](../../openspec/changes/complete-live-preparation-delivery/reports/engine-manual-execution.md) registra la aplicación manual del esquema base de Engine y la verificación posterior. El [registro de pruebas y release](../../openspec/changes/complete-live-preparation-delivery/reports/testing-release.md) documenta un despliegue previo de Engine QA y el estado del historial remoto y del piloto.

El [análisis](../architecture/synchronous-hybrid-course-flow-analysis.md) conserva la intención y el [plan](../architecture/synchronous-hybrid-course-implementation-plan.md) las entregas. Este documento describe los contratos implementados y sus límites.

## Agenda completa con SofLIA

En Temario, con la modalidad guardada y el temario aprobado, elige **Generar agenda completa con SofLIA**. La ejecución AGENDA utiliza el modelo y el prompt de la organización. Si hay una distribución guardada, protege las sesiones que desees mantener antes de confirmar la regeneración. Los cambios locales deben guardarse o descartarse primero. La alternativa sin IA conserva la propuesta local.

La generación comprueba cobertura principal, referencias, cantidad, duración configurada y títulos aptos para In Live. En híbridos se construye el estudio previo desde la cobertura o se conserva el recorrido guardado. Una salida inválida no sustituye el documento. La generación correcta guarda la distribución, deja planes y materiales pendientes de revisión y no reserva aulas.

Tras aprobar materiales, en Entrega envía la agenda síncrona a tu cuenta de Academy por la conexión firmada o descarga la copia JSON. Contiene solo versión 1 y sesiones con id, título, minutos y descripción derivada de los objetivos. En Academy abre **In Live → Programar un curso síncrono desde Architect**, selecciona el curso y elige la agenda recibida o importa el archivo. El envío directo exige la migración de propuestas de Learning y permisos docentes en la misma organización. Para cursos híbridos usa directamente **Talleres híbridos** tras aprobar y activar la publicación.

En Academy revisa las fechas, los días excluidos, la disponibilidad y la zona. La confirmación crea las aulas. Para entregar materiales de un curso síncrono, consulta las sesiones en Architect y selecciona un aula de destino. Si los títulos son únicos y corresponden en orden al mismo curso, revisa la lista y confirma la entrega conjunta. Si existen duplicados, faltan aulas o el catálogo no muestra todas, permanece disponible la entrega individual. Verifica las entregas confirmadas si se interrumpe la operación.

## Actualizar estado de impartición

El botón consulta la modalidad, las sesiones y el progreso de impartición del curso activo. La hora indica cuándo terminó la consulta manual, incluso si la revisión sigue igual. Si falla, el panel conserva los últimos datos disponibles y permite reintentar. Consultar el estado no guarda ajustes ni inicia la generación de Base.

En Plan, la generación continúa automáticamente con las sesiones pendientes cuando una invocación agota su presupuesto después de procesar al menos una sesión. El panel muestra cuáles se guardaron, se están generando, siguen pendientes o requieren atención. Un fallo recuperable de una sesión no impide procesar las siguientes, pero esa sesión no se reintenta en la continuación automática y la ejecución termina con errores si queda alguna sin guardar. Revisa el diagnóstico y pulsa «Reanudar pendientes» para volver a procesar las sesiones no guardadas, incluidas las fallidas, conservando las válidas. Si no se procesó ninguna sesión, la ejecución conserva la pausa para reanudar a mano; si falla el redespacho y queda en cola, usa la misma acción. Los fallos de acceso al proveedor, preparación o guardado y los cambios de entradas detienen el lote.

## Alcance confirmado

El usuario confirmó presentación web, guía y cuaderno imprimibles, descarga HTML desde Engine y acceso mediante usuarios internos existentes. Autorizó que el botón de generación completa coordine las ramas Nexus y sincrónica usando las APIs configuradas cuando un usuario autorizado lo pulse. Esa autorización no incluye pruebas con proveedores reales, publicación ni despliegue.

Se conservan las ocho etapas. En híbrido una intención de aprobación coordina las acciones QA existentes de Nexus y confirma la revisión sincrónica. La migración no autoaprueba tablas Nexus ni omite sus validadores. Si la segunda confirmación falla, Nexus puede quedar aprobado por separado; la etapa híbrida sigue incompleta y se reconcilia al reintentar.

En Materiales, el resumen «Revisión QA de materiales» permanece visible al cambiar
entre Hub y Academy. La aprobación conjunta exige permiso de revisión y pasa por
las validaciones existentes de ambos destinos; una generación completada no
equivale a aprobación. Academy conserva envío a QA, notas, aprobación y rechazo
en su apartado. Los pendientes de generación/validación bloquean la acción conjunta.
La validación y la aprobación híbridas comprueban la distribución de la última
iteración de cada tipo de componente de Academy. Si la aprobación encuentra un
componente ausente, sin distribución registrada o de otra distribución, indica
la lección y el tipo. El reintento de pendientes conserva los componentes
vigentes que superan los controles. Para diagnosticar un rechazo, comprueba la
condición indicada antes de regenerar materiales.

La guía y el cuaderno son HTML imprimible, no archivos Word/PPTX ni un servicio nuevo de PDF. En Producción, cada sesión aprobada permite producir su deck visual HTML con el renderer y QA compartidos con Academy, verlo dentro del curso y descargarlo. La exportación imprimible del curso se conserva por separado. No se modifica HyperFrames, motion ni render audiovisual.

El deck se guarda en `production_assets` sin componente Academy ficticio. La identidad incorpora tenant, curso, sesión, contenido aprobado y versión del compilador; el reintento recupera el mismo asset. Cambiar o desaprobar entradas impide servir la versión anterior como vigente. Un QA `FAIL` conserva el diagnóstico y bloquea preview/descarga; `WARN` se muestra para revisión. La vista previa y la descarga se sirven con CSP `sandbox allow-scripts`: abierta fuera del iframe, la presentación se ejecuta en un origen opaco, sin cookies ni API de la aplicación. No se incluyen notas ni soluciones privadas en el HTML proyectable. Contrato y verificación: [presentaciones de sesión](../../openspec/changes/produce-session-decks/design.md).

Al producir el deck se eligen la plantilla HTML de la organización y si se generan imágenes con IA, igual que en Academy. La plantilla se resuelve en servidor con la organización de la sesión autenticada. Solo se aceptan plantillas `PACKAGED` de esa organización. Las hojas y fuentes externas de una plantilla no se cargan por la CSP; el deck usa la familia de respaldo. Las fuentes incrustadas de una plantilla importada sí se cargan (`font-src data:`). Con plantilla importada, el texto se reparte por diseños según su propósito y debe llenar exactamente sus campos. Lo que no cabe se pagina y, si aún excede, se ajusta con IA en segundo plano; mientras tanto el deck aparece como «Preparando» y no se sirve. Si el ajuste no lo logra, se listan las diapositivas que no caben. [Selección y capacidad](../architecture/imported-slide-templates.md#selección-de-diseños-y-capacidad). El texto del deck es determinista. Las imágenes se generan después, en la función `session-deck-visuals-background`, con el modelo `SLIDES_IMAGE_GENERATION`, y se guardan en `production-assets/slides/sessions/{organización}/{sesión}/visuals/`. La CSP admite imágenes `data:` y del storage del proyecto, y ningún otro origen. El asset guarda un snapshot con el spec, el HTML, su checksum, el QA y el estado de las imágenes. La lectura comprueba el checksum y que los materiales aprobados sigan vigentes, y no recompila. Sin clave de imágenes o si fallan, el deck se conserva sin imágenes y se informa el motivo. Volver a producir con otras opciones reemplaza el deck de la misma revisión. Una iteración propone la plantilla anterior. [Diseño](../../openspec/changes/add-session-deck-visuals-and-template/design.md).

La sesión y Academy crean presentaciones mediante `generateCourseDeck`. El origen determina cómo se planifica el contenido: materiales aprobados de sesión, componente o entrada manual de Academy, o un spec preparado para reutilizar. El orquestador común dirige la compilación y el QA. [Diseño y comparación](../../openspec/changes/consolidate-slide-generation/design.md).

La presentación `session-deck-v5` conserva el paginado v4: ideas largas en párrafos y viñetas para puntos breves. Los decks v4 guardados no se sirven como vigentes; vuelve a producirlos desde los materiales aprobados. La generación de esos materiales pide una respuesta estricta a OpenAI y admite `blockId: null` en conceptos y láminas de sesión sin bloque asociado. [Evidencia de reproducción](../../openspec/changes/consolidate-slide-generation/reports/verification.md).

La paginación v2 busca una distribución completa de fragmentos que cumpla los presupuestos y el mínimo normalizado de QA. Evita páginas residuales sin añadir texto ni reducir validaciones. Reintentar después de desplegar v2 crea la presentación corregida sin reutilizar el asset v1 fallido. Si el contenido es realmente insuficiente, se mantiene el rechazo.

En híbridos, cubrir una lección en vivo no la vuelve exclusiva de Hub: si también figura en un tramo asíncrono, conserva su video de Academy. Producción muestra cantidades por destino y etiqueta los temas compartidos; Producción y Ensamble filtran los recursos históricos que no pertenecen al alcance asíncrono. La ruta de video final verifica el alcance antes del despacho. Cambiar la distribución requiere editar el recorrido en Temario y revalidar las dependencias, sin borrar recursos anteriores. Véase [corrección de alcance y QA](../../openspec/changes/fix-hybrid-production-scope/design.md).

En Temario, aprueba el temario y pulsa «Proponer agenda». La propuesta se calcula localmente sin IA. Respeta cantidad y minutos de Base. Si la cantidad está vacía, usa una sesión por módulo con lecciones, hasta 24. Si hay más encuentros que lecciones, los adicionales se destinan a repaso. Los objetivos se toman de las lecciones y la evidencia inicial es un caso práctico editable. Revisa estos textos después de reasignar lecciones.

En «Taller complementario» se comparte cada lección y se propone estudio previo en Academy. En «Versión en vivo de la clase» todas van a Hub y solo la primera se comparte con Academy. Cada tramo de estudio parte de 60 minutos editables. El modo síncrono distribuye solo sesiones en Hub. Puedes aplicar un destino al módulo y hacer excepciones por lección. Si un tramo queda vacío, asígnale lecciones o quítalo antes de guardar. Repetir la propuesta requiere confirmación. El borrador local se pierde al abandonar la pantalla sin guardar.

La consulta de impartición devuelve syllabusHash para el temario actual y moduleIndex para distinguir módulos homónimos. SAVE admite syllabusHash opcional. El editor lo envía con AGENDA o HYBRID_ROUTE. Si cambió el temario, solo se sustituye la agenda sobre la huella aprobada vigente, con nueva revisión de planes y materiales. Los clientes anteriores conservan la comprobación de temario. En la publicación híbrida, indica el correo del instructor en **Publicar**. Con el taller aprobado y activado, elige la fecha y hora en **Academy → Talleres híbridos → Programar una edición** y comprueba la zona horaria. El detalle de la edición en **In Live** muestra los participantes y el acceso al aula de Hub.

En Temario, «Destino de cada lección» reúne en una sola sección las opciones solo síncrona, solo asíncrona o compartida, sus sesiones de Hub y su tramo Academy. El resumen separa cantidades y pendientes antes de guardar. Los tramos conservan sus ajustes de orden, tiempos, objetivos y evidencia, con una lista de temas de solo lectura. Una elección modifica el borrador. Al guardar el recorrido, Architect conserva los planes vigentes si la agenda de su sesión sigue igual y los vínculos de estudio son compatibles. Los materiales de esos planes se pueden volver a aprobar sin generarlos de nuevo. Los cambios de cobertura, agenda, plan o fuentes se comprueban antes de aprobar la preparación afectada. La huella de Academy se conserva si el temario y los módulos que recibe su generador siguen idénticos. Cambiar las lecciones asíncronas vuelve a exigir la validación de esa distribución. La entrega en otra aula de Academy admite reutilizar la misma preparación aprobada. No se seleccionan lecciones de un taller de prueba como regla para nuevos cursos.

B-rolls de sesión: Producción permite cargar MP4/WebM como apoyos opcionales, independientes de avatar, locución y video final. Su ausencia no bloquea la sesión. Cada clip se verifica contra sus bytes reales, se revisa dentro del curso y un revisor puede aprobarlo por separado. Retirar conserva archivo y registro. Los cambios de materiales exigen validar otra vez; los clips no se publican o exportan automáticamente. Límites: 100 MiB, diez minutos y 1920 px en el lado mayor. La validación descarga el archivo por fragmentos a una copia temporal del sistema de archivos mientras calcula su hash, corta la descarga si excede el tamaño reservado (45 s como máximo, dentro de los 60 s de la ruta) e inspecciona esa misma copia, que se elimina al terminar. La memoria queda acotada por fragmento y por la caché del inspector (8 MiB); el disco temporal necesita hasta 100 MiB por validación concurrente. La reproducción privada usa un enlace de cinco minutos y empieza silenciada. La carga manual no genera contenido con IA. Contrato, recuperación y límites: [apoyos opcionales](../../openspec/changes/optional-session-brolls/design.md).

## Componentes y persistencia

- Dominio: [contratos course-delivery](../../apps/web/src/domains/course-delivery/types/delivery.schemas.ts), con configuración, políticas, servicios, UI y pruebas separados.
- API: [GET/POST de impartición](../../apps/web/src/app/api/artifacts/[artifactId]/delivery/route.ts). Valida tamaño, comando, identidad, rol y organización.
- Exportación: [ruta de documentos](../../apps/web/src/app/api/artifacts/[artifactId]/delivery/export/route.ts), con audiencia, vigencia, escape HTML, CSP y ausencia de caché compartida.
- Generación: [job firmado](../../apps/web/netlify/functions/course-delivery-background.ts). El cuerpo solo contiene el ID reservado; contexto y configuración se leen de una instantánea privada.
- Persistencia: [migración aditiva](../../supabase/migrations/20261026160000_synchronous_course_delivery.sql), aplicada manualmente en Engine main según [evidencia del usuario y postflight](../../openspec/changes/complete-live-preparation-delivery/reports/engine-manual-execution.md).

Las tablas nuevas son course_delivery_workspaces, course_delivery_versions y course_delivery_runs. No se guardan sesiones como lecciones Nexus ficticias. El borrador es un agregado JSON validado y acotado por curso; las unidades del run conservan progreso por sesión. Un trigger conserva las revisiones anteriores antes de modificar el agregado.

Las tablas privadas y RPCs solo permiten acceso del backend. Las RPC SQL de impartición (guardado, reintentos coordinados de materiales y respaldo documental) mantienen los privilegios del llamador mediante SECURITY INVOKER y search_path vacío. El trigger de historial usa una función SECURITY DEFINER con search_path vacío, revocada para PUBLIC, anon y authenticated; la migración no concede DELETE sobre el historial. En el entorno aplicado, `service_role` ya tenía todos los privilegios de tabla sobre `course_delivery_versions` (incluidos UPDATE, DELETE y TRUNCATE), aunque la migración base solo concede SELECT e INSERT; su origen probable son los privilegios por defecto de Supabase. Es una condición previa a la retención, observada el 2026-12-29. Las capacidades nuevas de modelos/prompts tienen políticas restrictivas que impiden editarlas directamente desde navegador mediante políticas históricas de settings, incluida la promoción de una fila legacy a una capacidad síncrona.

## Límites actuales

- Hasta 24 sesiones y 300 lecciones por curso; sesiones entre 15 y 480 minutos.
- Agregado y snapshot limitados a 8 MiB cada uno; petición de edición limitada a 2 MiB.
- Una ejecución activa por curso y unidades secuenciales. Cada solicitud al modelo admite 90 segundos en Agenda y Plan y 180 en Materiales. La comprobación de fuentes reserva hasta 120 segundos y el guardado 15 dentro de nueve minutos. Si no cabe otra unidad, Agenda se pausa. En Plan y Materiales, tras procesar una sesión, Hub continúa en otro trabajo firmado con las sesiones restantes; sin ninguna sesión procesada conserva la pausa. Los intentos se cuentan por sesión. Un rechazo editorial o de respaldo permite una sola corrección dentro del tiempo disponible. Se repiten las validaciones antes de guardar. Si la cola no avanza, usa Reanudar pendientes.
- Cada unidad mide su prompt antes de llamar al proveedor y registra `prompt_medido` (por `runId`) con el total y el desglose por sección, sin contenido. Si supera 400 000 caracteres se rechaza con `CONTEXT_BUDGET`, sin reintento automático y sin coste de proveedor; hay que reducir lecciones o fuentes de la sesión o dividirla. El presupuesto es provisional: no deriva del contexto de un modelo concreto y debe ajustarse con esas mediciones.
- Lease de doce minutos. Un proceso repetido no reclama una ejecución activa; un token anterior no guarda después de cancelación o sustitución.
- El job verifica las entradas antes de cada sesión con las mismas huellas que la aprobación. PLAN y AGENDA leen pertenencia y módulos; MATERIALS añade plan Nexus y fuentes, conservando sus filas completas para la huella, sin leer el paquete de materiales. Cada invocación lee el documento completo una vez y después solo su revisión, trabajando sobre el último documento confirmado. El evento `entradas_leidas`, correlacionado por `runId`, registra `unitId`, `operation`, `documento` (`completo` o `revision`) y `durationMs`, sin contenido. Permite medir la duración de estas lecturas en el ambiente autorizado; los conteos y bytes de fixtures no acreditan latencia de producción.
- Mientras una ejecución está en cola o en curso, el panel consulta cada 3 segundos `GET …/delivery?view=progress`, que solo devuelve la revisión y la ejecución más reciente, con la misma autorización por identidad, rol y organización. El snapshot completo se recarga cuando cambia la revisión, cambia la ejecución o esta termina, además de al recuperar el foco y en la consulta manual. `?progress=1` conserva la respuesta completa para clientes anteriores durante el despliegue; su retirada es un cambio posterior.
- La suficiencia pedagógica de las fuentes requiere revisión humana; una referencia válida no acredita por sí sola exactitud semántica.

La serialización es por curso y se limita a transacciones cortas; no hay locks durante llamadas a IA. No se promete carga masiva ni existe un benchmark de producción. El historial conserva las veinte versiones más recientes por curso y todas las aprobadas; estas últimas pueden crecer sin límite. Las ejecuciones `COMPLETED` y `CANCELLED` liberan su instantánea privada (`snapshot`, hasta 8 MiB) al terminar; conservan la fila, el estado, las unidades y el error. Las ejecuciones activas, en pausa o fallidas la conservan para reanudar y reintentar. La [migración de liberación](../../supabase/migrations/20261219120000_release_finished_delivery_run_snapshots.sql) se aplica manualmente y también libera las ejecuciones ya terminadas; su aplicación fue informada el 2026-12-19, con el postflight sugerido en el [reporte](../../openspec/changes/release-finished-delivery-snapshots/reports/verification.md); el espacio se reutiliza tras `VACUUM`.

## Retención y medición del historial

La [migración de retención](../../supabase/migrations/20261228120000_retain_delivery_versions.sql) **ya fue aplicada manualmente**, según confirmación del usuario. Esta confirmación no es un postflight remoto ejecutado por el agente; el supervisor registrará la evidencia de aplicación y medición en la tarea 4.4. No debe modificarse el archivo ni reaplicarse en un entorno remoto como parte de esta verificación local. Si aparece un defecto, su corrección requiere una migración nueva.

Cada guardado conserva las veinte versiones históricas más recientes del curso y todas las que tienen `planApproval` y `materialsApproval` como objetos JSON. La marca `approved` se calcula al insertar; claves ausentes, `null` o una sola aprobación dan falso. Esta marca conserva un superconjunto de lo restaurable: no sustituye la validación completa de modalidad, temario y coherencia de aprobaciones. Una revisión podada devuelve un mensaje que explica la retención.

La poda inicial y las podas de cada guardado **son irreversibles**: revertir la función o la columna no recupera las filas borradas sin un respaldo verificable. El espacio se reutiliza tras `VACUUM`; no se fuerza `VACUUM FULL` ni se acredita una reducción de disco del sistema operativo.

La consulta siguiente es de **solo lectura** y funciona antes y después de añadir la columna `approved`, porque calcula la misma condición desde el documento. Devuelve versiones, aprobadas y suma de `pg_column_size(document)` por curso y en total. Solo se ejecutó contra PGlite en las pruebas; la medición remota corresponde a la persona autorizada. No reconstruye una medición anterior si no se guardó antes de la aplicación. Los bytes de valores JSONB no incluyen el tamaño completo de tablas e índices ni acreditan espacio devuelto al sistema operativo. La lectura puede recorrer todo el historial y examinar documentos grandes; debe elegirse una ventana operativa apropiada al volumen real.

<!-- medicion-retencion-versiones -->
```sql
select
  case when grouping(artifact_id) = 1 then 'TOTAL' else artifact_id::text end as curso,
  count(*) as versiones,
  count(*) filter (where coalesce((jsonb_typeof(document->'planApproval') = 'object'
    and jsonb_typeof(document->'materialsApproval') = 'object'), false)) as aprobadas,
  coalesce(sum(pg_column_size(document)), 0) as bytes_documentos
from public.course_delivery_versions
group by grouping sets ((artifact_id), ())
order by grouping(artifact_id), artifact_id;
```

La poda por guardado usa la clave primaria `(artifact_id, revision)` y la marca booleana sin leer los documentos en su filtro. Puede recorrer versiones aprobadas antiguas que deben conservarse; no promete coste constante ni un límite global de filas. Pruebas y límites: [verificación de retención](../../openspec/changes/archive/2026-12-29-retain-delivery-versions/reports/verification.md).

## Modelos y prompts

Configuración incorpora un panel sincrónico con tres capacidades:

| Capacidad | Herencia si no hay configuración propia |
| --- | --- |
| SYNCHRONOUS_AGENDA | SYLLABUS |
| SYNCHRONOUS_PLAN | INSTRUCTIONAL_PLAN |
| SYNCHRONOUS_MATERIALS | MATERIALS |

Se busca organización/global de la capacidad propia y después organización/global de la fase heredada. Error de lectura no equivale a ausencia. La fase heredada debe tener un modelo activo o la capacidad debe configurarse explícitamente.

Los prompts admiten organización/global/default versionado y se muestran en el panel. Los propios se versionan en transacción. El panel configura la organización activa; no crea un editor global nuevo. Curación conserva su administración existente.

La ejecución fija texto, versión, origen, modelo, parámetros, hash y contexto. Reintentos conservan esa instantánea. Editar Configuración afecta a nuevas ejecuciones, sin regenerar contenido aprobado. Se registra el modelo realmente utilizado y uso de IA mediante la instrumentación existente.

El contrato de salida se envía una sola vez mediante el esquema estructurado del proveedor, sin `outputContract` en el texto del prompt. AGENDA conserva el temario y la agenda previa completos. PLAN recibe las lecciones cubiertas y todas las vinculables según `planRequirements.allowedLinks`; MATERIALS recibe las cubiertas, las de `nexusLinks` y la de `quizLessonId` del plan aprobado. El orden sigue siendo el del temario.

En PLAN y MATERIALS, el desglose de `prompt_medido` sustituye `context.agenda` por `context.agendaOutline` (todas las sesiones con `id`, `title` y `minutes`) y `context.adjacentSessions` (título y objetivos de la anterior y la siguiente, cuando existen). Se mantiene `context.curriculum`, ahora acotado a esas lecciones. `outputContract` desaparece del desglose en las tres operaciones. El evento conserva `characters`, `sections` y `limit`, sin contenido.

La selección, agrupación y campos de `context.sources` permanecen intactos. Las validaciones posteriores y las huellas siguen usando el temario y la agenda completos. El presupuesto de 400 000 caracteres sigue provisional; las mediciones sintéticas no lo calibran ni acreditan calidad en ambiente. La comparación de repetición entre sesiones, vínculos y rechazos requiere un piloto autorizado. [Evidencia local y límites](../../openspec/changes/trim-delivery-unit-prompt/reports/verification.md).

## Activación controlada

1. El [plan de activación de Engine](../../openspec/changes/complete-live-preparation-delivery/reports/engine-activation-plan.md) registra la aprobación de emsjctbdevufloxntjll. La migración se ejecutó manualmente; el catálogo y permisos esperados constan en el postflight aportado. Comprobar/reconciliar el historial antes de db push y no repetir el archivo de creación. El guard de versiones no aplica SQL ni verifica el historial remoto.
2. Confirmar modelos de fases heredadas o configurar capacidades propias.
3. Configurar SYNCHRONOUS_COURSES_ENABLED=true en el entorno autorizado.
4. La habilitación es global para todas las organizaciones. SYNCHRONOUS_COURSES_ORGANIZATIONS ya no se utiliza y puede eliminarse del entorno; los permisos de curso siguen siendo obligatorios.
5. Reiniciar/recompilar según el entorno y confirmar que API y jobs usan el mismo despliegue y configuración.
6. Ejecutar un piloto autorizado de las tres modalidades y comprobar aprobación, entrega y consumo antes de ampliar.

No se modificaron .env, credenciales ni configuración remota. La ausencia de migración conserva lectura Nexus cuando la funcionalidad está deshabilitada; con funcionalidad habilitada el fallo de esquema es explícito.

## Recuperación y reversión

- Solo el desarrollo local explícito permite encadenar sesiones en memoria. En Netlify se espera la respuesta del envío HTTP firmado. Si una ejecución pierde su proceso, al vencer la reserva el panel muestra la pausa y habilita Reanudar pendientes. La consulta no modifica datos y el servidor verifica la reserva antes de recuperar el trabajo.
- Los planes de sesión reciben minutos exactos, vínculos permitidos y lecciones compartidas obligatorias calculados desde el recorrido. Una respuesta que incumple esquema o reglas del plan permite una corrección dentro del presupuesto. Se vuelven a ejecutar todos los validadores y la revisión de respaldo antes de guardar. Si falla de nuevo, INVALID_OUTPUT muestra el motivo sin incluir contenido privado y conserva la versión anterior.
- Para probar modelos o prompts recién guardados, cancela únicamente la ejecución fallida y genera una nueva. Reanudar pendientes conserva la instantánea original; el texto «Configuración para nuevas ejecuciones» no acredita el modelo usado por una ejecución anterior.
- La revisión documental comprueba afirmaciones, explicaciones y soluciones contra la evidencia aprobada. Las consignas, los casos identificados como hipotéticos y las plantillas vacías pueden ser creaciones didácticas. Los hechos o pasos técnicos que incluyan siguen sujetos a revisión.
- Materiales de sesión y componentes Nexus pueden corregir una vez una salida con contenido sin respaldo dentro del presupuesto de ejecución. Las citas inexactas pueden pasar por una corrección de revisión. El sistema confirma únicamente contenido con recibo vigente y muestra la etapa del fallo cuando la corrección no basta.
- Reanudar procesa pendientes; no repite unidades válidas. Un timeout de proveedor no garantiza ausencia de consumo externo.
- La configuración de cursos admite GPT-6.1 Terra con respaldo GPT-6.2 Sol. Las etapas síncronas pueden heredar Temario, Plan y Materiales. Los modelos guardados se aplican a nuevas ejecuciones; la reserva anterior conserva sus modelos.
- Cambiar entradas invalida aprobaciones y marca contenido afectado, sin borrarlo. El historial conserva el documento anterior.
- Cambiar agenda afecta las sesiones modificadas; cambiar configuración pedagógica marca planes y materiales. Los hashes detectan fuentes o planes incompatibles.
- Una fuente rechazada impide entregar contenido que la cite. Una nueva generación usa las fuentes aprobadas actuales.
- Pausa/fallo bloquea nuevas reservas hasta reanudar o cancelar; el lease expirado permite reanudar.
- Cancelar invalida el token de escritura anterior y conserva contenido ya guardado. Solo se cancelan ejecuciones en cola, en curso, en pausa o fallidas; una terminada conserva su estado final.
- Conflictos de revisión requieren actualizar, no sobrescriben otra edición. Los rechazos de guardar, reservar y aprobar indican el motivo concreto, por ejemplo una generación fallida pendiente de reanudar o cancelar.
- Diagnóstico de generación: `imparticion.job` registra `ejecucion_fallida` y `redespacho_fallido`; `imparticion.despacho` registra `despacho_fallido` y `marca_despacho_fallido_no_guardada`. Se correlacionan por `runId` y solo incluyen nombre y código del error. Si la verificación de identidad u organización no está disponible, la API responde 503 reintentable.

Rollback: deshabilitar nuevas operaciones globalmente. Los workers se pausan entre unidades al observar la deshabilitación. Se conservan modalidad, historial y descargas autorizadas de paquetes vigentes; no se convierten cursos a Nexus ni se borran tablas.

## Verificación reproducible

~~~powershell
npm run test:course-delivery
npm run test:curation --workspace=apps/web
npm run test:materials-generation --workspace=apps/web
npm run test:security-boundaries
npm run test:syllabus-duration --workspace=apps/web
npm run db:migrations:check
~~~

Prueba SQL en PostgreSQL local en memoria, con dependencia temporal y sin .env:

~~~powershell
npm install --ignore-scripts --no-save --package-lock=false --prefix .tmp/sql-verification @electric-sql/pglite@0.3.14
node --test scripts/test-course-delivery-sql.mjs
~~~

La prueba aplica la migración sobre un esquema fixture mínimo y ejecuta los mismos preflight/postflight del plan. Comprueba sintaxis ejecutable, revisiones, claim, cancelación, privilegios y políticas. Además ejecuta guardar, reservar, reclamar, confirmar, aprobar y configurar modelos/prompts como service_role sin superusuario ni ownership; el trigger conserva historial con sus privilegios de llamador. Comprueba que el navegador no promueve settings legacy a capacidades síncronas. No sustituye una migración sobre el esquema completo desplegado ni sesiones Auth Bridge reales.

`npm run test:delivery-run-retention` aplica sobre PGlite la migración base, la de reintentos y la de liberación, y comprueba como `service_role` que solo los estados finales liberan la instantánea, que una ejecución con reintentos pendientes vuelve a la cola con ella, el backfill y que los roles de navegador no ejecutan la función. Usa el runtime temporal de PGlite en `apps/web/.tmp/syllabus-sql-runtime` o `COURSE_DELIVERY_PGLITE_PATH`.

La [QA de documentos](../../scripts/qa-course-delivery-exports.mjs) requiere compilar la suite del dominio y disponer de Playwright/navegador. COURSE_DELIVERY_PLAYWRIGHT_PATH permite usar el runtime disponible y COURSE_DELIVERY_BROWSER_CHANNEL un navegador instalado. Solo usa datos sintéticos y guarda HTML, capturas e impresión A4 en .tmp.

La evidencia y límites se conservan en el [reporte de implementación](../../openspec/changes/archive/2026-10-26-add-synchronous-hybrid-course-flow/reports/implementation.md).

## Entrega a una sesión de Academy y Hub

La etapa final permite a revisores consultar sus sesiones programadas de Academy en la organización activa y entregar la preparación aprobada para impartirla en Hub. La modalidad debe incluir sesiones. El destino vuelve a validar instructor, organización, curso, revisión y estado de la sesión.

La conexión usa SOFLIA_API_URL HTTPS y SOFLIA_API_KEY exclusivamente en servidor; Learning verifica su COURSEFORGE_API_KEY mediante HMAC con propósito y fecha de cinco minutos. No se envían credenciales al navegador ni se aceptan URLs de destino del formulario. La entrega reemplaza la preparación anterior de la sesión elegida. Reintentar una respuesta perdida conserva el comando determinista del mismo payload.

La entrega admite 256 KiB de JSON, hasta doce láminas con título de 160 y contenido de 500 caracteres y hasta veinte prácticas con instrucciones de 2000 caracteres. Si se excede un límite, se rechaza la entrega completa. El manifiesto incluye bloques, criterios y notas del ponente y admite documentos de sesión con secciones privadas para facilitación. [Contrato de entrega ampliado](../architecture/live-preparation-expansion.md).

Learning debe publicar primero su endpoint interno live-engine-preparation. La migración de participación/guardas 20261103120000 ya se aplicó con aprobación a Learning principal, con versión remota 20261103184120; la de Video tiene versión 20261103184110. El reporte canónico está en docs/reports/live-activation-2026-11-03/ de Learning. La migración de autoría de Engine ya se ejecutó manualmente y su postflight fue aportado y verificado; sigue pendiente comprobar/reconciliar el historial remoto. La autoría y descarga HTML existentes conservan su comportamiento. No se publicaron cursos. Para comprobar la copia canónica: definir LEARNING_CHECKOUT y ejecutar node scripts/sync-live-preparation-contract.mjs --check.

## Preparación de quizzes y recuperación histórica

En Materiales de sesiones, revisa la sección **Quizzes de la sesión**, sus bloques, fuentes y respuestas antes de aprobar. El índice cero del contrato corresponde a la primera opción visible. La entrega individual y la publicación híbrida incluyen las mismas preguntas aprobadas; Hub las recibe preparadas y el instructor controla su publicación. El máximo del contrato es 20 preguntas por sesión, compartido con los quizzes adicionales creados en Hub.

Una sesión histórica sin preguntas muestra **Quizzes pendientes**. Puedes agregar preguntas manualmente con fuentes aprobadas o marcar para regenerar conservando la versión y generar pendientes. La regeneración de materiales abarca la sesión elegida, incluidos sus otros materiales; revisa todo el resultado antes de aprobar. Guardar un borrador sin preguntas es válido, pero no permite aprobar ni enviar. La nueva versión de generación puede marcar otros materiales anteriores como pendientes; no los elimina.

La entrega sustituye la preparación anterior, incluidos quizzes locales, si Academy permite reemplazarla. No reenvíes sobre trabajo iniciado: conserva las respuestas y usa los controles existentes del instructor. Para revertir la funcionalidad mantén el lector de `quizzes` y retira generación y entrega nuevas; volver íntegramente al esquema estricto anterior impediría leer materiales ya guardados con preguntas.

Validación local reproducible: `npm run test:course-delivery`, `npm run typecheck` y `node scripts/qa-session-quizzes.cjs` (Chrome instalado, componentes reales y datos sintéticos; salidas en `.tmp/session-quizzes-qa`). El piloto exige cuentas de QA y versiones compatibles de Academy y Hub antes de afirmar aceptación de extremo a extremo.

## Revisión integrada de producción

Diagnóstico de slides en cola: `SLIDES_STILL_PENDING` sólo significa que terminó
el plazo del sondeo. Consultar el job y los logs de `slides-generation-background`.
El worker verifica firma/nonce, reserva, creador, membresía y rol vigentes y el
componente del mismo curso/organización; no puede usar helpers que requieren
cookies de Next.js. Los eventos `worker_received`, `worker_authorized`,
`worker_finished` y `worker_failed` permiten distinguir preparación de ejecución.
Un error de acceso previo a generar marca FAILED sólo en la reserva verificada
que continúa pendiente/en cola. No se modifica otro job ni se rebaja QA.
Si el primer intento consume el nonce y después falla, repetir el mismo sobre
firmado puede registrar `nonce_consumido`. Es protección de replay, no evidencia
de éxito: corregir el fallo inicial y usar el reintento explícito, que firma una
solicitud nueva para el mismo job. No desactivar el control de nonce.

En **Materiales**, abre la sesión y selecciona **Vista previa del material del instructor**. Para cursos híbridos, entra primero en **Síncronos · Hub**. La vista muestra la versión guardada, incluidas notas, respuestas reservadas e instrumentos disponibles. Si una sesión requiere corrección, guarda los cambios o márcala para regenerar desde la misma tarjeta. Las versiones pendientes de actualizar siguen visibles para revisión.

En Producción, las sesiones de Hub se revisan en tarjetas desplegables dentro del
curso. Cada sesión ofrece Presentación, Guía del facilitador y Material del
participante; el estado muestra contenido pendiente o desactualizado y la revisión
del workspace. La aprobación y corrección siguen en Materiales. La bibliografía
permanece en Fuentes y en las exportaciones completas. Descargar HTML es opcional;
el parámetro de borrador sólo se solicita si los materiales no están aprobados y
vigentes. Una descarga anterior con `draft=1` no acredita pérdida de aprobación.

Para diagnosticar assets de Academy, distinguir el error de contrato B-roll de un
trabajo de slides pendiente. Los prompts requieren salida estructurada, validación
local y mínimo de tomas. Las slides recuperan el último job al abrir la tarjeta;
«Consultar estado de slides» consulta ese trabajo sin generar otro. Un job ausente
no se presenta como una cola. Agotar el sondeo no cancela el worker ni autoriza
marcar un asset como listo. Reintentar slides sin un deck existente conserva el
mismo job: si lleva más de 90 segundos en cola, reserva de nuevo su despacho. Un
worker repetido no vuelve a consumir el proveedor. RUNNING nunca se reenvía ni se
sobrescribe por un error de confirmación del despacho; revisar su estado y logs.

Pruebas locales sin proveedores: `npm run test:production-asset-flow`. La vista
aislada se inicia con `node scripts/qa-production-asset-flow.cjs` después de
compilar la suite de impartición. Usa datos simulados; no acredita generación en
Netlify. No iniciar HeyGen para verificar estos contratos.

## Retomar y revisar un taller híbrido

En creación, guarda un borrador sin IA para conservar los datos y cargar documentos. Desde la lista vuelve al mismo curso, guarda los cambios y procesa las fuentes antes de generar Base. El identificador de referencia del formulario se conserva aparte del identificador documental. En Publicar puedes subir una portada opcional para el curso híbrido. El borrador conserva la imagen elegida y Academy la muestra después de aprobar la revisión. Una revisión sin imagen conserva la portada vigente.

En Temario, arrastra los módulos y lecciones o usa las flechas. Las flechas también permiten mover la primera o última lección al módulo vecino si ambos conservan entre una y veinte lecciones. El orden se guarda al moverlas. Si falla el guardado, se conserva el orden anterior. Al cambiarlo, revisa la agenda y los planes existentes. Si rechazas una propuesta generada, puedes regenerarla con las notas de revisión dentro del límite de iteraciones. Aprueba el temario antes de preparar la agenda. Crea los tramos de Hub y Academy, asigna las lecciones por módulo y guarda el recorrido.

En Publicar indica el correo del instructor. Un borrador no aparece en Academy. Comprueba organización, envío, aprobación y activación antes de buscar el curso en Mis cursos. Desde Talleres híbridos se programan las ediciones y se consultan los documentos prioritarios. En Estadísticas se revisa a los alumnos asignados. La administración de la organización gestiona las asignaciones.

## Recuperar un diseño anterior sin generar contenido

En el temario híbrido, un revisor puede abrir «Recuperar un diseño anterior
aprobado», indicar una revisión histórica y previsualizar sus sesiones. Solo se
admiten revisiones del mismo curso y organización, con el mismo temario aprobado
y hashes coherentes de aprobación del plan y materiales.

«Recuperar borrador sin regenerar» requiere confirmar la revisión consultada.
Guarda una nueva revisión con `restoredFrom`, conserva la desplazada, cancela sus
ejecuciones pendientes y retira ambas aprobaciones. Vuelve a comprobar fuentes,
vínculos y dependencias antes de aprobar. No importa sobre aulas ya programadas.

El historial de impartición conserva el plan y los materiales de Hub, pero solo
la huella del plan asíncrono. Si Academy cambió, debe revisarse por separado:
recuperar Hub no restaura ese texto ni permite sustituir marcas de generación.
Una sesión QA se programa como otra edición de la plantilla aprobada en Academy;
no se añade al recorrido curricular ni exige generar una plantilla distinta.

## Propuesta inicial de agenda

Después de aprobar el temario, pulsa «Proponer agenda». Si existe un recorrido, confirma la sustitución del borrador. El recorrido guardado permanece vigente hasta guardar la nueva propuesta. En el taller complementario todas las lecciones se comparten. En la versión en vivo todas se trabajan en Hub y solo la primera se propone también en Academy. Los tramos de Academy comienzan con 60 minutos editables.

Al cambiar el temario, vuelve a aprobarlo y revisa los destinos antes de guardar el recorrido actualizado. Si el servidor detecta otra revisión, actualiza el estado. La distribución vigente puede requerir volver a validar planes y materiales.

## Revisión de sesiones híbridas

En la configuración se elige el destino del quiz. El valor histórico es en vivo.
Para Hub reserva al menos cinco minutos en un bloque, con un minuto por pregunta
como mínimo. Para Academy elige una lección vinculada en el plan y deja los
minutos de quiz en cero. Su posición en el recorrido determina si se estudia
antes o después. El envío híbrido añade la actividad a esa lección con la
calificación mínima predeterminada de Academy. La entrega individual de Hub
no sustituye la publicación de esa actividad.

La agenda aprobada determina el total. Para 60 minutos se admiten tres o cuatro
bloques. Cada bloque requiere cinco minutos, diez para intercambio de archivos
o cierre. Declara las tareas complejas sin contar el quiz. La estimación es de
cinco minutos por tarea. El caso simulado opcional se edita en el plan, del que
dependen los materiales. La historia personal del instructor es opcional.

Los avisos se calculan sobre el borrador guardado. Antes de aprobar, revisa
las referencias, asigna conceptos y diapositivas a bloques y completa la ayuda
de trabajo, las plantillas y las cuatro opciones de cada pregunta. Los borradores
históricos siguen siendo legibles. Si no hay suficientes bloques o vínculos,
marca únicamente el plan afectado para regenerar y revisa después sus materiales.
No se reescriben las versiones aprobadas ni las entregas ya enviadas.

En Producción, la guía agrupa la preparación, la consola por bloque y el cierre.
Los desplegables reúnen notas, soluciones y contingencias. El HTML imprime el
detalle abierto. La presentación pública excluye las notas. El registro describe
los campos a completar durante la impartición. La revisión humana debe confirmar
la fidelidad del caso, la carga real y la correspondencia de los ejemplos.

En el cuaderno, cada consigna se acompaña de sus criterios públicos. Redáctalos
como acciones observables y deja la solución en la respuesta reservada. El
control automático detecta copias directas de la solución. Revisa también
si una frase distinta delata el resultado. La guía conserva la respuesta en
el bloque correspondiente y añade en la rúbrica solo la solución que difiere.

En las presentaciones de sesión, cada viñeta debe expresar una idea completa.
El worker convierte el borrador y los conceptos públicos en texto educativo
mediante la misma síntesis editorial que Academy. Después comprueba el respaldo
documental y permite revisar y aprobar el resultado. Las notas y respuestas
reservadas quedan fuera de la síntesis de diapositivas. Producir o descargar una
presentación aprobada no vuelve a llamar al modelo. Si un material antiguo
presenta rótulos de «Contenido base:» o indicaciones internas de organización,
regenera y revisa sus materiales; no se reescriben versiones aprobadas al leerlas.
En Producción puedes abrir «Iterar diapositivas», indicar mejoras y solicitar
una nueva versión. En Hub cambia solo las láminas de la sesión elegida y exige
revisar y aprobar nuevamente Materiales. En Academy usa la cola de slides y
marca el ensamble para revisión. Los fallos conservan el contenido anterior.
Las indicaciones admiten hasta 2000 caracteres y deben respetar las fuentes.
La iteración requiere contenido nuevo de IA para todas las láminas: recuperar
el deck anterior no equivale a aplicar las indicaciones. Si el proveedor informa
saldo agotado, revisa su facturación antes de reintentar; no se intenta otro
modelo con la misma credencial.
La paginación v4 conserva las ideas largas como párrafos y prioriza oraciones
completas dentro de los límites de diseño. Los archivos anteriores se conservan
con la identidad de su versión.

## Acceso a OpenAI en impartición

Ante un 401 comprueba primero dónde se ejecutó la llamada. Un listado local de modelos
con la CLI de Netlify no acredita el estado del despliegue. Los [secretos de Netlify](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/)
pueden no estar disponibles en la CLI. Comprueba el resultado de la operación del curso
en el entorno afectado mediante los estados de uso de IA, sin imprimir claves ni respuestas privadas.

Si falta la configuración de OpenAI o se rechaza la credencial, la generación de sesiones
se detiene. Ambos modelos usan el mismo acceso. Tras corregir el entorno, reanuda los
pendientes. Un 403 o 404 limitado a un modelo todavía permite probar el alternativo.

## Revisión de planes híbridos generados

La ficha aprobada determina la duración incluso con plantillas para sesiones más largas.
Una hora requiere tres o cuatro bloques. El quiz se reserva con minutos en el plan y
sus preguntas se generan en Materiales. Si una consigna incluye identificadores de
preguntas o intervalos de menos de cinco minutos, revisa el bloque antes de aprobar.
Contrasta las menciones por número con la posición actual de la lección vinculada.
Tras reordenar módulos vuelve a comprobar la vigencia de la agenda, incluso si se
recupera el orden anterior y se conservan las lecciones.

Si cambió el temario y todas las lecciones mantienen una asignación válida, «Revisar y conservar recorrido» permite abrir el diseño guardado como borrador. Revisa el orden, los tiempos y los objetivos antes de guardar. Guardar con una versión nueva deja los planes pendientes de actualización. Si faltan referencias, vuelve a proponer la agenda.

### Localizar un rechazo de respaldo de la sesion

El error de unidad puede incluir campos senalados por el revisor. El servidor
valida que existan en el material: solo muestra texto de titulos y puntos publicos
de diapositivas; en notas, soluciones y otros campos muestra unicamente la ruta.
Esto ayuda a revisar el campo sin publicar respuestas reservadas. El rechazo
sigue bloqueando el guardado y no autoriza a omitir la revision del resto del
material. Si no hay una ruta valida, se conserva el diagnostico general.

### Protección de trabajos de presentación sustituidos

El snapshot y la metadata guardan una identidad aleatoria de producción. El
worker firmado comprueba ese jobId y el checksum al leer y al actualizar. Una
plantilla elegida después no queda sustituida por un trabajo anterior, incluso
si ambos decks siguen sin HTML. Una actualización sin fila confirmada devuelve
SKIPPED. Los despachos anteriores sin jobId se rechazan; los decks terminados
siguen siendo legibles y un pendiente antiguo puede reproducirse tras caducar.
El ajuste con IA también requiere respaldo del texto aprobado antes de guardar;
no basta con que el contenido quepa en los campos.
