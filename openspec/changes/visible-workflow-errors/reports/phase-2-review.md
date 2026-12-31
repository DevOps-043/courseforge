# Fase 2 — Revisión previa del piloto de Creación y Base

Estado: revisión documental; integración pendiente. La persona responsable eligió
preparar esta revisión y dejar el código para la rama de errores. No se cambió
de rama ni se implementaron consumidores.

## Punto de partida verificado

El checkout está en `fix/materials-plan-match-and-error-logs`, HEAD `04f7fede`,
descendiente de la entrega de Fase 1 `c76f7c76`. Hay diez archivos previos de
Materiales con cambios o sin seguimiento. Se preservan y no se incluyen en este
trabajo. No se crean commits de errores en esa rama ni se ejecutan push, merge,
deploy o generación pagada. Antes de implementar habrá que retomar una rama de
errores sin trasladar por accidente esos cambios de Materiales.

La base compartida, la identidad de los seis layouts y GlobalToaster se conservan.
El [contrato vigente](../../../../docs/architecture/workflow-error-notifications.md)
y las [decisiones aprobadas](../phase-0-review.md) siguen siendo la referencia.
La revisión usa openspec-explore; no acepta Fase 2 ni autoriza Fase 3.

## Superficies y puntos de integración

Las líneas corresponden al checkout revisado; los IDs ERR son los del
[inventario](../../../../docs/research/workflow-error-inventory.md).
Las clasificaciones propuestas no cambian los contratos actuales.

| Caso | Archivo y punto actual | Tratamiento propuesto para el piloto |
| --- | --- | --- |
| ERR-CRE-01/02 | [ArtifactCreationForm.tsx](../../../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx), 98–103 | Sesiones y duración inválidas permanecen junto al campo; no son tarjetas del panel. Actualmente usan toast.error: su migración a ayuda local debe ser explícita. |
| ERR-CRE-03 | ArtifactCreationForm.tsx, handleGenerate, 95–137 | Sellar contexto al iniciar; reutilizar submission.requestId como identidad del curso, porque el servidor lo usa como artifactId. Rechazos sin discriminante y respuestas perdidas requieren la revisión descrita abajo. Resolver en queued/existing con artifactId; eso confirma aceptación, no finalización de la generación. |
| ERR-CRE-04 | [CourseSourceDraft.tsx](../../../../apps/web/src/domains/course-sources/CourseSourceDraft.tsx), createDraft, 16–37 | Validación de draftEditSchema local. Antes de existir artifactId, identificar el recurso como borrador con la idempotencyKey existente; conservarla en reintentos de la misma operación. Transporte, JSON inválido o respuesta sin artifactId: unconfirmed. Clasificar rechazos HTTP usando el contrato, sin comparar textos. |
| Recorrido documental de ERR-CRE-04/BASE-03 | [DocumentaryDraftEditor.tsx](../../../../apps/web/src/domains/course-sources/DocumentaryDraftEditor.tsx), save, 37–66 | Incluir el guardado del borrador ya creado para que el recorrido no quede parcialmente cubierto. Recurso curso/artifactId y título existente. Conservar draft, revisión y ayuda local; resolver al recibir revision confirmada. |
| ERR-BASE-01 | [CourseSourceBaseStart.tsx](../../../../apps/web/src/domains/course-sources/CourseSourceBaseStart.tsx), start, 20–41 | Sellar contexto y usar artifactId; pasar el título desde DocumentaryDraftEditor en lugar de inferirlo de la ruta. Mantener runId/idempotencia. Una respuesta perdida no acredita que no se haya reservado Base. |
| ERR-BASE-02 | [ArtifactBaseStage.tsx](../../../../apps/web/src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx), 96–103 | GENERATION_FAILED es diagnóstico persistido; presentarlo como failure con mensaje seguro, incluyendo orientación de facturación/respaldo ya existente cuando proceda. No emitir desde render ni desde un useEffect que observe validation_report. |
| ERR-BASE-03 | [ArtifactClientView.tsx](../../../../apps/web/src/app/admin/artifacts/[id]/ArtifactClientView.tsx), handleSaveContent, 230–269 | Recurso curso/artifactId, operación por sección guardada. Conservar edición y baseEditError. Captura sin confirmación: unconfirmed. Resolver solo cuando el resultado confirma el guardado. |
| ERR-BASE-04 | ArtifactClientView.tsx, handleRetryDocumentaryBase 272–284; handleRegenerate 293–320; reviewBase 323–359 | Separar reintento de despacho, regeneración, verificación de respaldo, aprobación y rechazo. Resolver cada ocurrencia en su propio éxito. Conservar confirmación de regeneración y bloqueos actuales. Mantener toasts de éxito/información; migrar exclusivamente los errores integrados. |
| Lectura de Base asociada al piloto | ArtifactClientView.tsx, syncGenerationSnapshot, 164–191 | Sondeo recursivo que continúa tras errores. Si falla la lectura: unconfirmed por recurso y operación; una tarjeta por racha, reiniciada tras lectura correcta. No cambiar intervalo, condición ni cancelación. Ingerir diagnósticos durables al recibir el snapshot. |

## Hallazgos que afectan a la clasificación

### Una respuesta fallida no implica ausencia de efectos

Se revisó [artifact.actions.ts](../../../../apps/web/src/domains/artifacts/actions/artifact.actions.ts):

- generateArtifactAction inserta el curso antes de configurar su modalidad y
  despachar el worker. El catch devuelve success:false sin exponer un discriminante
  de efecto para el cliente; puede existir un curso aunque se reciba ese resultado.
- regenerateArtifactAction modifica la Base antes de despachar. No se debe
  anunciar que el contenido anterior sigue intacto por haber fallado la llamada.
- persistBase puede guardar y después fallar en la invalidación de etapas
  posteriores. Su retorno success:false tampoco prueba por sí solo que no guardó.

En [course-source-base.action.ts](../../../../apps/web/src/domains/course-sources/course-source-base.action.ts),
startDocumentaryBaseAction puede confirmar la reserva aunque falle el despacho:
devuelve success:true para reconciliarlo. Eso no es un fallo de generación que
deba disparar otra ejecución.

En [course-source-http.ts](../../../../apps/web/src/domains/course-sources/course-source-http.ts),
la creación del borrador precede a initializeArtifactDelivery. Un error posterior
puede dejar un borrador creado sin confirmación recibida. No clasificar todo
HTTP 5xx como ausencia de borrador ni regenerar la clave de idempotencia por eso.

No se aceptará un clasificador basado en textos como «No se pudo…» o «Error…».
Las acciones mezclan validación, autorización, conflictos y fallos operativos en
success:false/error. Para la integración se debe elegir entre:

1. Mantener en ayuda local los rechazos que el cliente no pueda clasificar y
   conectar inicialmente al panel solo transporte/confirmación incierta y
   diagnósticos durables. Documentar la cobertura parcial por caso.
2. Proponer por separado un resultado discriminado compatible en las acciones
   ambiguas y revisar ese cambio antes de conectar todos los rechazos.

La opción 2 permite completar la clasificación sin adivinar. No se implementa
ni se considera aprobada en esta revisión. Tampoco se acepta enviar validaciones
al panel bajo la etiqueta de error operativo para aparentar cobertura completa.

### Diagnóstico presente al abrir un curso

El sondeo actual solo se activa cuando artifact.state es GENERATING. Abrir un
curso ya ESCALATED puede mostrar GENERATION_FAILED desde initialArtifact sin
ejecutar ese sondeo. Integrar únicamente el callback de consultas dejaría ese
caso fuera del panel.

Antes de implementar se debe definir una ingestión explícita de la lectura
inicial, con contexto sellado y token de ejecución/versión verificable. Puede
requerir una consulta inicial independiente; no debe convertirse en un espejo
de validation_report mediante useEffect ni alterar el sondeo existente por
inferencia. Mantener el diagnóstico local visible hasta resolver esa cobertura.

## Reglas concretas de integración

- Capturar contexto, recurso, título y operación al comenzar. No reconstruirlos
  usando la ruta actual cuando llega una respuesta de otro curso.
- La clave usa flujo, operación, tipo e ID de recurso. No usa mensaje, título,
  timestamp de respuesta ni un UUID nuevo en cada ciclo de sondeo.
- Separar el ID del recurso y la idempotencia de attempt. Un nuevo intento
  explícito puede iniciar otra racha sin generar otra operación remota ni cambiar
  la clave de idempotencia para obtener un aviso visible.
- Resolver con contexto sellado y attempt cuando exista. Una resolución tardía
  no debe borrar la tarjeta de otra organización o de un intento posterior.
- Consultar Base sin confirmación no equivale a detener su generación. El aviso
  neutral no habilita por sí mismo una regeneración ni modifica botones/reintentos.
- Proyectar mensajes seguros y referencias ya destinadas al usuario. No enviar
  al panel excepciones crudas, Database Error, trazas o cuerpos de proveedor.
- Mantener la ayuda junto al control, pero coordinar aria-live/role=alert para no
  anunciar dos veces la misma incidencia. Las validaciones locales conservan su
  anuncio; la tarjeta global es el anuncio de los fallos migrados.
- No modificar GlobalToaster, autenticación, organizationStore ni cookies. Las
  advertencias ajenas al piloto, SCORM, Materiales, HeyGen y Publicación quedan
  fuera de esta unidad.

## Matriz de aceptación que debe cubrir la implementación

| Escenario | Resultado exigido |
| --- | --- |
| Sesiones/duración/campos inválidos | Ayuda local, cero tarjetas de errores de flujo. |
| Creación aceptada en cola o curso existente por idempotencia | Navegación normal, resolución de la ocurrencia de inicio; sin afirmar generación terminada. |
| Curso o borrador creado, pero confirmación perdida | Aviso neutral, datos del formulario conservados y misma idempotencia al recuperar. |
| Guardado falla o queda sin confirmar | Edición conservada; clasificación acreditada y operación/recurso correctos. |
| Aceptación de Base reservada con despacho pendiente | No presentar otra ejecución como remedio automático. |
| GENERATION_FAILED al recibir snapshot y al abrir curso ya fallido | Aviso seguro visible una vez por ejecución; sin emisión desde render/espejo de estado. |
| Tres lecturas fallidas, cierre y más fallos | Una tarjeta con contador; no reaparece en la misma racha. |
| Lectura correcta y nuevo fallo idéntico | Nueva racha; el sondeo mantiene comportamiento y frecuencia. |
| Dos cursos con el mismo mensaje | Tarjetas y cierres independientes, cada una con su título. |
| Cambio de tenant/usuario durante una operación | Se descartan tanto reportes como resoluciones del contexto anterior. |
| Cerrar tarjeta durante guardado/generación | No cancelar, reintentar ni modificar el trabajo remoto. |
| Errores locales y panel simultáneos | Un anuncio de la incidencia; validaciones siguen accesibles junto al campo. |
| Móvil, temas, navegación, modales y teclado | Panel visible y cerrable a 320/1280 px, claro/oscuro, sin pérdida de captura o foco. |

## Orden propuesto y verificación

1. Resolver las dos decisiones de clasificación e ingestión inicial, sin alterar
   por defecto el contrato aprobado ni los endpoints.
2. Conectar creación y borradores; después guardado/revisión; por último lectura
   y diagnóstico persistido. Mantener commits locales revisables por unidad.
3. Añadir regresiones node --test con funciones reales y fronteras simuladas;
   ampliar la fixture local a los consumidores del piloto, sin proveedores ni IA.
4. Ejecutar test:workflow-errors, test:course-sources, lint, typecheck, docs:check,
   openspec:validate y diff --check; seleccionar las suites adicionales según el
   diff real y cerrar con verify:pr. Los scripts ya existen; no se acreditan aquí
   como ejecutados por el mero hecho de listarlos.
5. Registrar capturas del piloto y aceptación humana según el plan. No pasar a
   HeyGen/Publicación ni ejecutar staging/deploy sin autorización correspondiente.

## Verificación de esta revisión

Se inspeccionaron las fuentes y contratos descritos y se consultó
`openspec status --change visible-workflow-errors --json`. Que todos los artefactos
de planificación figuren como done no significa que el piloto esté implementado:
su casilla de ejecución sigue pendiente.

| Comprobación ejecutada | Código | Salida real |
| --- | --- | --- |
| npm run test:workflow-errors | 0 | tests 7; pass 7; fail 0 |
| npm run docs:check | 0 | Enlaces locales verificados: 819 documentos; catálogo canónico y enlaces nuevos. |
| npm run openspec:validate | 0 | Totals: 112 passed, 0 failed (112 items) |
| git diff --check -- openspec/changes/visible-workflow-errors | 0 | Sin diagnósticos. |
| Comparación SHA-256 de los archivos previos | 0 | Conservación verificada: 10/10 archivos previos sin cambios de contenido. |

Solo se añadieron esta revisión y sus enlaces en tasks/implementation-plan.
No se crearon commits en la rama de Materiales. No se ejecutaron lint, typecheck
global, verify:pr ni un smoke nuevo: no hubo cambios de código y los resultados
anteriores de Fase 1 no se presentan como una nueva ejecución de esas compuertas.
Las pruebas de siete casos acreditan la base compartida, no una integración del
piloto que todavía no existe.
