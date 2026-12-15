# Análisis de hallazgos del tester: Architect y Academy

Fecha: 2026-12-15. Alcance: investigación y plan; sin correcciones de producto, generación IA, publicación, SQL remoto ni despliegue.

## Contexto y fuentes

- Actor y objetivo: creador de cursos híbridos; guardar y retomar un borrador, y corregir un temario sin descartarlo.
- Entrada: informe «Hallazgos tester Architect y Academy», fechado el 14 de diciembre de 2026, suministrado como Markdown. Sus propuestas son evidencia del tester, no autorización para ejecutar sus pasos en producción.
- Código contrastado: checkout principal, HEAD `1e8ea05c`; Git sin modificaciones al iniciar. No se verificó que producción ejecute este mismo commit ni el estado remoto de migraciones.
- Interfaz: visita de solo lectura a https://soflia-coursegen.netlify.app/ y al formulario de creación con la sesión ya disponible. Se observaron modalidades y «Preparar documentos antes de generar». La sesión corresponde a otra organización/actor que los del informe; no se abrió el curso del tester.
- Límites de interfaz: clicks de navegación no avanzaron consistentemente; navegación directa sí funcionó. Un selector del desplegable no encontró coincidencias y la captura agotó el tiempo. Estos fallos de automatización no prueban un defecto del producto. No se creó un borrador ni se ejecutó iteración/rechazo/descarte en producción.
- Evidencia ausente: capturas y videos nombrados en el informe no están adjuntos al Markdown; tampoco se dispone de las respuestas HTTP o consola de la reproducción original.
- Dominios: `artifacts`, `course-sources`, `syllabus`, `course-delivery`; Academy y Hub son consumidores externos cuyo código no se analizó en este checkout.
- Restricciones: identidad y organización en servidor, idempotencia, compatibilidad de cursos históricos, conservación del contenido previo y cero generación pagada implícita al guardar.

## Priorización

| Orden | Hallazgo | Tratamiento |
|---|---|---|
| 1 | H-02, fallo directo alto | Persistencia completa y reapertura de borrador. Investigar H-03 junto con él, sin asumir causa compartida. |
| 2 | H-08, fallo directo alto | Iteración y rechazo: reproducción con respuestas controladas, recuperación y estados visibles. |
| 3 | H-16, fallo directo medio | Precisar qué formulario pierde datos. Separar datos guardados de edición sin guardar. |
| 4 | H-07, fallo directo medio | Reordenamiento: funcionalidad ausente en los componentes inspeccionados; definir alcance accesible y persistencia. |
| Posterior | H-12 y H-09 | Validar primero el contrato Architect/Academy/Hub; no añadir agenda operativa por inferencia. |
| Posterior | H-01, H-04–H-06, H-10–H-11, H-13–H-15 | Dudas, mejoras o pruebas bloqueadas; no convertirlas en errores altos confirmados. |

H-13 no acredita una publicación fallida: el propio informe dice que A7 no terminó. El acceso a Hub y el curso completo son bloqueadores de QA declarados, no fallos confirmados.

## H-02: qué guarda realmente el borrador

### Evidencia comprobada en código

1. `apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx:337` pasa a `CourseSourceDraft` título y modalidad. Descripción, público y resultados del formulario no se pasan. `documentDraftId` vive en estado React y bloquea la generación normal mientras existe (`:57`, `:78`).
2. `apps/web/src/domains/course-sources/CourseSourceDraft.tsx:17` envía `title`, `deliveryConfig` e `idempotencyKey` a `POST /api/artifacts/drafts`. Guarda el identificador en estado local y promete que puede retomarse desde la lista.
3. `course-source.schema.ts:8` solo acepta esos campos. `course-source.repository.ts:11` llama `create_course_source_draft` con título, actor, organización y clave.
4. `supabase/migrations/20261105010000_course_owned_document_sources.sql:137` define la inserción con estado `DRAFT`, título en `idea_central` y `course_id = DOC-<id>`. No genera IA ni publica el curso.
5. `apps/web/src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx:75` reconoce ese identificador y ofrece `CourseSourceBaseStart` para `DRAFT`/`ESCALATED` sin contenido. Por tanto, en el código actual existe una ruta de continuación: no está probado que todos los borradores carezcan de acciones.
6. `CourseSourceBaseStart.tsx` mantiene el propósito en estado React y lo envía al iniciar Base; no ofrece guardado independiente del propósito. Recargar antes de iniciar no lo conserva mediante ese componente.
7. `course-source-http.ts:51` crea el borrador y después inicializa impartición. Son dos operaciones secuenciales: un fallo en la segunda puede dejar el primero creado aunque HTTP responda error. Debe probarse la recuperación idempotente; no se observó ese fallo remoto.

### Conclusión y límites

Existe una brecha demostrable entre conservar todos los datos capturados y el contrato de borrador documental, limitado a título/modalidad. No hay evidencia suficiente para afirmar que la inserción no ocurre o que el estado real sea «enviado». Ese texto es la descripción del tester; la ruta revisada devuelve `DRAFT`.

La reapertura ya está contemplada localmente. Antes de cambiarla, reproducir el curso con su estado real y contrastar versión desplegada, lectura de `course_id`, estado de Base y ruta de detalle. No resolverlo solo cambiando etiquetas.

### H-03 relacionado

`DeliveryStagePanel.tsx:64` llama `controller.refresh()`. `useCourseDelivery.ts:19` consulta `/api/artifacts/<id>/delivery`; no refresca la fila de Base ni inicia generación. La consulta no activa `busy` y no comunica éxito cuando el contenido sigue igual. Es compatible con la percepción de «no hizo nada», pero falta identificar que ese sea exactamente el botón del video/captura original.

## H-08: iterar y rechazar

### Evidencia comprobada en código

- `SyllabusGenerationHeader.tsx:62` conecta el botón con `onIterate`; el contenedor lo enlaza a `handleIterate` (`SyllabusGenerationContainer.tsx:121`, `:458`). No es un botón sin handler.
- `handleIterate` pone `STEP_GENERATING` antes de que termine `POST /api/syllabus`. El efecto de polling (`:389`) consulta inmediatamente y luego cada tres segundos. Si la primera lectura devuelve todavía el temario anterior, `applyTemario` acepta su estado y puede sacar la UI de generación antes de confirmar la reserva. Es una carrera posible deducida del flujo; falta reproducirla con latencias controladas.
- El servidor reserva una iteración conservando los módulos previos y devuelve aceptación del trabajo en background en Netlify (`apps/web/src/app/api/syllabus/route.ts:535`, `:588`). El cliente no vincula el polling a una versión/iteración esperada.
- El polling asigna un diagnóstico cuando recibe `STEP_ESCALATED`, pero después llama a `applyTemario` si hay módulos. Esa función termina con `setError(null)` (`:118`). En el caso de iteración fallida con módulos anteriores, el propio flujo borra el diagnóstico. El patrón también aparece en la carga inicial. Es un defecto lógico identificable por inspección; no demuestra por sí solo la causa del video.
- `handleReject` (`:249`) hace `PATCH /api/syllabus` con `STEP_REJECTED`; no regenera. `SyllabusReviewPanel.tsx` oculta las acciones de revisión tras rechazar y ofrece descarte; el botón superior de iteración sigue dependiendo del origen y del límite.
- El servidor aplica validaciones estructurales al aprobar, dentro de `if (state === STEP_APPROVED)` (`route.ts:238`). No se encontró en esa rama una validación que impida rechazar por haber eliminado un módulo. No debe eliminarse la guarda de aprobación para «arreglar» el rechazo.
- `syllabus.service.ts:80` lee `error` al fallar el inicio; otras operaciones también leen `message`. Conviene alinear el diagnóstico para conservar el mensaje útil del servidor.

### Conclusión y límites

Hay riesgos concretos de sincronización y de pérdida del diagnóstico. La falta de respuesta del rechazo continúa sin causa raíz confirmada: requiere estado inicial, permiso efectivo, petición PATCH, respuesta y lectura posterior. Además, el resultado esperado del tester equipara rechazar con regenerar, mientras el contrato actual separa ambas acciones. La solución inicial propuesta conserva «Rechazar» como decisión de revisión y ofrece un siguiente paso explícito para iterar; la regeneración debe seguir siendo una acción consciente.

## Plan de corrección y aceptación

### 1. Reproducción y contrato del borrador

- Crear el cambio OpenSpec antes de modificar contratos. Vincular `course-owned-document-sources` y `unify-workshop-authoring-form`; no rehacer esas capacidades.
- En entorno de prueba, llenar título, descripción, público, resultados y modalidad; guardar, recargar, abrir desde listado y desde enlace directo. Registrar petición/respuesta, estado y campos relevantes sin secretos ni contenido privado de producción.
- Repetir con propósito documental, archivo cargado, sin archivos y un fallo de inicialización posterior a crear el borrador.
- Ampliar el contrato de guardado para los datos autorales necesarios y ofrecer edición/guardado y enlace de continuación sobre el mismo ID. Elegir el almacenamiento conforme a los contratos existentes; si exige migración, hacerla aditiva y preparar compatibilidad, sin aplicarla remotamente durante implementación.
- Criterios: todos los campos guardados reaparecen; el curso sigue editable y `DRAFT`; guardar no llama IA ni publica; repetir la misma solicitud no duplica; el reintento tras inicialización parcial recupera el mismo curso; usuario u organización ajenos reciben denegación.
- H-03: indicar qué estado se actualiza, mostrar consulta en curso y resultado/error. No convertir refresco en un comando de generación.

### 2. Reproducción y recuperación del temario

- Fixture de temario generado: borrar el último módulo, guardar, comprobar que aprobar falla, iterar y observar POST + GET; probar rechazo con PATCH + GET. No descartar el temario para validar estos caminos.
- Introducir respuestas controladas: GET antiguo antes del POST aceptado, POST lento, error 409/403/503, worker fallido conservando módulos, recarga a mitad de ejecución y límite de iteraciones.
- Corregir la coordinación de reserva/polling para que una respuesta anterior no termine la iteración nueva. Conservar errores y módulos previos; mostrar progreso y recuperación cerca de la acción. Alinear el consumo de mensajes HTTP.
- Añadir estado pendiente para revisión y protección frente a envíos repetidos. Mostrar el resultado de rechazar y una acción explícita para la siguiente iteración, sin iniciar IA automáticamente por rechazar.
- Criterios: una acción inicia como máximo una nueva ejecución; un GET anterior no sustituye su estado; éxito muestra el nuevo temario; fallo conserva el anterior y muestra diagnóstico; recargar permite recuperar progreso; rechazo persiste y es visible; aprobación sigue bloqueando cobertura incompleta.

### 3. Segunda tanda

- H-16: inventariar formularios afectados; el informe no identifica uno concreto. Guardado explícito para datos durables y aviso de cambios sin guardar según el flujo. No persistir indiscriminadamente datos de cursos en almacenamiento del navegador.
- H-07: `SyllabusViewer` y `SyllabusModuleCard` inspeccionados no implementan drag/drop ni callbacks de reordenamiento. Definir si se exige mover entre módulos además de dentro de ellos; incorporar alternativa por teclado, conservar IDs, guardar por contrato existente e invalidar dependencias pertinentes.
- Después abordar jerarquía de agenda y textos. H-12 requiere contrastar responsabilidad de planificación pedagógica frente a programación operativa en Hub/Academy.
- Retomar Academy con un curso de prueba ya publicado por un flujo autorizado y acceso adecuado a Hub. No publicar un curso como consecuencia implícita de esta investigación.

## Verificación y evidencia

Las suites existentes de `syllabus-duration` prueban utilidades/contratos, no reproducen la carrera de React. Las de `course-sources` tampoco acreditan por sí solas reapertura visual ni el esquema remoto. Añadir regresiones de orquestación y UI para los escenarios anteriores durante implementación.

Línea base ejecutada:

| Comando | Resultado |
|---|---|
| `npm run test:syllabus-duration --workspace=apps/web` | Código 0; 39 pruebas aprobadas entre las nueve suites ejecutadas. |
| `npm run test:course-sources --workspace=apps/web` | Código 0; 86 pruebas aprobadas. |
| `npm run docs:check` | Código 0; 519 documentos comprobados en el alcance del catálogo y enlaces nuevos. No acredita contenido semántico ni reproducción de errores. |
| `git diff --check` | Código 0; no había cambios rastreados; el informe era nuevo, por lo que este comando no comprobó su contenido. |

Para las correcciones: suites de fuentes/temario, autorización según impacto, tipos y compuerta `verify:pr`; QA visual de guardar–recargar–retomar e iterar–rechazar–recuperar. No afirmar aceptación desplegada a partir de suites locales. No se ejecutaron build ni `verify:pr` en esta investigación sin cambios de producto.

No se cambió código del producto. No se accedió a secretos, no se creó contenido de prueba en producción y no se hicieron commits ni pushes.
