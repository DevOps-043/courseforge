# Inventario de errores visibles

Fuente canónica para localizar los errores revisados en CourseForge por flujo,
condición, mensaje y archivo. La revisión parte del checkout local y sus cambios
sin commit sobre `55d513f6`; no representa un registro de incidentes de producción
ni una prueba de todos los proveedores externos.

## Alcance y lectura

- **F**: fallo operativo, de comunicación o resultado sin confirmar.
- **V**: validación de entrada o requisito del flujo; no necesariamente es una excepción técnica.
- **D**: diagnóstico de un trabajo, proveedor o estado persistido.
- Las frases entre comillas son mensajes de referencia del código. El resto
  describe condiciones. Cuando se muestra `result.error`, `error.message` o el
  mensaje de un proveedor, el texto final es variable y no tiene un catálogo finito.
- Los identificadores `ERR-*` pertenecen a este inventario; no se presentan como
  nuevos códigos HTTP, códigos del proveedor o contratos de la aplicación.
- Los archivos enlazados localizan el punto de presentación o manejo en el
  frontend. No implican que ahí esté la causa raíz del fallo.
- La localización no acredita frecuencia, severidad, causa raíz ni reproducción
  en producción. La captura visual mostrada en la conversación utilizó errores
  simulados y no es evidencia de incidentes reales.

El prototipo no aceptado quedó separado en prototype/workflow-errors, commit
8e295cfa. Este inventario conserva la localización de casos; la columna «Conexión»
del índice técnico describe ese prototipo, no un panel implementado en la rama
activa. Entrega 0 solo monta Sonner y mitiga los avisos repetidos aprobados.

## Mapa de documentación

| Consulta | Fuente |
| --- | --- |
| Qué puede fallar, en qué flujo y dónde localizarlo | Este inventario y sus casos `ERR-*`. |
| Índice de los 92 archivos registrados durante la revisión | Sección «Índice técnico por archivo», al final de este documento. |
| Qué se reutiliza, ajusta o descarta del prototipo | [Revisión de Fase 0](../../openspec/changes/visible-workflow-errors/phase-0-review.md). |
| Qué se verificó en Entrega 0 y qué fue simulado | [Evidencia de Entrega 0](../../openspec/changes/visible-workflow-errors/reports/delivery-0.md). |
| Alcance de Entrega 0 y diseño propuesto | [Diseño del cambio](../../openspec/changes/visible-workflow-errors/design.md). |
| Prioridad de los flujos y fases siguientes propuestas | [Plan de implementación](../../openspec/changes/visible-workflow-errors/implementation-plan.md). |
| Avisos automáticos revisados, frecuencia y mitigaciones de racha | [Inventario B3 de Sonner](../../openspec/changes/visible-workflow-errors/reports/sonner-polling-inventory.md). |

## Hallazgos de presentación anteriores a la implementación local

- No había un Toaster global montado para las 32 importaciones de Sonner.
- Los errores locales se mostraban junto a formularios, acordeones o paneles con
  scroll propio; su visibilidad dependía de la posición y los overlays.
- Base utilizaba un aviso local con temporizador; producción aún tenía cuatro
  alertas nativas.

## Flujos y familias detectadas

| Flujo | Familias de fallo localizadas |
| --- | --- |
| Creación y Base | Validación de captura/duración, generación, guardado, edición y revisión. |
| Temario | Lectura y polling, generación/iteración, importación, documentos, prompt, edición y QA. |
| Plan | Carga, configuración, generación, aprobación/rechazo, duración y guardado. |
| Fuentes | Curación, pausa/cancelación, biblioteca, extracción, carga, política/revisión e importación histórica. |
| Materiales | Lectura, generación, recuperación de intentos, correcciones, QA y descargas. |
| Sesiones | Agenda, contenido, versiones, ejecuciones/unidades, decks y B-rolls. |
| HeyGen | Configuración, catálogo/avatares, presets, guardado de escenas, generación de avatar/voz, consulta e importación de históricos. |
| Producción/editor | Subidas, proveedores, presentaciones, audio, preview, edición/autoguardado, renders y diagnósticos. |
| Publicación/administración | Datos del curso, mapeo de video, guardado/publicación e integraciones. |

## Casos localizados por flujo

86 fichas documentales agrupadas por flujo. Algunas reúnen varias condiciones o
mensajes variables; esta cifra no es un conteo de incidentes ni de todas las
excepciones posibles del producto.

### Creación y Base

| ID | Tipo | Condición o mensaje de referencia | Archivo de presentación/manejo |
| --- | --- | --- | --- |
| ERR-CRE-01 | V | Ajustes de sesiones inválidos: «Revisa los ajustes de las sesiones». | [ArtifactCreationForm.tsx](../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx) |
| ERR-CRE-02 | V | Política de duración inválida; se presenta el primer error del esquema o «Configuración de duración inválida». | [ArtifactCreationForm.tsx](../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx) |
| ERR-CRE-03 | F | Fallo al generar el curso: «Error generando el artefacto: …» o «Ocurrió un error inesperado». | [ArtifactCreationForm.tsx](../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx) |
| ERR-CRE-04 | V/F | Datos del borrador inválidos o guardado sin confirmar. La validación incluye título, público, resultados, ID y duración. | [CourseSourceDraft.tsx](../../apps/web/src/domains/course-sources/CourseSourceDraft.tsx) |
| ERR-BASE-01 | F | No se pudo iniciar Base o confirmar su inicio. | [CourseSourceBaseStart.tsx](../../apps/web/src/domains/course-sources/CourseSourceBaseStart.tsx) |
| ERR-BASE-02 | D | Diagnóstico `GENERATION_FAILED`, bloqueo de facturación HTTP 402 y orientación de rechazo del respaldo documental cuando existe. | [ArtifactBaseStage.tsx](../../apps/web/src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx) |
| ERR-BASE-03 | F | Guardado de cambios no confirmado; se conserva el mensaje de error del resultado o de conexión. | [ArtifactClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/ArtifactClientView.tsx) |
| ERR-BASE-04 | F | Fallo al iniciar/confirmar la regeneración, comprobar el respaldo o confirmar el cambio de estado de revisión. | [ArtifactClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/ArtifactClientView.tsx) |

### Importación SCORM

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-SCORM-01 | F | Fallo al subir el paquete: «Error al subir el archivo» / «Error en la subida», o diagnóstico recibido. | [ScormImportFlow.tsx](../../apps/web/src/app/admin/artifacts/new/components/ScormImportFlow.tsx) |
| ERR-SCORM-02 | F | Fallo al procesar el curso importado: «Error al procesar el curso: …». | [ScormImportFlow.tsx](../../apps/web/src/app/admin/artifacts/new/components/ScormImportFlow.tsx) |

### Temario

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-TEM-01 | V | Ruta/fuentes necesarias ausentes o límite de iteraciones alcanzado. | [SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) |
| ERR-TEM-02 | F/D | Generación no confirmada o fallida; diagnóstico recuperado del temario. | [SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) |
| ERR-TEM-03 | F | Consulta inicial o sondeo del temario fallidos; versión solicitada todavía no recuperada. | [SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) |
| ERR-TEM-04 | F | Prompt configurado no disponible, revisión no guardada o reinicio fallido. | [SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) |
| ERR-TEM-05 | F | El temario se guardó, pero no se pudo avisar a las fases siguientes del cambio. | [SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) |
| ERR-TEM-06 | V/F | Documentos con formato, tamaño o cantidad no permitidos; fallo durante la carga. | [SyllabusDocumentUploader.tsx](../../apps/web/src/domains/syllabus/components/SyllabusDocumentUploader.tsx) |
| ERR-TEM-07 | F | Fallo al guardar módulos/lecciones editadas. | [SyllabusViewer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusViewer.tsx) |
| ERR-TEM-08 | F | Fallo de importación, consulta de progreso o recarga de la revisión importada. | [use-syllabus-import.ts](../../apps/web/src/domains/syllabus/import/use-syllabus-import.ts) |

### Plan instruccional

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-PLAN-01 | F | Sesión expirada, lectura del plan fallida o problema con la organización activa. | [InstructionalPlanGenerationContainer.tsx](../../apps/web/src/domains/plan/components/InstructionalPlanGenerationContainer.tsx) |
| ERR-PLAN-02 | F | Solicitud de generación/validación fallida o error de conexión. | [InstructionalPlanGenerationContainer.tsx](../../apps/web/src/domains/plan/components/InstructionalPlanGenerationContainer.tsx) |
| ERR-PLAN-03 | V/F | Plan incompleto que no puede aprobarse; fallo al aprobar, rechazar o avanzar el artefacto. | [InstructionalPlanGenerationContainer.tsx](../../apps/web/src/domains/plan/components/InstructionalPlanGenerationContainer.tsx) |
| ERR-PLAN-04 | F | Duración no actualizada o respuesta que no devuelve el plan recalculado. | [InstructionalPlanGenerationContainer.tsx](../../apps/web/src/domains/plan/components/InstructionalPlanGenerationContainer.tsx) |
| ERR-PLAN-05 | F | Fallo al guardar ediciones o error de conexión durante el guardado. | [useInstructionalPlanEditor.ts](../../apps/web/src/domains/plan/hooks/useInstructionalPlanEditor.ts) |

### Fuentes documentales

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-DOC-01 | F | Biblioteca no disponible o texto del documento no consultable. | [CourseSourceLibrary.tsx](../../apps/web/src/domains/course-sources/CourseSourceLibrary.tsx) |
| ERR-DOC-02 | V | Más de 8 archivos/40 MB por lote, archivo fuera de 1 byte a 15 MB, sustitución con más de un archivo o formato/nombre no compatible. | [CourseSourceLibrary.tsx](../../apps/web/src/domains/course-sources/CourseSourceLibrary.tsx) |
| ERR-DOC-03 | F | Fallo al procesar, confirmar carga, recuperar, descargar o retirar un original. | [CourseSourceLibrary.tsx](../../apps/web/src/domains/course-sources/CourseSourceLibrary.tsx) |
| ERR-DOC-04 | D | Extracción fallida; ver los códigos y significados de la tabla siguiente. | [CourseSourceLibrary.tsx](../../apps/web/src/domains/course-sources/CourseSourceLibrary.tsx) |
| ERR-DOC-05 | F | Política de fuentes no verificable o conjunto no preparado para continuar a Materiales. | [CourseSourceCuration.tsx](../../apps/web/src/domains/course-sources/CourseSourceCuration.tsx) |
| ERR-DOC-06 | V/F | Configuración recibida fuera de contrato, configuración no disponible o revisión no guardada/actualizada. | [CourseSourceReviewPanel.tsx](../../apps/web/src/domains/course-sources/CourseSourceReviewPanel.tsx) |
| ERR-DOC-07 | F | Fallo de importación de fuentes históricas. | [CourseSourceLegacyImport.tsx](../../apps/web/src/domains/course-sources/CourseSourceLegacyImport.tsx) |
| ERR-DOC-08 | F | Conciliación fallida o resultado de purga sin confirmar; el mensaje pide consultar el estado. | [CourseSourceReconciliation.tsx](../../apps/web/src/domains/course-sources/CourseSourceReconciliation.tsx) |
| ERR-DOC-09 | F | Error de edición del borrador documental o consulta del estado de búsqueda de fuentes. | [DocumentaryDraftEditor.tsx](../../apps/web/src/domains/course-sources/DocumentaryDraftEditor.tsx), [CourseSourceSearchStatus.tsx](../../apps/web/src/domains/course-sources/CourseSourceSearchStatus.tsx) |

Códigos de extracción ya definidos en el frontend, asociados a `ERR-DOC-04`:

| Código existente | Significado presentado |
| --- | --- |
| `SOURCE_READ_FAILED` | No se pudo leer el original almacenado. |
| `SOURCE_FORMAT_INVALID` | No se pudo interpretar el formato. |
| `TEXT_LIMIT` | El texto superó el límite de extracción del intento. |
| `COURSE_TEXT_LIMIT` | El curso alcanzó su presupuesto de texto activo. |
| `INSUFFICIENT_TEXT` | No hay suficiente texto extraíble; se requieren al menos 50 caracteres. Un PDF escaneado puede necesitar OCR. |
| `SOURCE_PERSIST_FAILED` | Se leyó el documento, pero no se pudo guardar el texto. |

### Curación de fuentes web

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-CUR-01 | F | Error al cargar o iniciar la curación. | [useCuration.ts](../../apps/web/src/domains/curation/hooks/useCuration.ts) |
| ERR-CUR-02 | F | Fallo al limpiar fuentes generadas o no aptas. | [useCuration.ts](../../apps/web/src/domains/curation/hooks/useCuration.ts) |
| ERR-CUR-03 | F | No se pudo pausar o detener la curación. | [useCurationControls.tsx](../../apps/web/src/domains/curation/hooks/useCurationControls.tsx) |
| ERR-CUR-04 | F | Fallo del servicio de validación: «Fallo la validacion: …». | [useCurationValidation.ts](../../apps/web/src/domains/curation/hooks/useCurationValidation.ts) |
| ERR-CUR-05 | F | Fallos al cargar/guardar modelos, prompts, historial o configuración de curación. | [CurationSettingsManager.tsx](../../apps/web/src/domains/curation/components/CurationSettingsManager.tsx) |

### Materiales y QA

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-MAT-01 | F | Error al cargar materiales o iniciar su generación. | [useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) |
| ERR-MAT-02 | F | Recuperación de intentos no confirmada o iteración dirigida fallida. | [useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) |
| ERR-MAT-03 | F | Fallo al validar lección/materiales o marcar una lección para corrección. | [useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) |
| ERR-MAT-04 | V/F | No hay materiales para enviar/evaluar, envío a QA fallido o decisión no aplicada. | [useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) |
| ERR-MAT-05 | F | Fallo al reiniciar la generación. | [useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) |
| ERR-MAT-06 | F | Descargas no disponibles. | [MaterialDownloadsPanel.tsx](../../apps/web/src/domains/materials/components/MaterialDownloadsPanel.tsx) |
| ERR-MAT-07 | F | Fallos del inicio y revisión de materiales híbridos. | [HybridMaterialsWorkspace.tsx](../../apps/web/src/domains/materials/components/HybridMaterialsWorkspace.tsx), [HybridMaterialsQaPanel.tsx](../../apps/web/src/domains/materials/components/HybridMaterialsQaPanel.tsx) |

#### Incidencia adicional verificada: Materiales con otro plan

La revisión del 31 de diciembre añade un caso real a las 86 fichas originales;
no altera el conteo histórico ni acredita una integración del panel en Materiales.

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-MAT-08 | V/D | Objetivo o componentes de la lección persistida incompatibles con el plan vigente. La guarda aborta antes del proveedor, pero el manejador muestra `Generación · GENERATION_FAILED` y recomienda reintentar. | [Guarda de generación](../../apps/web/netlify/functions/shared/materials-generation-runtime.ts), [reutilización de lecciones](../../apps/web/netlify/functions/shared/materials-generation-helpers.ts), [clasificador](../../apps/web/src/lib/material-generation-error.ts) |

Es una precondición curricular identificable; una vez despachado el worker queda
como diagnóstico del intento, distinto de cuota, timeout o fallo del proveedor.
La corrección local lo clasifica como `MATERIAL_PLAN_CHANGED`; su disponibilidad
en producción depende de la migración y del despliegue del cambio funcional.
Repetir sin reconciliar entradas no la resuelve. La excepción debe conservar un
código específico y una acción de recuperación segura, sin copiar objetivos,
fuentes privadas ni excepciones arbitrarias. El panel por sí solo no corrige la
desincronización. Evidencia, hipótesis del guardado de política y criterios para
la corrección: [revisión del incidente](../../openspec/changes/visible-workflow-errors/reports/materials-plan-drift-2026-12-31.md).

### Sesiones y flujo híbrido

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-SES-01 | F | Fallo al iniciar generación, proponer o guardar la agenda. | [AgendaEditor.tsx](../../apps/web/src/domains/course-delivery/components/AgendaEditor.tsx) |
| ERR-SES-02 | V/F | Quiz incompleto/inválido o sesión no guardada. Se validan enunciado, opciones, respuesta, explicación, fuentes e identificadores. | [DeliveryContentEditor.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryContentEditor.tsx) |
| ERR-SES-03 | F/D | Fallo de consulta/comando, `run.last_error` o errores de las unidades de generación. | [useCourseDelivery.ts](../../apps/web/src/domains/course-delivery/hooks/useCourseDelivery.ts), [DeliveryStagePanel.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryStagePanel.tsx) |
| ERR-SES-04 | F | Revisión no consultable o borrador no recuperado. | [DeliveryRestorePanel.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryRestorePanel.tsx) |
| ERR-SES-05 | F | Presentación no recuperada o consulta/confirmación que agota el tiempo disponible. | [DeliverySessionDeck.tsx](../../apps/web/src/domains/course-delivery/components/DeliverySessionDeck.tsx) |
| ERR-SES-06 | F | Clips no consultables, confirmación agotada o reproducción fallida por acceso privado. | [DeliverySessionBrolls.tsx](../../apps/web/src/domains/course-delivery/components/DeliverySessionBrolls.tsx) |
| ERR-SES-07 | F | Cambio de asignación de lección no confirmado. | [HybridLessonAssignments.tsx](../../apps/web/src/domains/course-delivery/components/HybridLessonAssignments.tsx) |

### HeyGen: avatares, escenas, voces y LiveAvatar

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-HG-01 | F | Conexión no consultable, API key no guardada/validada o desconexión fallida. | [HeygenIntegrationCard.tsx](../../apps/web/src/app/admin/integrations/HeygenIntegrationCard.tsx) |
| ERR-HG-02 | V | API key sin configurar antes de sincronizar/generar; selección sin escenas aplicables o escenas sin guion. | [HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) |
| ERR-HG-03 | F | Perfil, presets, catálogo o escenas no disponibles; sincronización de catálogo fallida. | [HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) |
| ERR-HG-04 | F/D | Generación de video de avatar/voz fallida o trabajo nuevo sin confirmar. Fallos reportados por escena o voz. | [HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) |
| ERR-HG-05 | F | Último trabajo o estado de clips/proveedor no consultable. | [HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) |
| ERR-HG-06 | F | Fallo al guardar clips, limpiar assets generados o recuperar/importar históricos. | [HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) |
| ERR-HG-07 | D | Créditos API insuficientes: código existente `MOVIO_PAYMENT_INSUFFICIENT_CREDIT`. | [useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) |
| ERR-HG-08 | F/D | Tiempo de espera agotado para el render o error de importación/consulta de estado. | [useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) |
| ERR-HG-09 | F | Preset de escena no guardado. | [ScenePresetPanel.tsx](../../apps/web/src/app/admin/heygen/ScenePresetPanel.tsx) |
| ERR-HG-10 | F | Fallos al cargar HeyGen/LiveAvatar, iniciar operación, guardar, conectar LiveAvatar, crear embed, cargar assets o buscar audio. | [HeygenPlatformTools.tsx](../../apps/web/src/app/admin/heygen/HeygenPlatformTools.tsx) |

`ERR-HG-08` también incluye el aviso añadido en la implementación local previa
para un fallo de consulta automática que antes solo se registraba en consola.
No se presenta ese texto nuevo como un mensaje histórico del producto. Los
créditos insuficientes y demás fallos del proveedor se localizaron en el código;
no se provocaron consumos pagados para reproducirlos.

### Producción de assets y presentaciones

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-PROD-01 | V/F | Guion/storyboard ausente para exportar o generar prompts; límite de API alcanzado o generación de prompts fallida. | [useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) |
| ERR-PROD-02 | V/F | Fallo al subir voz, música, slides, B-roll, avatar o video; resolución no verificable o tamaño/formato no admitido. | [useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) |
| ERR-PROD-03 | F | Fallo al preparar/generar un deck, exportar slides o buscar/importar en Artlist y proveedores de almacenamiento. | [useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) |
| ERR-PROD-04 | F | Lecciones de producción no actualizadas o cambio de assets no guardado automáticamente. | [VisualProductionContainer.tsx](../../apps/web/src/domains/materials/components/VisualProductionContainer.tsx) |
| ERR-PROD-05 | F | Componentes de ensamblaje no cargados; se conserva el editor abierto. | [PostproductionAssemblyContainer.tsx](../../apps/web/src/domains/materials/components/PostproductionAssemblyContainer.tsx) |
| ERR-SLIDE-01 | V/F/D | `componentId` ausente, trabajo de slides fallido/no recuperable o generación de deck fallida. | [SofliaEngineSlidesGenerator.tsx](../../apps/web/src/app/admin/slides/SofliaEngineSlidesGenerator.tsx) |
| ERR-SLIDE-02 | F | Fallos de plantillas, importación, edición e iteración de slides. | [SlideTemplateStudioClient.tsx](../../apps/web/src/app/admin/slides/templates/SlideTemplateStudioClient.tsx), [ImportSlideTemplateDialog.tsx](../../apps/web/src/domains/production/slides/import/components/ImportSlideTemplateDialog.tsx), [SlideIterationControl.tsx](../../apps/web/src/domains/production/slides/components/SlideIterationControl.tsx) |

### Editor de video, audio, HTML y renders

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-EDIT-01 | F | Composición no cargada o historial de snapshots no disponible. | [NativeCompositionPreview.tsx](../../apps/web/src/domains/materials/components/composition-editor/NativeCompositionPreview.tsx) |
| ERR-EDIT-02 | F/D | Reproducción fallida, audio bloqueado por el navegador, acceso al medio que debe renovarse o canal de comparación cerrado. | [NativeCompositionPreview.tsx](../../apps/web/src/domains/materials/components/composition-editor/NativeCompositionPreview.tsx) |
| ERR-EDIT-03 | V/F | Cambios pendientes que impiden otra operación, exceso de cambios en cola, escritura anterior sin confirmar o versión incompatible al recuperar cambios. | [NativeCompositionPreview.tsx](../../apps/web/src/domains/materials/components/composition-editor/NativeCompositionPreview.tsx) |
| ERR-EDIT-04 | F | Narración no descargable, procesamiento de audio no consultable/encolable o audio procesado no aplicado. | [AudioProcessingControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/AudioProcessingControls.tsx) |
| ERR-EDIT-05 | V/F | Intervalo fuera de duración, corte/guardado sin confirmar o exportación de clip fallida/agotada. | [CompositionClipIntervalControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionClipIntervalControls.tsx) |
| ERR-EDIT-06 | F | Diagnóstico de render no actualizado o cancelación no confirmada. El estado puede seguir sin confirmar; no implica que el render se haya detenido. | [RenderDiagnosticsPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/RenderDiagnosticsPanel.tsx) |
| ERR-EDIT-07 | V/F | Validación o edición fallida de texto, fuentes tipográficas, movimiento o inspector. | [CompositionTextControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionTextControls.tsx), [CompositionMotionControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionMotionControls.tsx), [CompositionInspector.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionInspector.tsx) |
| ERR-EDIT-08 | F | Fallos en campos HTML, sesión editorial, historial/inspección/recuperación de snapshots y republicación histórica. Los archivos de cada control figuran en el índice técnico. | [CompositionHtmlEditableFields.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlEditableFields.tsx), [useCompositionHtmlEditorialSession.ts](../../apps/web/src/domains/materials/components/composition-editor/useCompositionHtmlEditorialSession.ts), [CompositionHtmlSnapshotRecoveryPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSnapshotRecoveryPanel.tsx) |
| ERR-EDIT-09 | F | Biblioteca multimedia o estudio de ensamblaje independiente con errores de carga/importación/edición. | [StandaloneMediaLibrary.tsx](../../apps/web/src/domains/production/standalone/StandaloneMediaLibrary.tsx), [StandaloneAssemblyStudio.tsx](../../apps/web/src/domains/production/standalone/StandaloneAssemblyStudio.tsx), [StandaloneAssemblyEditor.tsx](../../apps/web/src/domains/production/standalone/StandaloneAssemblyEditor.tsx) |

### Publicación

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-PUB-01 | F | Datos de producción no recuperados, mapeo no restablecido o borrador no guardado. | [PublicationClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/PublicationClientView.tsx) |
| ERR-PUB-02 | F | Publicación fallida o envío del taller a Academy sin confirmar. El flujo híbrido conserva el mensaje y, cuando existe, el identificador de solicitud. | [PublicationClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/PublicationClientView.tsx) |
| ERR-PUB-03 | V/F | Portada superior a 5 MB o carga de imagen fallida. | [CourseDataForm.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/components/CourseDataForm.tsx) |
| ERR-PUB-04 | F | Duración del video no obtenida o sincronización fallida; se pide verificar un video válido y público. | [VideoMappingList.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/components/VideoMappingList.tsx) |

### Administración e integraciones adicionales

| ID | Tipo | Condición o mensaje de referencia | Archivo |
| --- | --- | --- | --- |
| ERR-ADM-01 | F | Error al guardar un usuario. | [UsersTable.tsx](../../apps/web/src/app/admin/users/UsersTable.tsx) |
| ERR-ADM-02 | V/F | Perfil/contraseña no actualizados, contraseñas diferentes, imagen superior a 5 MB o carga de imagen fallida. | [ProfileForm.tsx](../../apps/web/src/app/admin/profile/ProfileForm.tsx) |
| ERR-ADM-03 | F | Fallo al desvincular Google Drive u OneDrive. | [ProfileForm.tsx](../../apps/web/src/app/admin/profile/ProfileForm.tsx) |
| ERR-ADM-04 | F | Identidad de ensamble no cargada u operación de integración fallida. | [AssemblyBrandingCard.tsx](../../apps/web/src/app/admin/integrations/AssemblyBrandingCard.tsx), [ProviderIntegrationCard.tsx](../../apps/web/src/app/admin/integrations/ProviderIntegrationCard.tsx), [IntegrationsClient.tsx](../../apps/web/src/app/admin/integrations/IntegrationsClient.tsx) |
| ERR-ADM-05 | F | Documentos de eliminación no consultables, eliminación sin confirmar u original no disponible para descargar. | [DeleteConfirmationModal.tsx](../../apps/web/src/app/admin/artifacts/components/DeleteConfirmationModal.tsx) |

## Índice técnico por archivo

92 entradas registradas durante la revisión. La tabla enlaza las fuentes actuales;
los nombres identifican el origen del estado o la operación, sin copiar respuestas
externas. Incluye superficies auxiliares y un adaptador de la implementación
local previa; no equivale a 92 errores distintos ni a una lista de incidentes.

| Archivo | Conexión |
| --- | --- |
| [app/admin/artifacts/components/DeleteConfirmationModal.tsx](../../apps/web/src/app/admin/artifacts/components/DeleteConfirmationModal.tsx) | error |
| [app/admin/artifacts/new/components/CloudStorageProviderSelector.tsx](../../apps/web/src/app/admin/artifacts/new/components/CloudStorageProviderSelector.tsx) | "Creación de cursos" |
| [app/admin/artifacts/new/components/ScormImportFlow.tsx](../../apps/web/src/app/admin/artifacts/new/components/ScormImportFlow.tsx) | "Importación SCORM"; error |
| [app/admin/artifacts/[id]/ArtifactBaseStage.tsx](../../apps/web/src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx) | useWorkflowErrors |
| [app/admin/artifacts/[id]/ArtifactClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/ArtifactClientView.tsx) | reviewError; baseEditError; reportWorkflowError |
| [app/admin/artifacts/[id]/publish/components/CourseDataForm.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/components/CourseDataForm.tsx) | "Publicación del curso" |
| [app/admin/artifacts/[id]/publish/components/VideoMappingList.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/components/VideoMappingList.tsx) | "Publicación del curso" |
| [app/admin/artifacts/[id]/publish/PublicationClientView.tsx](../../apps/web/src/app/admin/artifacts/[id]/publish/PublicationClientView.tsx) | "Publicación del curso"; publishFailure?.message |
| [app/admin/heygen/HeygenPlatformTools.tsx](../../apps/web/src/app/admin/heygen/HeygenPlatformTools.tsx) | "HeyGen · Avatares y voces" |
| [app/admin/heygen/HeygenStudioClient.tsx](../../apps/web/src/app/admin/heygen/HeygenStudioClient.tsx) | "HeyGen · Avatares y voces"; useWorkflowErrors; useWorkflowErrors; errorMessage |
| [app/admin/heygen/ScenePresetPanel.tsx](../../apps/web/src/app/admin/heygen/ScenePresetPanel.tsx) | "HeyGen · Avatares y voces" |
| [app/admin/integrations/AssemblyBrandingCard.tsx](../../apps/web/src/app/admin/integrations/AssemblyBrandingCard.tsx) | "Integraciones" |
| [app/admin/integrations/HeygenIntegrationCard.tsx](../../apps/web/src/app/admin/integrations/HeygenIntegrationCard.tsx) | "HeyGen · Avatares y voces" |
| [app/admin/integrations/IntegrationsClient.tsx](../../apps/web/src/app/admin/integrations/IntegrationsClient.tsx) | "Integraciones" |
| [app/admin/integrations/ProviderIntegrationCard.tsx](../../apps/web/src/app/admin/integrations/ProviderIntegrationCard.tsx) | "Integraciones" |
| [app/admin/library/components/SoundEffectLibraryPanel.tsx](../../apps/web/src/app/admin/library/components/SoundEffectLibraryPanel.tsx) | "Administración" |
| [app/admin/profile/ProfileForm.tsx](../../apps/web/src/app/admin/profile/ProfileForm.tsx) | "Administración" |
| [app/admin/slides/SofliaEngineSlidesGenerator.tsx](../../apps/web/src/app/admin/slides/SofliaEngineSlidesGenerator.tsx) | "Presentaciones" |
| [app/admin/slides/templates/SlideTemplateStudioClient.tsx](../../apps/web/src/app/admin/slides/templates/SlideTemplateStudioClient.tsx) | "Presentaciones" |
| [app/admin/users/UsersTable.tsx](../../apps/web/src/app/admin/users/UsersTable.tsx) | "Administración" |
| [domains/artifacts/components/ArtifactCreationForm.tsx](../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx) | "Creación de cursos" |
| [domains/course-delivery/components/AgendaEditor.tsx](../../apps/web/src/domains/course-delivery/components/AgendaEditor.tsx) | error |
| [domains/course-delivery/components/DeliveryContentEditor.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryContentEditor.tsx) | error |
| [domains/course-delivery/components/DeliveryRestorePanel.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryRestorePanel.tsx) | error |
| [domains/course-delivery/components/DeliverySessionBrolls.tsx](../../apps/web/src/domains/course-delivery/components/DeliverySessionBrolls.tsx) | error |
| [domains/course-delivery/components/DeliverySessionDeck.tsx](../../apps/web/src/domains/course-delivery/components/DeliverySessionDeck.tsx) | error |
| [domains/course-delivery/components/DeliveryStagePanel.tsx](../../apps/web/src/domains/course-delivery/components/DeliveryStagePanel.tsx) | snapshot?.run?.last_error; useWorkflowErrors; localError |
| [domains/course-delivery/components/HybridLessonAssignments.tsx](../../apps/web/src/domains/course-delivery/components/HybridLessonAssignments.tsx) | error?.message |
| [domains/course-delivery/hooks/useCourseDelivery.ts](../../apps/web/src/domains/course-delivery/hooks/useCourseDelivery.ts) | error |
| [domains/course-sources/CourseSourceBaseStart.tsx](../../apps/web/src/domains/course-sources/CourseSourceBaseStart.tsx) | error |
| [domains/course-sources/CourseSourceCuration.tsx](../../apps/web/src/domains/course-sources/CourseSourceCuration.tsx) | sourceErrorMessage; sourceErrorMessage |
| [domains/course-sources/CourseSourceDraft.tsx](../../apps/web/src/domains/course-sources/CourseSourceDraft.tsx) | error |
| [domains/course-sources/CourseSourceLegacyImport.tsx](../../apps/web/src/domains/course-sources/CourseSourceLegacyImport.tsx) | sourceErrorMessage; sourceErrorMessage; sourceErrorMessage |
| [domains/course-sources/CourseSourceLibrary.tsx](../../apps/web/src/domains/course-sources/CourseSourceLibrary.tsx) | useWorkflowErrors; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage |
| [domains/course-sources/CourseSourceReconciliation.tsx](../../apps/web/src/domains/course-sources/CourseSourceReconciliation.tsx) | sourceErrorMessage; sourceErrorMessage |
| [domains/course-sources/CourseSourceReviewPanel.tsx](../../apps/web/src/domains/course-sources/CourseSourceReviewPanel.tsx) | sourceErrorMessage; sourceErrorMessage; sourceErrorMessage; sourceErrorMessage |
| [domains/course-sources/CourseSourceSearchStatus.tsx](../../apps/web/src/domains/course-sources/CourseSourceSearchStatus.tsx) | error |
| [domains/course-sources/DocumentaryDraftEditor.tsx](../../apps/web/src/domains/course-sources/DocumentaryDraftEditor.tsx) | error |
| `domains/course-sources/source-error-notification.ts` (solo prototype/workflow-errors) | reportWorkflowError; adaptador del prototipo, no trasladado a esta rama |
| [domains/curation/components/CurationSettingsManager.tsx](../../apps/web/src/domains/curation/components/CurationSettingsManager.tsx) | "Curación de fuentes" |
| [domains/curation/components/SourcesCurationGenerationContainer.tsx](../../apps/web/src/domains/curation/components/SourcesCurationGenerationContainer.tsx) | "Curación de fuentes" |
| [domains/curation/hooks/useCuration.ts](../../apps/web/src/domains/curation/hooks/useCuration.ts) | "Curación de fuentes" |
| [domains/curation/hooks/useCurationControls.tsx](../../apps/web/src/domains/curation/hooks/useCurationControls.tsx) | "Curación de fuentes" |
| [domains/curation/hooks/useCurationValidation.ts](../../apps/web/src/domains/curation/hooks/useCurationValidation.ts) | "Curación de fuentes" |
| [domains/materials/components/composition-editor/AudioProcessingControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/AudioProcessingControls.tsx) | error |
| [domains/materials/components/composition-editor/CompositionClipIntervalControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionClipIntervalControls.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlChartField.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlChartField.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlEditableFields.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlEditableFields.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlHistoricalPublicationPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlHistoricalPublicationPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlInitialAnchorStep.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlInitialAnchorStep.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlLegacyInventoryPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlLegacyInventoryPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlReconstructionEditor.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlReconstructionEditor.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlSlotsField.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSlotsField.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlSnapshotHistoryPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSnapshotHistoryPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlSnapshotInspectionPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSnapshotInspectionPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlSnapshotRecoveryPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSnapshotRecoveryPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionHtmlSnapshotRepublicationReviewPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionHtmlSnapshotRepublicationReviewPanel.tsx) | error |
| [domains/materials/components/composition-editor/CompositionInspector.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionInspector.tsx) | validationError |
| [domains/materials/components/composition-editor/CompositionMotionControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionMotionControls.tsx) | validationError; validationError |
| [domains/materials/components/composition-editor/CompositionStudioLibrary.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionStudioLibrary.tsx) | soundEffectsError |
| [domains/materials/components/composition-editor/CompositionTextControls.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionTextControls.tsx) | fontError; error |
| [domains/materials/components/composition-editor/CompositionTimeline.tsx](../../apps/web/src/domains/materials/components/composition-editor/CompositionTimeline.tsx) | motionEditError |
| [domains/materials/components/composition-editor/NativeCompositionPreview.tsx](../../apps/web/src/domains/materials/components/composition-editor/NativeCompositionPreview.tsx) | "Editor de video"; error; playbackError; saveError; assemblyError |
| [domains/materials/components/composition-editor/RenderDiagnosticsPanel.tsx](../../apps/web/src/domains/materials/components/composition-editor/RenderDiagnosticsPanel.tsx) | connectionError; cancelError |
| [domains/materials/components/composition-editor/SceneVisualSelector.tsx](../../apps/web/src/domains/materials/components/composition-editor/SceneVisualSelector.tsx) | error |
| [domains/materials/components/composition-editor/useCompositionHtmlEditorialSession.ts](../../apps/web/src/domains/materials/components/composition-editor/useCompositionHtmlEditorialSession.ts) | error |
| [domains/materials/components/composition-editor/useCompositionReferenceGuides.ts](../../apps/web/src/domains/materials/components/composition-editor/useCompositionReferenceGuides.ts) | storageError |
| [domains/materials/components/HybridMaterialsQaPanel.tsx](../../apps/web/src/domains/materials/components/HybridMaterialsQaPanel.tsx) | error |
| [domains/materials/components/HybridMaterialsWorkspace.tsx](../../apps/web/src/domains/materials/components/HybridMaterialsWorkspace.tsx) | startError |
| [domains/materials/components/HyperframesCompositionPanel.tsx](../../apps/web/src/domains/materials/components/HyperframesCompositionPanel.tsx) | "Materiales y producción"; editorError |
| [domains/materials/components/MaterialDownloadsPanel.tsx](../../apps/web/src/domains/materials/components/MaterialDownloadsPanel.tsx) | error |
| [domains/materials/components/PostproductionAssemblyContainer.tsx](../../apps/web/src/domains/materials/components/PostproductionAssemblyContainer.tsx) | loadError |
| [domains/materials/components/ProductionStructuredAssetSections.tsx](../../apps/web/src/domains/materials/components/ProductionStructuredAssetSections.tsx) | "Materiales y producción" |
| [domains/materials/components/VideoDurationReviewPanel.tsx](../../apps/web/src/domains/materials/components/VideoDurationReviewPanel.tsx) | "Materiales y producción" |
| [domains/materials/components/VisualProductionContainer.tsx](../../apps/web/src/domains/materials/components/VisualProductionContainer.tsx) | "Materiales y producción" |
| [domains/materials/hooks/useMaterials.ts](../../apps/web/src/domains/materials/hooks/useMaterials.ts) | error; actionError |
| [domains/materials/hooks/useProductionAssetState.ts](../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) | "Materiales y producción"; urlError; voiceUploadError; sofliaSlidesGenerationError; heygenError |
| [domains/plan/components/InstructionalPlanGenerationContainer.tsx](../../apps/web/src/domains/plan/components/InstructionalPlanGenerationContainer.tsx) | "Plan instruccional"; requestError; readError |
| [domains/plan/hooks/useInstructionalPlanEditor.ts](../../apps/web/src/domains/plan/hooks/useInstructionalPlanEditor.ts) | "Plan instruccional" |
| [domains/production/automation/ProductionAutomationReviewPanel.tsx](../../apps/web/src/domains/production/automation/ProductionAutomationReviewPanel.tsx) | "Producción multimedia" |
| [domains/production/slides/components/slide-template-library.client.ts](../../apps/web/src/domains/production/slides/components/slide-template-library.client.ts) | error |
| [domains/production/slides/components/SlideIterationControl.tsx](../../apps/web/src/domains/production/slides/components/SlideIterationControl.tsx) | error |
| [domains/production/slides/import/components/ImportedTemplateBasePicker.tsx](../../apps/web/src/domains/production/slides/import/components/ImportedTemplateBasePicker.tsx) | error |
| [domains/production/slides/import/components/ImportedTemplateStudio.tsx](../../apps/web/src/domains/production/slides/import/components/ImportedTemplateStudio.tsx) | error |
| [domains/production/slides/import/components/ImportSlideTemplateDialog.tsx](../../apps/web/src/domains/production/slides/import/components/ImportSlideTemplateDialog.tsx) | error |
| [domains/production/standalone/StandaloneAssemblyEditor.tsx](../../apps/web/src/domains/production/standalone/StandaloneAssemblyEditor.tsx) | error |
| [domains/production/standalone/StandaloneAssemblyStudio.tsx](../../apps/web/src/domains/production/standalone/StandaloneAssemblyStudio.tsx) | error |
| [domains/production/standalone/StandaloneMediaLibrary.tsx](../../apps/web/src/domains/production/standalone/StandaloneMediaLibrary.tsx) | useWorkflowErrors |
| [domains/syllabus/components/SyllabusDocumentUploader.tsx](../../apps/web/src/domains/syllabus/components/SyllabusDocumentUploader.tsx) | error |
| [domains/syllabus/components/SyllabusGenerationContainer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusGenerationContainer.tsx) | error; reviewError; promptError |
| [domains/syllabus/components/SyllabusViewer.tsx](../../apps/web/src/domains/syllabus/components/SyllabusViewer.tsx) | saveError |
| [domains/syllabus/import/use-syllabus-import.ts](../../apps/web/src/domains/syllabus/import/use-syllabus-import.ts) | error |

## Límites

Entrega 0 conserva la presentación de Sonner; no incorpora el panel persistente
del prototipo. El contrato y la futura migración de superficies se definen en el
[plan ajustado](../../openspec/changes/visible-workflow-errors/implementation-plan.md).
No se interceptan respuestas HTTP indiscriminadamente ni se afirma haber
reproducido errores pagados o incidentes de producción. Los checks editoriales no
se convierten automáticamente en errores globales.

## Cómo mantener y utilizar este inventario

1. Buscar por flujo, nombre de archivo, mensaje, código existente o identificador
   documental `ERR-*`. Abrir el archivo enlazado para confirmar el contexto actual.
2. Al añadir un caso, conservar los IDs existentes e indicar condición, tipo,
   mensaje de referencia y archivo. No convertir mensajes variables de una API
   en afirmaciones de errores observados en producción.
3. Si se reproduce un incidente, registrarlo por separado con pasos, esperado,
   observado, entorno y evidencia saneada. Un ID de este documento ayuda a
   relacionarlo, pero no sustituye esa evidencia.
4. No incluir credenciales, URLs firmadas, trazas con datos sensibles ni contenido
   privado del curso en los ejemplos o capturas.
5. Si un archivo se mueve o cambia la operación, actualizar tanto su caso como el
   índice técnico. Mantener este documento como catálogo, sin duplicar la lista
   completa en la guía de arquitectura.
6. Validar enlaces con `npm run docs:check`. Esta comprobación no certifica la
   semántica del mensaje ni que el error pueda reproducirse en un proveedor real.
