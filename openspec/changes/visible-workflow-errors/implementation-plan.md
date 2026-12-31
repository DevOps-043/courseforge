# Plan de implementación del manejador visual de errores

Estado: Entrega 0 completada; decisiones de Fase 0 aprobadas por la persona
responsable el 2026-12-30. Base de Fase 1 implementada sin consumidores, con
identidad servidor-cliente autorizada; Fase 2 y siguientes pendientes.
Solo commits locales. Sin push, merge a main, deploy ni reescritura de historia.

La parada inicial de identidad se desbloqueó por autorización expresa de los
seis layouts. Véase [evidencia y autorización](reports/phase-1-identity-stop.md).

## Punto de partida

- El [inventario](../../../docs/research/workflow-error-inventory.md) contiene
  86 fichas documentales y un índice de 92 entradas técnicas. No son conteos de
  incidentes distintos ni mediciones de frecuencia.
- El prototipo no aceptado está preservado en `prototype/workflow-errors`,
  commit `8e295cfa`, separado de main. Su revisión verificada está en
  [Fase 0](phase-0-review.md). No se trajeron su store, hooks, fachada, panel,
  guía de implementación ni informe de verificación a esta rama.
- La Entrega 0 está en `feat/visible-workflow-errors`: un único Toaster global,
  con tema y etiquetas en español. Antes de activarlo se mitigaron cuatro sitios
  de error de sondeo según el patrón aprobado. Véanse el
  [inventario B3](reports/sonner-polling-inventory.md) y la
  [evidencia de Entrega 0](reports/delivery-0.md).
- La prioridad se basa en impacto potencial, costo de repetición, pérdida de
  trabajo, bloqueo del curso y visibilidad del fallo. No se afirma qué errores
  son los más frecuentes en producción ni se asignan cifras de impacto sin datos.

## Orden de prioridad de los flujos

P1 identifica operaciones críticas para la primera entrega. P2 completa las
etapas principales del curso. P3 cubre herramientas auxiliares. El orden dentro
de cada prioridad indica la secuencia recomendada, no la severidad de todos los
mensajes del flujo. Una validación de un campo no hereda automáticamente P1.

| Orden | Prioridad | Flujo y casos del inventario | Motivo | Entrega propuesta |
| --- | --- | --- | --- | --- |
| 1 | P1 | Creación y Base: `ERR-CRE-*`, `ERR-BASE-*`. | Bloquean el inicio del curso o dejan guardado/generación sin confirmar. Es el piloto más directo del recorrido completo. | Generación, diagnóstico persistido, guardado y revisión visibles; captura conservada. |
| 2 | P1 | HeyGen: `ERR-HG-*`. Primero generación, créditos, resultado sin confirmar y fallos por escena/voz. | Repetir una solicitud puede consumir créditos o duplicar trabajo. La consulta del estado no siempre acredita fallo de generación. | Errores con contexto de escena/voz y diferencia entre fallo confirmado y estado sin confirmar. |
| 3 | P1 | Publicación: `ERR-PUB-*`. Primero envío y guardado sin confirmar. | Tiene efectos externos; repetir sin conocer el resultado puede ser incorrecto. | Mensaje de publicación visible, contexto del curso e identificador de solicitud cuando ya exista. |
| 4 | P1 | Guardado/recuperación del editor: `ERR-EDIT-03`; render o cancelación sin confirmar: `ERR-EDIT-06`; guardado automático de assets: `ERR-PROD-04`. | Una confirmación oculta puede llevar a perder trabajo, continuar con una versión equivocada o repetir un render activo. | Aviso persistente con cambios conservados y estado de escritura/render explícito. |
| 5 | P2 | Materiales y QA: `ERR-MAT-*`. | Procesos largos, reintentos y decisiones que bloquean la producción. | Fallos de generación, corrección, validación, recuperación y QA identificados por operación. |
| 6 | P2 | Temario y Plan: `ERR-TEM-*`, `ERR-PLAN-*`. | Bloquean etapas posteriores; tienen lectura/sondeo y revisiones independientes. | Errores separados de generación, lectura, edición, aprobación y configuración. |
| 7 | P2 | Fuentes documentales y curación: `ERR-DOC-*`, `ERR-CUR-*`. | Las fuentes condicionan el respaldo del curso. La extracción o curación puede fallar en segundo plano. | Diagnóstico por documento/búsqueda, códigos existentes traducidos a mensajes útiles y política/revisión visible. |
| 8 | P2 | Sesiones y entrega híbrida: `ERR-SES-*`. | Hay ejecuciones por unidad, versiones y recuperaciones; un lote no debe ocultar qué sesión falló. | Avisos por sesión/unidad, sin reabrirlos en cada consulta de estado. |
| 9 | P2 | Importación SCORM: `ERR-SCORM-*`. | Es una entrada alternativa al curso y necesita distinguir carga de procesamiento. | Errores de subida y procesamiento separados, conservando el diagnóstico recibido. |
| 10 | P2 | Producción de assets y slides: `ERR-PROD-01/02/03/05`, `ERR-SLIDE-*`. | Errores de medios, proveedores y trabajos de presentación interrumpen la producción. | Contexto del asset/deck y mensajes para cargas, importaciones, generación y exportación. |
| 11 | P3 | Editor avanzado, audio y herramientas de render: resto de `ERR-EDIT-*`. | Amplía cobertura de controles especializados; guardado crítico y render/cancelación sin confirmar ya se atienden en P1. | Diagnósticos de preview, audio, recortes, HTML y snapshots con estados claros. |
| 12 | P3 | Administración e integraciones auxiliares: `ERR-ADM-*`; presets y herramientas auxiliares de HeyGen. | Necesitan el mismo patrón visual, pero no condicionan todas las operaciones del curso. | Cobertura consistente de configuración, perfil, usuarios, bibliotecas y eliminación confirmada. |

Las guardas de seguridad, privacidad y autorización son criterios de aceptación
para todas las fases, independientemente de esta prioridad.

## Comportamiento visual propuesto

| Situación | Presentación y comportamiento esperado |
| --- | --- |
| Fallo operativo confirmado | Tarjeta flotante superior derecha, con flujo, operación, mensaje seguro y recurso comprensible cuando aplique. Cierre manual. |
| Resultado sin confirmar | Mensaje explícito de incertidumbre: consultar el estado antes de repetir. No afirmar que la operación falló, se canceló o no tuvo efecto. |
| Validación que bloquea un envío | Siempre local en v1; nunca va al panel. |
| Fallo de un lote | Una tarjeta por flujo + operación + recurso. Repeticiones de la misma racha suman ×N, sin crear nuevas tarjetas. |
| Error ya cerrado y sondeo equivalente | No reabrirlo por recibir otra vez el mismo estado. Una nueva ocurrencia o intento sí puede producir un aviso nuevo. |
| Acumulación o mensaje largo | Panel con altura limitada y desplazamiento propio. No descartar errores sin una decisión explícita del usuario. Evitar overflow horizontal. |
| Overlay, modal o diálogo nativo | Mantener el aviso visible e interactuable sobre el contexto activo, sin bloquear el resto de la operación ni robar foco al aparecer. |
| Sesión u organización distinta | Vaciar el panel y descartar reportes sellados con un contexto anterior al iniciar su operación. |
| Navegación interna | Conservar los avisos pendientes dentro del contexto autorizado, indicando a qué curso/recurso pertenecen. Recargar no implica conservar historial en la primera versión. |
| Éxito, información y requisitos de QA | Mantener su semántica. No convertir cada estado informativo o checklist editorial en una excepción. |

La primera versión tiene cierre individual y «Cerrar todos», sin temporizadores.
Cerrar oculta la racha, no afecta a sondeos ni operaciones. Una racha nueva tras
un éxito o un intento nuevo explícito vuelve a avisar. El recurso se muestra por
su título; los IDs internos no se muestran salvo una Referencia/id de solicitud
ya existente y destinada al usuario. No hay descarte automático por capacidad.
No añade reintentos automáticos ni botones que generen, cobren, publiquen o
eliminen recursos. Cualquier acción posterior tendría que conservar las guardas
y confirmaciones de la operación original.

## Contrato compartido a definir antes de integrar

### Decisiones técnicas de esta revisión

Reportar en el punto de fallo: catch o rama que procesa el rechazo/diagnóstico,
con identidad de ocurrencia que incluya recurso, operación e intento o transición
de estado. No derivar eventos globales reflejando un string de estado local con
useEffect. Una excepción necesita justificación individual, origen identificado,
guarda de transición y pruebas; no hay excepciones aprobadas por defecto.

Contrato mínimo acordado para diseñar Fase 1:

- Flujo y operación.
- Tipo: `failure` o `unconfirmed`; no existe `validation` en v1.
- Mensaje seguro, destinado al usuario.
- Recurso identificable: por ejemplo artifactId y título, o el ID/título del
  render, documento o escena según la operación. No mezclar dos cursos por texto.
- Clave de ocurrencia: flow + operation + resource.type + resource.id, nunca texto.
  Un attempt nuevo y distinto o la resolución tras un éxito inicia otra racha.
- ID de solicitud únicamente si el servidor ya lo proporciona. No confundir el
  ID de correlación HTTP con confirmación de que una mutación terminó.

Cada aviso incluye flow, operation, kind, message de texto seguro,
resource { type, id, title }, reference opcional y attempt opcional. Para
unconfirmed el texto neutral por defecto es: «No pudimos confirmar el resultado.
Consulta el estado antes de repetir la operación.» Nunca afirmar fallo/cancelación
por una respuesta perdida. Se sella con el contexto vigente al iniciar la operación.
Deduplicar únicamente por texto
puede mezclar errores iguales de dos cursos; deduplicar por cada respuesta de
sondeo puede inundar el panel. La estrategia concreta se verificará con las
pruebas del contrato aceptado; las pruebas del prototipo no la acreditan.

### Regla aprobada para errores de sondeo

Un aviso por racha de fallos, con una guarda useRef booleana y un ID estable de
Sonner/panel que incluya el recurso. La guarda se activa al emitir y se reinicia
cuando la consulta vuelve a funcionar. Cerrar un aviso no reinicia la guarda ni
detiene el sondeo. Una consulta correcta seguida del mismo error inicia una racha
nueva. No se modifican textos, intervalos, condiciones ni la semántica de los otros
avisos para introducir la guarda.

La Entrega 0 aplica esta regla a curación, dashboard de HeyGen, catch de consulta
de HyperFrames y lectura de lecciones de Producción. Es una mitigación local de
spam, no el contrato definitivo de identidad/organización de Fase 1.
En el futuro panel la misma racha activa suma contador ×N; cerrar la suprime sin
impedir el sondeo. resolveWorkflowOccurrence(clave) en el éxito habilita una racha
nueva; un attempt nuevo también. La mitigación booleana de Entrega 0 no se cambia
por este registro documental.

### Un único mecanismo para errores

Objetivo: todos los errores del alcance habilitado van al panel. Sonner se reserva
para éxito, información y carga; las advertencias que expresen un error se
clasifican y migran explícitamente. No se conserva el escape del prototipo que
manda un error con opciones/contenido enriquecido de vuelta a Sonner.

Los toast.error existentes se inventarían y reemplazarían por el reportador común
en su punto de fallo, con el contrato completo; no se intercepta o modifica Sonner
globalmente. Un adaptador temporal solo sería aceptable si termina en el mismo
panel y conserva recurso/operación/ocurrencia; no puede deducirlos a posteriori de
la ruta actual cuando la solicitud pertenecía a otro curso.

Hasta habilitar el panel, Entrega 0 conserva los toast.error existentes en Sonner.
La migración es por flujo: los no migrados siguen temporalmente en Sonner. Esa
convivencia no es un estado final. No se migra ningún consumidor en Fase 1.
El piloto de Creación/Base se probará en staging por la persona responsable con
matriz de aceptación y capturas; el despliegue requiere su autorización aparte.

### Contratos P1 existentes: fallo frente a resultado sin confirmar

Inspección estática de servidor, sin ejecutar mutaciones ni consultar proveedores.
El campo retryable de una respuesta no autoriza por sí solo repetir una operación.

| Flujo P1 | Evidencia de servidor existente | ¿Distingue ambos resultados? | Tratamiento del aviso sin cambiar HTTP |
| --- | --- | --- | --- |
| Creación/Base | [artifact.actions.ts](../../../apps/web/src/domains/artifacts/actions/artifact.actions.ts) devuelve success, artifactId y status queued/existing; el catch devuelve success:false/error. El snapshot expone estado/metadata de generación. | Parcial: distingue aceptación/estado persistido, pero no tiene un discriminante universal de efecto desconocido en el catch. | Si se pierde la confirmación, «No se pudo confirmar la operación; consulta el estado antes de repetir». No convertir todo success:false en ausencia de efecto. |
| Base documental | [course-source-base.action.ts](../../../apps/web/src/domains/course-sources/course-source-base.action.ts) conserva reserva para reconciliar despacho y puede devolver success:true aunque el despacho inmediato falle; otros errores son success:false/error. | Parcial: aceptación/reserva no significa contenido generado, y el mensaje genérico no es un discriminante estructural. | Distinguir reserva de finalización; consultar el curso ante incertidumbre. |
| HeyGen | [videos/route.ts](../../../apps/web/src/app/api/production/heygen/videos/route.ts) devuelve 202 y datos del trabajo; [heygen-video.service.ts](../../../apps/web/src/domains/production/providers/heygen/heygen-video.service.ts) y [jobs/[jobId]/route.ts](../../../apps/web/src/app/api/production/heygen/jobs/[jobId]/route.ts) exponen estado de trabajo y errores del proveedor. | Parcial: el trabajo persistido puede acreditar FAILED/SUCCEEDED; un error HTTP de consulta o transporte no acredita fallo de generación ni ausencia de cobro. | Mostrar diagnóstico confirmado solo con evidencia del trabajo; ante fallo de consulta, indicar estado sin confirmar y conservar el jobId existente. |
| Publicación | [publish/route.ts](../../../apps/web/src/app/api/publish/route.ts) reserva outbox, responde 202/pending y requestId; su catch 500 advierte que conserva envíos ya en cola. | Parcial: distingue encolado/recepción pendiente, pero un 500 no prueba que no exista un envío. | No anunciar «no publicado» ante transporte/500; consultar el estado existente, sin reenviar automáticamente. |
| Guardado del editor | [document/route.ts](../../../apps/web/src/app/api/production/hyperframes/drafts/[draftId]/document/route.ts) usa versiones/ETag, 409 por conflicto y errores con code, requestId, retryable y reason cuando existe. | Parcial: distingue conflictos y rechazos conocidos; una respuesta perdida no prueba que la escritura no se aplicó. | Conflicto con motivo seguro cuando está confirmado; ante respuesta perdida, conservar cambios y pedir confirmación de la versión antes de repetir. |
| Render/cancelación | [hyperframes-render-polling.service.ts](../../../apps/web/src/domains/production/hyperframes/hyperframes-render-polling.service.ts) devuelve action y providerStatus; [poll/route.ts](../../../apps/web/src/app/api/production/hyperframes/renders/[requestId]/poll/route.ts) expone estado durable. [cancel/route.ts](../../../apps/web/src/app/api/production/hyperframes/renders/[requestId]/cancel/route.ts) opera sobre el intento. | Parcial: estados durables acreditan progreso/resultado conocido; un fallo de consulta o pérdida de respuesta no acredita cancelación ni ausencia de render activo. | Indicar «estado/cancelación sin confirmar» y conservar el intento identificado. No declarar detenido por un error de red. |

No existe una distinción uniforme para todos los P1. La primera versión adopta
redacción neutral donde falte evidencia; no infiere la clase del aviso analizando
palabras del mensaje. Si se necesita un discriminante HTTP adicional o un recibo
de operación, se propone como cambio de contrato separado, pendiente de
autorización y pruebas de compatibilidad. No se implementa en esta entrega.

No se inventan códigos de error ni se cambian contratos HTTP en este plan. No se
interceptan indiscriminadamente todas las respuestas de fetch ni se convierte la
consola en un canal automático de mensajes al usuario. Los mensajes recibidos se
tratan como texto y no se renderiza HTML de un proveedor.

## Fases y unidades revisables

### Fase 0 — Revisar el diseño y el prototipo local

La revisión documental está realizada en [phase-0-review.md](phase-0-review.md).
Las ocho decisiones están aprobadas en ese documento; la aceptación del piloto
no está realizada ni se sustituye por esta aprobación de diseño.

1. Contrastar el prototipo con el comportamiento anterior, sin asumir que sus
   conexiones masivas o sus pruebas históricas son el diseño aceptado.
2. Revisar una muestra visual de Base, HeyGen y un modal del editor, con fallo
   simulado y resultado sin confirmar; distinguirla de un incidente real.
3. Acordar agrupación, cierre, contexto del recurso, limpieza por identidad y
   tratamiento de validaciones. Registrar qué piezas se pueden reutilizar y qué
   ajustes serían necesarios, sin implementarlos en la fase de planificación.

**Salida verificable:** decisiones documentadas, casos de prueba acordados y
alcance de la primera unidad de implementación. Esta solicitud no ejecuta la
implementación ni autoriza el despliegue.

### Fase 1 — Base compartida del manejador

Estado actualizado: base compartida incorporada desde cero en esta rama bajo
`apps/web/src/shared/notifications/`, sin consumidores de negocio. Contrato y
límites en [arquitectura](../../../docs/architecture/workflow-error-notifications.md)
y resultados en [evidencia de Fase 1](reports/phase-1-delivery.md).

Implementar o ajustar la región flotante, almacenamiento en memoria, contrato de
avisos, identidad de ocurrencias, cierre, accesibilidad y limpieza por sesión/
organización. Reutilizar tokens y dependencias ya presentes cuando satisfagan el
contrato. Evaluar explícitamente overlays y diálogos nativos.

**Salida verificable:** fixture local sin proveedores reales que demuestre
visibilidad, teclado, agrupación, historial en memoria y aislamiento del contexto.
No migrar todos los consumidores en esta unidad.

La implementación se escribe desde cero y no incorpora ninguna API basada en
texto. Solo se permite reutilizar selectivamente useSyncExternalStore, portal/
popover y CSS con tokens. Una región aria-live polite anuncia solo altas nuevas;
las tarjetas no llevan role=alert y los cierres no se anuncian como altas. La
elección de dialog anfitrión usa orden de apertura, no orden DOM.

**Precondición obligatoria 1.2:** desbloqueada por autorización expresa del
2026-12-30: pasar userId y organizationId verificados desde los seis layouts del
servidor a WorkflowIdentityBoundary. Sin modificar HTTP, cookies, Auth Bridge u
organizationStore; platform queda fuera de v1. La parada anterior se conserva
como evidencia histórica, junto al hallazgo preexistente de divergencia de tenant.

### Fase 2 — Piloto en Creación y Base

La [revisión previa](reports/phase-2-review.md) contrasta el alcance con el código
actual y deja pendientes la clasificación de retornos ambiguos y la ingestión
explícita del diagnóstico inicial. La persona responsable pidió preparar esa
revisión y reservar la implementación para la rama de errores.

Integrar los casos de mayor impacto `ERR-CRE-*` y `ERR-BASE-*`, incluyendo errores
devueltos en solicitudes y diagnósticos leídos de trabajos persistidos. Conservar
los campos y la ayuda local. Verificar que una respuesta sin confirmar no induzca
al usuario a repetir la generación.

Archivos principales: formulario de creación, borrador documental, inicio de Base,
`ArtifactClientView.tsx` y `ArtifactBaseStage.tsx`, enlazados en el inventario.

**Salida verificable:** recorrido de creación/guardado/generación/revisión con
fallos simulados, avisos visibles y datos de captura intactos. Usar este piloto
para cerrar el patrón antes de ampliar el número de flujos.

**Puerta de aceptación humana obligatoria:** al cerrar Fase 2, la persona
responsable prueba el piloto de Creación y Base en staging, con la matriz de
aceptación y capturas.
No se continúa con HeyGen ni Publicación hasta que esa aceptación quede registrada.
Un gate técnico aprobado no sustituye la aceptación humana.

### Fase 3 — Operaciones con costo, efectos externos y guardado crítico

Tratar como unidades separadas: HeyGen, publicación y guardado del editor.

- HeyGen: créditos insuficientes, fallos por escena/voz y consulta sin confirmar;
  ningún ensayo debe consumir créditos reales.
- Publicación: envío rechazado frente a envío sin confirmar, con mensajes e IDs
  existentes; ninguna prueba publica cursos reales.
- Editor: guardado automático, recuperación y conflictos de versión, conservando
  las ediciones y sin mostrar éxito cuando falta confirmación. Incluir render y
  cancelación sin confirmar: un fallo de consulta no acredita que el proceso se
  haya detenido ni autoriza a iniciar otro.

**Salida verificable:** cada unidad cubre sus casos P1, evita duplicados y no
repite efectos por mostrar o cerrar un aviso. No convertir un fallo de transporte
en autorización para generar/publicar de nuevo.

### Fase 4 — Completar las etapas del curso

Integrar Materiales/QA, Temario/Plan y Fuentes/Curación en unidades independientes.
Conectar tanto errores de acciones como diagnósticos persistidos y de sondeo.
Respetar las diferencias entre validación editorial, documento no apto y fallo
operativo. Una falla no debe reiniciar el trabajo del resto del lote.

**Salida verificable:** trazabilidad entre los casos `ERR-*` integrados, el punto
de UI y una prueba o evidencia de cada familia. No exigir una prueba por cada
frase equivalente de una API.

### Fase 5 — Sesiones, importaciones y producción

Integrar sesiones/unidades híbridas, SCORM, cargas de medios, proveedores y
presentaciones. Verificar fallos parciales de lotes, archivos rechazados,
exportaciones y tiempos de espera. Completar después audio/render, controles
HTML, snapshots, presets y administración según P3.

**Salida verificable:** contexto individual del recurso, validaciones locales
conservadas y errores accesibles dentro de las pantallas especializadas.

### Fase 6 — Cierre y preparación de entrega

Revisar el inventario contra el diff: casos cubiertos, excluidos y pendientes con
motivo. Ejecutar las comprobaciones aplicables, conservar capturas sintéticas y
resultados, revisar secretos/dependencias/contratos y preparar un resultado
revisable. No presentar las 86 fichas como cobertura de todas las excepciones
posibles del producto.

**Salida verificable:** evidencia del comportamiento acordado y comprobaciones
aprobadas, o bloqueo explícito. Publicación y despliegue quedan fuera de este plan
de trabajo local hasta que exista autorización específica.

## Matriz de aceptación y validación futura

| Dimensión | Evidencia necesaria |
| --- | --- |
| Visibilidad | Aviso accesible con scroll de página, contenedores recortados, overlay y diálogo nativo. |
| Responsive y temas | Claro/oscuro y anchos de 320 y 1280 px, sin overflow horizontal y con controles alcanzables. |
| Accesibilidad | Anuncio comprensible, nombres accesibles, cierre por teclado y conservación del foco al recibir avisos. |
| Persistencia | Sin desaparición por temporizador; cierre individual y navegación interna con contexto correcto. |
| Sondeo y nuevas ocurrencias | Mismo estado no duplica ni reabre avisos cerrados; un intento nuevo sí puede avisar. |
| Concurrencia | Dos recursos con el mismo texto mantienen contexto independiente; una respuesta vieja no se atribuye a la operación actual. |
| Identidad y privacidad | Logout/cambio de usuario u organización no conserva avisos ajenos; no hay secretos, URLs firmadas ni HTML ejecutable en los mensajes. |
| Integridad del flujo | No se pierden campos, no se repiten solicitudes pagadas y no se alteran estados de QA/publicación por notificar. |
| Diagnóstico | Se distingue fallo confirmado de resultado sin confirmar; se conserva el diagnóstico seguro que ya existe. |

Comandos disponibles que se seleccionarán según los archivos modificados:

- Fase 1 debe añadir test:workflow-errors a package.json y verify cuando sus pruebas
  cubran el contrato aprobado; actualizar CI y docs/standards/testing.md. Usar
  node --test con compilación TypeScript como el resto del repositorio. Incluir
  smoke Chrome local sin proveedores a 320/1280 px y claro/oscuro, anuncios de
  altas, teclado y dos diálogos abiertos en orden diferente al DOM. Las pruebas
  del prototipo no bastan. Si la precondición de identidad bloquea Fase 1,
  no añadir scripts ni afirmar que esas pruebas existen o fueron ejecutadas.
  Entrega 0 tiene pruebas focalizadas ejecutables con
  `node --test apps/web/tools/qa/sonner-polling.test.mjs`, sin cambiar la compuerta.
- `npm run test:course-sources`, `npm run test:course-delivery`,
  `npm run test:materials-generation -w apps/web`,
  `npm run test:curation -w apps/web`, `npm run test:publication -w apps/web`
  y `npm run test:coverage-gaps -w apps/web`, según dominio. Mantener proveedores
  y mutaciones externas simulados.
- `npm run lint`, `npm run typecheck`, `npm run docs:check` y `git diff --check`
  para los cambios pertinentes; `npm run verify:pr` para cerrar la entrega.

No se asigna una fecha ni una estimación de horas sin acordar capacidad y diseño.
La fase 0 puede precisar el esfuerzo tras revisar el prototipo; las fases 2 a 5
deben conservar unidades pequeñas, con aceptación independiente por flujo.

## Recuperación y límites

La revisión inicial debe identificar cómo retirar o ajustar únicamente las
conexiones de UI de una unidad si falla su validación, conservando la ayuda local
y la lógica de negocio. No ejecutar esa reversión sobre el trabajo existente
durante la revisión de decisiones. No se requieren migraciones de datos en el alcance
propuesto ni se añade un historial persistente, telemetría remota o captura de
trazas completas en la primera versión.

Se han implementado Entrega 0 y la base compartida de Fase 1. No se realizó el
piloto de Fase 2 ni se conectó ningún flujo. Las pruebas del prototipo siguen
siendo evidencia histórica; la fixture actual verifica la base, sin aceptar
integraciones futuras ni autorizar despliegues.
