# Fuentes documentales propias — biblioteca, revisión y generación

Estado: fases 1–4 implementadas localmente; migraciones no aplicadas remotamente y despliegue no realizado. La biblioteca está en preparación de borrador, Base, Temario y Fuentes. El pipeline documental usa snapshots y recibos de respaldo; conserva consumidores históricos para cursos anteriores. F5/F6 mantienen validación ampliada y aceptación desplegada pendientes.

## Política y consumo automático del conjunto completo

La comprobación de respaldo de Materiales registra fallos por componente, snapshot y lección. La interfaz distingue citas rechazadas, conflicto de vigencia, límites de tamaño e indisponibilidad técnica mediante códigos seguros. El servicio registra por separado fallos del proveedor de revisión (timeout, acceso, cuota o contrato de respuesta), sin prompts, citas ni respuestas privadas. Un fallo técnico no demuestra que falten fuentes. Los errores históricos que se guardaron como mensaje genérico requieren un nuevo intento para obtener estas categorías; no se omite la comprobación para guardar contenido.

Los rechazos del auditor conservan el mismo código en ambos flujos y en el resumen de ejecución: `UNSUPPORTED_OUTPUT`, `SOURCE_NOT_IN_CONTEXT`, `QUOTE_NOT_IN_SOURCE` o `CLAIM_NOT_IN_OUTPUT`. No se agrupan como `GROUNDING_REJECTED` o `GROUNDING_FAILED`. El evento `fuentes.respaldo/revision_contenido_rechazada` identifica snapshot, modelo, etapa y cantidad de fuentes, sin copiar citas ni explicaciones libres del auditor. En Academy, `materiales.respaldo/componente_rechazado` añade la lección y el tipo de componente. Para una prueba local después de actualizar el worker, reiniciar el servidor de Architect y ejecutar solo el componente pendiente; recargar la página no sustituye reiniciar los módulos del worker que ya estaban cargados.

Decisión del usuario del 2026-11-20: Materiales utiliza todas las fuentes web
investigadas y validadas de cada lección, junto con los documentos READY permitidos
por la política. No se exige elegir o verificar manualmente una fuente por objetivo.
La presencia de fuentes no acredita por sí sola suficiencia semántica: cada salida
sigue pasando la validación de respaldo, citas y vigencia antes de guardarse.

La biblioteca está disponible en Base, Temario y Fuentes. DOCUMENTS_ONLY excluye
web; DOCUMENTS_AND_WEB permite completar la investigación en curación. Base,
Temario y Plan documentales mantienen su contexto sin investigación web implícita.
WEB_ONLY y cursos sin configuración documental conservan sus contratos de
persistencia y consumo histórico. La búsqueda web usa el mismo motor que
DOCUMENTS_AND_WEB: una lección por solicitud, contexto del curso y objetivo/temas,
reintentos acotados, respaldo, deduplicación de URLs y guardado de cada fuente
válida antes de contarla. El mínimo sigue calculándose desde el plan: dos fuentes
como base y una por cada tres minutos objetivo de video, hasta diez; siete minutos
requieren tres fuentes. El tamaño de lote no determina esa cuota.

La ejecución conserva hasta seis rondas y se detiene tras dos sin avance o al
agotar el presupuesto de diez minutos. Solo busca faltantes y mantiene las fuentes
confirmadas. Los contadores distinguen búsquedas, rechazos, destinos duplicados y
errores técnicos sin registrar respuestas privadas. Cada política conserva sus
guardas de revisión, currículo y aprobación; el modo mixto comprueba además que
la evidencia web sea utilizable para Materiales. DOCUMENTS_ONLY no navega.

La pantalla de Fuentes muestra inventario por lección, conteos, progreso, errores y
un botón para continuar con todo el conjunto. No muestra selectores obligatorios
por objetivo. El inventario se actualiza cuando la búsqueda recibe resultados.

GET /api/artifacts/:artifactId/sources/review conserva política, revisión, hash
curricular y evidencia vigente. ?policyOnly=1 permite configurar la política sin
cargar toda la revisión. POST admite use-all con expectedRevision y curriculumHash:
el servidor autoriza curso/organización, verifica plan y disponibilidad, y habilita
Materiales sin insertar una aprobación humana de asociaciones. policy conserva la
elección explícita. propose/save/approve siguen disponibles para compatibilidad
histórica; no son requisitos de la ruta normal ni fuente de verdad de los nuevos
snapshots. No se aceptan actor, organización, roles o IDs elegidos en use-all.

materialSourceSetAvailability comprueba plan vigente y fuentes con contenido. Sin
documentos exige el mínimo web del plan por lección; un manual puede aportar el
contexto de varias lecciones sin exigir documentos artificialmente distintos.
La investigación mixta completa el presupuesto web de cada lección reutilizando
URLs válidas existentes; su conclusión ya no depende de asociaciones humanas.

La migración 20261120010000_all_validated_material_sources.sql añade selection_mode
y lesson_scope a snapshots y conserva MANUAL para los registros históricos.
snapshot_all_course_source_materials construye en PostgreSQL el conjunto completo
ALL_VALIDATED y su manifest, sin recibir IDs elegidos por el cliente. Incluye
documentos READY y URLs apta=true con status=valid y contenido extraído no vacío,
solo de la lección/ámbito solicitado y con referencia HTTPS pública sin firma.
Título y URL solos no reemplazan contenido. Recibos de varias lecciones quedan
vinculados al ámbito; no pueden reutilizarse para otra lección.

Los límites se mantienen: hasta 1000 fuentes por snapshot y 300000 unidades de
contexto en Materiales; exceso produce error sin selección o truncamiento ocultos.
Cambios de política/revisión, identidad curricular o conjunto válido invalidan el
snapshot. Añadir una fuente válida también invalida el conjunto anterior aunque
una inserción histórica no haya cambiado la revisión. Las referencias y extractos
web permanecen congelados; se validan citas literales antes de aceptar resultados.
El contexto de preparación para Hub usa IDs, localizadores y huellas; el worker
obtiene el texto completo desde su snapshot, evitando multiplicar texto en el
inventario por cada lección. La proyección de preparación tiene un límite de 10000
referencias para evitar respuestas descontroladas.

Activación: aplicar primero esa migración en la instancia de Architect y después
el código coordinado con sus workers. No se aplicó SQL remoto ni se desplegó en esta
entrega. Si falta la RPC nueva, el servidor informa la migración necesaria y no
recurre al conjunto manual ni al flujo web como sustituto. Reejecutar la migración
es seguro. Para volver a la aplicación anterior, conservar las columnas/funciones
aditivas y los snapshots; sus RPC manuales permanecen disponibles. No borrar
historial ni reinterpretar ALL_VALIDATED como revisión humana; preferir corrección
hacia adelante si ya existen materiales nuevos. Operación y evidencia en
[consumo automático](../../openspec/changes/course-owned-document-sources/all-validated-sources.md).

## Inicio de Base y recuperación de extracción

«Guardar borrador» está visible en el formulario y abre la ficha. En creación y en el editor documental se solicita confirmación al recargar, cerrar, usar enlaces de la barra lateral o cambiar de etapa con cambios pendientes. El navegador controla el aviso nativo y puede omitirlo sin interacción previa o al cerrar una aplicación móvil. El historial interno (Atrás y Adelante) y otras navegaciones programáticas no se interceptan. La protección no guarda automáticamente ni conserva datos del curso en el almacenamiento del navegador. En «Borrador del curso» edita el título, el propósito, el público y los resultados. Pulsa «Guardar cambios sin IA» antes de recargar. Para generar Base, guarda la política y comprueba al menos un archivo con «Texto disponible». La acción autoriza la organización y reserva la ejecución sobre el mismo artefacto. Una solicitud concurrente no genera otro curso ni reserva un segundo job. Puedes retomar el borrador desde su detalle y reintentar un fallo de Base con el propósito guardado.

El detalle del curso consulta la ejecución de Base mientras el artefacto está en generación. El worker publica en `generation_metadata.base_progress` la lectura de fuentes, la redacción y la verificación, junto con el contador de lotes confirmados cuando existe. La RPC de escritura exige la organización y ejecución vigentes. La pantalla se actualiza sin recargar y distingue una consulta fallida de una ejecución detenida. Si se detiene con lotes guardados, reintentar con el mismo propósito, revisión y modelo conserva los confirmados.

La migración `20261114010000_documentary_base_continuation.sql` habilita la
continuación del borrador documental. La reserva guarda el próximo trabajo
junto con `GENERATING`. Un lease de invocación evita consumidores duplicados
y el worker despacha los pendientes al cederlo. La lectura del navegador no
vence estas ejecuciones. Los logs de salida inválida conservan curso,
ejecución de lotes, ruta y motivo seguro, sin citas ni texto del modelo.

Aplicar la migración antes de desplegar la aplicación y las funciones.
Configurar `DOCUMENTARY_BASE_QUEUE_SCOPE` con un valor estable y diferente
para cada ambiente si deben recuperarse ejecuciones entre despliegues. El
valor por defecto aísla por origen del despliegue. El reconciliador programado
se ejecuta en despliegues publicados. Para un despliegue de rama, el operador
debe configurar un disparador periódico externo que envíe un nuevo envelope
firmado con `operation: "reconcile-documentary-base"` a
`documentary-base-reconcile-background` de ese ambiente. El destino de
los workers siempre se resuelve desde el despliegue que ejecuta el despacho.
La recuperación de una invocación interrumpida espera el vencimiento del
lease. Ante una reversión, detener los despachos nuevos y drenar las
ejecuciones activas antes de reinstalar el worker anterior.

La migración `20261107010000_course_source_extraction_diagnostics.sql` sigue a F4. Conserva el lease y distingue fallos de lectura, formato, cantidad de texto y persistencia. Los fallos históricos genéricos con tres intentos tienen una recuperación adicional. Los fragmentos conservan los límites de caracteres Unicode completos y sus posiciones UTF-16. La invalidación puede marcar una solicitud de publicación anterior como desactualizada sin permitir cambios de estado ni envíos obsoletos. Aplica la migración antes de desplegar aplicación y workers de esta corrección.

La biblioteca conserva un original por archivo y divide internamente el texto en tramos. La migración `20261110030000_split_long_course_sources.sql` fija un presupuesto de 1,200,000 unidades UTF-16 de texto activo por curso. Un solo original puede ocupar todo el presupuesto. La publicación verifica completitud y capacidad en una transacción y conserva el límite usado en el último intento para recuperar versiones agotadas por un tope inferior. Base recorre los fragmentos por lotes recuperables dentro de su presupuesto y verifica citas literales. Reintentar con el mismo propósito, modelo y revisión conserva el avance. Temario usa las citas verificadas de la lectura completa de Base cuando el conjunto supera su contexto directo ([Temario con fuentes largas](../../openspec/changes/syllabus-long-documentary-sources/design.md)). Plan sigue sujeto a su contexto directo. [Contrato, activación y piloto](../../openspec/changes/course-owned-document-sources/long-source-plan.md).

La migración `20261110040000_align_base_source_snapshot_budget.sql` permite que el snapshot de Base valide hasta 1,200,000 unidades UTF-16 antes de preparar los lotes. El presupuesto por llamada se aplica durante la generación. Tras aplicar la migración, un intento rechazado por el límite anterior puede reintentarse en el mismo borrador con los documentos ya procesados.

## F4: generación con fuentes y comprobación de respaldo

Migración aditiva `20261106040000_course_source_generation.sql`; servicios `course-source-generation.ts` y `course-source-generation.service.ts`. Base, Temario local/background/importado y Plan reciben el texto íntegro de todos los fragmentos READY dentro del presupuesto. No requieren aprobación curricular antes de que exista el plan. En ambos modos documentales se omite la investigación web de esas etapas: las búsquedas del modo mixto se realizan exclusivamente en curación para vacíos revisables. Los prompts configurados y feedback no conceden herramientas.

Materiales obtiene el conjunto ALL_VALIDATED de la lección o ámbito desde PostgreSQL, incluidas variantes -Gn. Conserva texto, localizadores y citas; los recibos controlan la vigencia antes de guardar y consumir resultados.

| Consumidor | Integración |
| --- | --- |
| Base | `generate-artifact-background.ts`: snapshot previo, omisión de research y recibo del resultado. |
| Temario | `api/syllabus`, `syllabus-generation-background` y `syllabus-import.service`: mismo resolver; fidelidad de importación existente conservada. |
| Plan | `instructional-plan-background`: contexto protegido tras prompt/feedback y comprobación entre módulos. |
| Materiales/videos | `materials-generation-runtime`, `materials-model-client`: selección por lección, vigencia por llamada, recibo por componente y pendientes recuperables. |
| Sesiones | `delivery-generation` y `commit_course_source_delivery_unit`: recibos de cada unidad; ediciones manuales quedan revisables hasta recuperar respaldo. |
| QA | `current_course_source_component_ids` y contexto de validación: los IDs de fuentes por sí solos no aprueban componentes obsoletos. |
| Producción | Idempotencia diferenciada por revisión; guardas de `production_jobs`, `production_assets` y `production_complete`. |
| Publicación | Guardas SQL, comprobación antes de encolar y antes de enviar el outbox; revisión/token del paquete y rechazo de referencias privadas. |

Presupuestos: 120.000 caracteres de evidencia en estructura y 60.000 por lección/sesión; máximo 1.000 fragmentos. La salida sometida a comprobación admite 180.000 caracteres. El exceso es un error explícito: retirar fuentes sin uso, reducir alcance o dividir el curso; no se recortan fragmentos. Excepción de Temario: si el conjunto supera 120.000 unidades, el contexto son las citas literales de la lectura completa de Base de la revisión vigente, revalidadas antes del snapshot; sin esa lectura, el POST responde 409 antes de reservar la iteración. La migración `20261228130000_syllabus_documentary_evidence.sql` añade la RPC de evidencia y registra el manifiesto completo de SYLLABUS. La revisión de respaldo tiene hasta 120 segundos, comparte el tiempo restante de Materiales y respeta modelos alternativos configurados ante errores técnicos. Una decisión semántica desfavorable bloquea el resultado, sin buscar otro juez que lo apruebe.

### Recuperación de Base documental

Ante un error de citas, incluida la ausencia de citas (MISSING_CITATIONS), Base, Temario, Plan y Materiales permiten una segunda revisión de la misma salida. Si falta respaldo (UNSUPPORTED_OUTPUT), Base admite una sola reescritura y exige una nueva revisión. Cada llamada requiere al menos un segundo de plazo restante. La ficha muestra el motivo conocido y recomienda reintentar sin cambiar las fuentes cuando el problema es de citas.

Tras un fallo sin Base revisable ni recibo, el borrador documental sigue en ESCALATED. Guardar y reintentar requieren la revisión vigente. Mantener título, propósito y fuentes permite reutilizar lotes compatibles. La plantilla de Base recibe {{targetAudience}} y {{expectedResults}}. Si falta alguna variable, se agrega su valor al final de la plantilla cuando esté disponible.

### Snapshots, citas y concurrencia

`course_source_snapshots` conserva política, revisión, identidad de ejecución, versión real de temario, fingerprint y manifiesto. Los documentos se fijan por FK a fragmentos inmutables en `course_source_snapshot_items`; no se duplica su texto. La evidencia web guarda el extracto exacto en el manifiesto para reproducirlo tras cambios de URL. No se incluyen rutas Storage ni URLs firmadas. La clave de ejecución deriva del run/iteración/lección o unidad de sesión; repetirla recupera el mismo snapshot o rechaza entradas distintas.

Las primeras etapas exigen la misma política, selección READY y entradas previas. Una nueva asociación curricular no obliga a regenerar indefinidamente Base/Temario/Plan si sus fuentes y entradas siguen iguales: su vigencia se reconcilia al aprobar. Materiales exige además revisión y aprobación actuales, incluyendo Base, módulos, versión de temario, plan y currículo de sesiones. Los materiales y renders no participan en el hash curricular para evitar invalidarse a sí mismos.

Los inputs ya cargados por cada consumidor se cotejan con el currículo vigente antes de fijar el snapshot; un contador nuevo no legitima inputs anteriores. Producción y publicación rechazan dependencias estructurales sucias o sin recibo vigente. La aprobación de curación documental conserva `syllabus_content_version` para mantener los controles existentes de temario importado en Materiales.

Una llamada de comprobación sin herramientas examina el respaldo completo de cada salida. El servidor valida UUIDs permitidos, citas literales de las evidencias y afirmaciones presentes en la salida; PostgreSQL repite esas comprobaciones literales y registra `course_source_generation_receipts` con hash del JSON exacto. Guardas de persistencia rechazan otro contenido, lección o snapshot vencido. Los recibos quedan en `source_evidence_id` para estructura y en `assets.course_source_evidence_id` para componentes; sesiones usan `course_source_delivery_receipts`. Los fallos de un componente no eliminan los demás componentes respaldados.

Ante un rechazo del verificador de Base, el reporte del artefacto registra
`validation_report.diagnostics.stage = "verification"` y un código seguro en
`groundingReason`. `UNSUPPORTED_OUTPUT` indica un dictamen de respaldo desfavorable,
`SOURCE_NOT_IN_CONTEXT` un fragmento ajeno al contexto, `QUOTE_NOT_IN_SOURCE` una
cita que no coincide con su fragmento y `CLAIM_NOT_IN_OUTPUT` una afirmación que
no coincide con el contenido generado. Se conserva el primer motivo según el
orden de validación y se excluyen las citas, la explicación del auditor y el
texto privado del reporte de fallo. La etapa `persistence` se usa al guardar
la Base ya verificada.

Esta comprobación semántica usa IA y **no es una prueba matemática de fidelidad**. Continúan siendo necesarias revisión humana, controles pedagógicos y aceptación con proveedores reales. La auditoría almacena citas privadas con acceso de backend; no se exportan esas tablas como materiales públicos. Los logs nuevos conservan IDs/estado/costos, no prompts ni texto documental. No se garantiza ejecución exactamente una vez frente a todos los fallos externos: se conservan los controles de run, iteración, versión y aceptación incierta del pipeline.

La edición directa de contenido no hereda recibos anteriores. Para cambios documentales se utiliza Regenerar con retroalimentación y su comprobación de respaldo. Guardar Base no inicia una llamada pagada oculta: devuelve esa instrucción explícita. La edición histórica sigue disponible con autorización por recurso, campos permitidos y organización validada en servidor.

### Fuentes históricas y operación

`GET /api/artifacts/:artifactId/sources/legacy` lista hasta 50 fuentes por origen. `POST` recibe exclusivamente `kind` (`SYLLABUS_DOCUMENT` o `CURATION_PDF`), `sourceId` e `idempotencyKey`; usa identidad y curso autorizados en servidor. La copia pasa por reserva, cuotas, checksum y confirmación de biblioteca. Debe procesarse y asociarse antes de generar. No cambia ni borra la fuente histórica.

El temario histórico conserva texto, pero no un original binario: la importación crea un TXT derivado y lo anuncia expresamente. Un PDF de curación solo se lee desde `curation-sources`, en el namespace del curso y organización autorizados; un original ausente, alterado o mayor al límite nuevo de 15 MB exige volver a cargar/dividir. `course_source_legacy_imports` conserva origen, hash y disponibilidad del original, sin autoridad aportada por el payload.

Despliegue pendiente: aplicar F1–F4 en orden y desplegar aplicación/jobs coordinadamente antes del piloto. El fingerprint F4 incorpora Base y versión de temario: aprobaciones documentales anteriores requieren revisión, no backfill de suficiencia. Ante una reversión, bloquear nuevas generaciones documentales con guardas temporales y conservar snapshots/recibos; no borrar tablas históricas ni regresar silenciosamente al motor web. La aplicación remota y el plan operativo completo pertenecen a F6. Evidencia y revisión propia: [cierre F4](../../openspec/changes/course-owned-document-sources/reports/phase-4.md).

Verificación y cierre: [fase 3](../../openspec/changes/course-owned-document-sources/reports/phase-3.md). QA visual reproducible: `npm run qa:course-source-policy` con componentes/CSS reales y API sintética local; no acredita el piloto de producción.

Actualización F2: `POST /api/artifacts/:artifactId/sources/documents/:documentId` solicita extracción firmada; `GET` devuelve fragmentos autorizados y `?download=1` una descarga privada de 60 segundos. `POST ?action=retire` retira lógicamente sin borrar original. Migración `20261106010000_course_source_extraction.sql`: lease de diez minutos, tres intentos máximos, persistencia atómica y recuperación explícita. Parser con límite 40,000 caracteres, fragmentos con posiciones en texto normalizado. `READY` acredita extracción, no cobertura curricular. La migración aditiva `20261106020000_course_source_lifecycle.sql` completa sustitución e inspección/purga separada; ver [cierre F2](../../openspec/changes/course-owned-document-sources/reports/phase-2-close.md). Las secciones siguientes conservan el contrato base F1; las ampliaciones F2 sustituyen sus límites temporales de disponibilidad.

## Sustitución e historial

`POST /sources/uploads` admite `supersedesId` opcional. La RPC v2 autoriza el mismo curso/organización, requiere un predecesor READY y crea un ID/objeto nuevo con FK compuesta. Una sola sustitución no retirada puede apuntar a cada versión; la clave idempotente incluye el vínculo y no admite cambiarlo. Se aplican las mismas cuotas acumuladas y límites F1. Se rechazan archivos idénticos ya registrados con 409: reutilizar el original, sin duplicarlo.

El predecesor sigue READY durante carga, extracción fallida o interrupción del sucesor. Cuando este completa READY, un trigger retira el anterior en la misma transacción; si el anterior dejó de estar disponible, se revierte la finalización. Se conservan original, fragmentos, fechas y vínculo; no hay UPDATE de identidad ni borrado de versiones históricas. La biblioteca muestra todas las versiones y permite descarga autorizada del anterior. Una sustitución fallida puede recuperarse hasta el límite de intentos o retirarse antes de preparar otra.

La transferencia muestra progreso por bytes y permite cancelar XHR; la reserva queda para reintento/conciliación y la extracción en curso se cancela lógicamente mediante retirada. El reintento en la misma sesión conserva la clave por hash y predecesor. No confundir porcentaje de transferencia con avance del parser.

## Conciliación, retención y purga autorizada

`POST /api/artifacts/:artifactId/sources/reconciliation` exige JSON, mismo origen y rol revisor (ADMIN/SUPERADMIN/ARQUITECTO) con acceso al curso. Cuerpos estrictos:

- `{ "action": "inspect" }`: inspecciona hasta 50 reservas RESERVED vencidas hace más de 24 horas. Solo un 404 explícito de Storage significa MISSING; otros fallos son UNKNOWN. Guarda actor/fecha y versión observada sin exponer rutas o capacidades de descarga. No borra objetos.
- `{ "action": "purge", "documentId": "<UUID>", "confirmDocumentId": "<mismo UUID>" }`: operación irreversible separada; UI pide escribir el ID exacto. Revalida organización, estado RESERVED y al menos siete días desde vencimiento, conciliación conocida, referencias y versión del objeto. UNKNOWN, referencias o cambio de versión bloquean. Solo borra la ruta persistida en el bucket privado; después comprueba ausencia explícita y conserva registro/actor de autorización. Resultado incierto devuelve error y requiere consulta, nunca acredita éxito por timeout.

La conciliación conserva documentos UPLOADED/READY/RETIRED y sus fragmentos. El historial y las reservas conciliadas siguen contando en cuotas. Una carga huérfana fuera de una reserva conocida requiere investigación administrativa.

No se ejecutó purga de datos reales al desarrollar esta funcionalidad. En despliegue, el operador debe usar primero inspección, revisar el ID/curso/retención y autorizar cada purga desde el control separado. Mantener el historial de conciliación durante la vida del curso; las fuentes consumidas no tienen borrado automático.

La eliminación del artefacto requiere dos confirmaciones. La segunda presenta
documentos, descargas y reservas antes de confirmar. La transacción elimina el
curso y sus registros documentales, conserva la clave de creación para rechazar
reintentos y agenda la limpieza de originales en Storage. Un manifiesto que
cambia exige revisar la lista nuevamente. Una dependencia protegida revierte
la eliminación. Véase el [contrato de eliminación](../../openspec/changes/fix-artifact-deletion/design.md).

## Responsabilidades

`apps/web/src/domains/course-sources` separa schemas, reglas de recepción, repositorio, Storage, autorización y adaptación HTTP. Las rutas de recepción no disparan generación; la ruta de procesamiento solicita el job firmado de extracción, sin proveedores IA.

La biblioteca es independiente de `syllabus_source_documents` y del flag `PROVIDED_SYLLABUS_ENABLED`. El cargador histórico de Temario y la acción PDF de curación conservan su contrato. El creador histórico `generateArtifactAction` sigue iniciando IA; no debe utilizarse para crear un borrador documental. Base usa una reserva independiente sobre el mismo ID.

## API implementada

Todos los endpoints usan Auth Bridge y organización activa del servidor; aceptan ADMIN, SUPERADMIN, ARQUITECTO o CONSTRUCTOR vigentes. El acceso al curso usa el contrato actual por organización, no una nueva regla de propiedad exclusiva del creador. La firma y confirmación de una reserva sí pertenecen al actor que la creó. Los cuerpos son estrictos y no aceptan identidad, organización, rutas Storage ni estado elegidos por el cliente.

| Método/ruta | Entrada | Resultado |
|---|---|---|
| `POST /api/artifacts/drafts` | `idempotencyKey` UUID, `title` de 1..300 caracteres, `deliveryConfig` y `fields` opcionales | Devuelve `artifactId` en DRAFT. Reintentar con la misma clave y los mismos datos si falla la inicialización. |
| `PATCH /api/artifacts/:artifactId/draft` | Título, `fields` y `revision` UUID o null para el primer guardado histórico | Nueva revisión o 409 si cambió el borrador. Ambas rutas admiten hasta 64 KiB. |
| `GET /api/artifacts/:artifactId/sources` | `offset` (0..100000), `limit` (1..50; predeterminado 20) | Documentos paginados, `nextOffset`; sin texto, hashes, actores ni rutas privadas. |
| `POST /api/artifacts/:artifactId/sources/uploads` | `idempotencyKey` UUID, `filename`, `mimeType`, `sizeBytes`, `sha256` hexadecimal minúsculo | Documento y capacidad de upload privada, o `upload: null` si ya fue confirmado. |
| `POST /api/artifacts/:artifactId/sources/uploads/confirm` | `documentId` UUID | Documento recibido con estado `UPLOADED`. |

Máximo JSON: 4096 bytes. Las mutaciones requieren `Content-Type: application/json` y rechazan origen cruzado si `Origin` o `Sec-Fetch-Site` lo indican; no añaden CORS permisivo. Respuestas usan el envelope existente con `requestId`, `correlationId`, `success`, y `Cache-Control: private, no-store`. Códigos: 400 contrato, 401 sesión/tenant ausente, 403 rol/actor/origen, 404 recurso no autorizado, 409 reserva/conflicto, 413 tamaño, 415 contenido incompatible, 429 cuota y 503 dependencia. La indisponibilidad de autoridad conserva el mapper común 503 y nunca habilita acceso alternativo.

## Protocolo de carga

1. Crear borrador o usar un curso autorizado. Repetir clave y título devuelve el mismo ID; cambiar el título con la misma clave produce conflicto.
2. Calcular SHA-256 local de los bytes y reservar carga. Solo PDF, DOCX, PPTX y TXT con extensión/MIME coincidentes; nombre sin controles ni separadores de ruta.
3. El servidor genera documento y ruta inmutable `organizations/<org>/courses/<curso>/<documento>`. Firma sin sobrescritura en `course-source-originals`; no guardar esa capacidad en logs o documentos públicos. La capacidad usa la vigencia del SDK Storage (dos horas); la reserva en DB vence dos horas después de crearse y nunca se renueva por reintento.
4. El cliente sube con el mecanismo firmado de Storage y tipo declarado. La URL no demuestra recepción ni aptitud curricular.
5. Confirmar: servidor consulta metadata, comprueba tamaño antes de descargar, verifica bytes reales, hash e inspección inicial de formato. Office limita entradas antes de materializar el directorio; TXT exige UTF-8 y ausencia de NUL. PDF comprueba cabecera. No se descomprime contenido Office ni se extrae texto aquí.
6. La RPC bloquea la fila y confirma `UPLOADED` una sola vez. Confirmaciones repetidas devuelven su estado sin descargar de nuevo. Timeout o error de DB requieren consultar listado/volver a confirmar la misma reserva; no borrar originales como compensación.

`UPLOADED` solo acredita recepción verificada. PDF con cabecera puede seguir siendo corrupto o escaneado; Office puede tener XML inválido. F2 expone extracción con lectura Office acotada, diagnóstico y estado `READY`; F3 aporta evaluación curricular y F4 consume sus revisiones.

## Persistencia y seguridad

Migración: `supabase/migrations/20261105010000_course_owned_document_sources.sql`.

- `course_source_settings`: política opcional y revisión; `null` significa elección pendiente. No se habilita ninguna política por defecto ni se conecta aún al generador.
- `course_source_drafts`: idempotencia por organización/actor/clave y vínculo al borrador.
- `course_source_documents`: intención de carga, bytes/hash, referencia privada, estado e identidad inmutables. Reemplazo futuro crea otro ID; no sobrescribe el original.
- `course_source_fragments`: texto y localizador; no se escribe desde las rutas F1.
- `course_source_assignments`: asociaciones versionadas con lecciones y revisión; no hay endpoint F1 para aprobarlas.
- `course_source_snapshots` y `course_source_snapshot_items`: contrato inmutable de evidencia por ejecución/etapa; las FK compuestas impiden vincular fragmentos de otro curso. No crean integraciones con jobs por existir las tablas.

`curation_rows` conserva resultados e IDs históricos. Los nuevos materiales consumen todos los fragmentos documentales y fuentes web válidas de su ámbito desde el snapshot; las asociaciones manuales previas se conservan para sus snapshots históricos.

RLS activa, sin grants ni políticas permisivas de tablas nuevas para `anon`/`authenticated`. RPC `SECURITY INVOKER` con `search_path` vacío, ejecutables solo por service-role. API autoriza antes de construir el repositorio. El backend tiene SELECT/INSERT; UPDATE únicamente sobre documentos para confirmar y avanzar estado; no DELETE. Snapshots/fragmentos no tienen UPDATE. El trigger de documentos protege identidad, bytes, hash y localizador ante cambios accidentales desde backend.

Storage: bucket privado con formatos y 15 MB máximos; política restrictiva impide SELECT/INSERT/UPDATE/DELETE directos del nuevo bucket para roles de navegador, incluso frente a políticas permisivas previas. No se amplía la lista de buckets de la ruta genérica de firma.

## Cuotas iniciales y concurrencia

| Límite | Valor |
|---|---|
| Archivo | 15 MB |
| Curso | 50 reservas/documentos, 200 MB |
| Organización | 500 reservas/documentos, 2 GB |
| Borradores documentales | 50 por actor/organización en 24 horas |
| Directorio Office | 2000 entradas; ZIP64 y volúmenes múltiples rechazados |

La reserva serializa por organización mediante bloqueo transaccional corto, comprueba cuotas e inserta en una transacción. Reservas vencidas y fuentes retiradas continúan contando incluso tras purgar su objeto: se preservan sus registros y no se anuncia liberación de presupuesto. Un hash repetido en un curso produce conflicto y debe reutilizarse el documento existente; no revela duplicados de otra organización. Las cuotas SQL y constantes de aplicación deben cambiar conjuntamente y validarse mediante pruebas.

## Puesta en servicio y reversión

Antes de ejecutar SQL remoto autorizado: comprobar versión de migraciones, backup, enum `artifact_state` con `DRAFT`, tablas `profiles`/`artifacts`, grants service-role e historial de políticas Storage. Ensayar con el rol real de backend, sin superusuario. Aplicar el archivo entero; incluye transacción y no utiliza `IF NOT EXISTS` para ocultar aplicación parcial.

Postflight: tablas nuevas con RLS; RPC sin EXECUTE para navegador; bucket privado/límite/MIME; política restrictiva activa; originales inaccesibles por acceso directo; rutas y configuración de aplicación coordinadas. Las pruebas PGlite usan un Storage SQL mínimo y no acreditan el servicio Storage ni Auth Bridge desplegados.

La reversión operativa conserva datos y bloquea nuevas llamadas a estas rutas en el despliegue. No borrar tablas ni volver públicos los originales. Las fases futuras añadirán habilitación por organización antes del piloto de generación; no activar el nuevo flujo desde UI hasta integrar sus guardas.

## Verificación

- `npm run test:course-sources`: contratos/servicios/HTTP y migración real en PGlite aislado, sin configuración remota. Requiere runtime temporal PGlite: por defecto `apps/web/.tmp/syllabus-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js`; override `COURSE_SOURCES_PGLITE_PATH`. No es dependencia de producción.
- Preparación del runtime si falta: `npm install --prefix apps/web/.tmp/syllabus-sql-runtime --no-save --package-lock=false --ignore-scripts @electric-sql/pglite@0.5.8`. No instala ni conecta una base remota.
- `npm run db:migrations:check`, `npm run typecheck`, `npm run verify:pr` y suites de autoridad correspondientes.
- `npm run qa:course-sources`: navegador local con React/CSS reales, APIs sintéticas y solicitudes externas bloqueadas; captura escritorio y móvil oscuro, comprueba sustitución/historial, texto seguro y confirmación explícita de purga. No utiliza datos tenant ni acredita Storage desplegado.

Diseño de las fases siguientes y criterios de aceptación: [OpenSpec](../../openspec/changes/course-owned-document-sources/tasks.md). La cobertura por contenido, citas y elección de política por curso se implementarán después de esta base.

## Comprobar el respaldo de Fase 1

Si la aprobación devuelve SOURCE_GENERATION_STALE, **Comprobar respaldo** solicita una revisión con IA sobre la Base almacenada y las fuentes actuales. Conserva nombres, objetivos y descripción. Un resultado favorable permite volver a pulsar **Aprobar Fase 1**. La comprobación exige permisos de revisión y una versión vigente. Si se detecta contenido sin respaldo, revisa el campo indicado y las fuentes antes de reintentar. **Regenerar Base** requiere confirmación porque reemplaza el contenido.

Si las fuentes cambian después de aprobar la Base, la Base queda marcada con `source_configuration_dirty` y la aprobación de Materiales devuelve `SOURCE_UPSTREAM_REVIEW_REQUIRED`. La etapa Base aprobada muestra **Comprobar respaldo con las fuentes actuales**: revisa con IA el texto almacenado y, si está respaldado, renueva el recibo y retira la marca. Conserva el texto y la aprobación humana, y no reabre Temario, Plan ni Materiales. Si la revisión rechaza la Base, no cambia nada y se muestra el motivo.

## Seguimiento del plan de Academy

En el paso 3, al iniciar el plan se mantiene el formulario y se bloquea otro envío hasta conocer el estado. Las lecturas posteriores son silenciosas. Si falla la lectura, **Consultar estado** vuelve a leer sin generar. Un fallo de revisión se muestra junto al formulario.

El plan documental admite como máximo dos correcciones por módulo sin respaldo. La segunda requiere al menos un minuto disponible dentro del presupuesto original y puede consumir una generación y una verificación de IA adicionales. La revisión completa sigue siendo obligatoria. Si persiste el rechazo, revisar la cobertura del módulo indicado en los documentos antes de reintentar.

Para afirmaciones indexables, Academy pide pares de índices de afirmación y pasaje desde la primera revisión. El servidor recupera los textos y el identificador de la fuente y comprueba su correspondencia. Si el índice sigue siendo inválido tras un reintento, se rechaza el plan sin recibo. Ante `SOURCE_NOT_IN_CONTEXT`, volver a generar el plan y reportar el curso si se repite. Este código por sí solo no demuestra que falten documentos.

## Materiales de sesiones en vivo de Hub

Ante `UNSUPPORTED_OUTPUT`, Hub usa hasta tres campos verificados del material rechazado para orientar una corrección documental. Puede consumir una generación, síntesis y revisión adicionales si ya hubo una corrección editorial y queda tiempo suficiente. Las diapositivas reciben únicamente indicaciones sobre campos públicos. El guardado sigue condicionado a una revisión favorable.

Si la ejecución terminó con errores, revisa cada sesión y su cobertura documental. Reanuda las pendientes habilitadas. Si el rechazo impide el reintento directo, utiliza **Cancelar ejecución** antes de iniciar una nueva generación. Se conserva lo ya confirmado. El estado de Academy se muestra por separado.

### Reanudación tras una generación parcial

Cuando el auditor solo identifica el contenido del refuerzo posterior de Hub, se sustituye por un ejercicio de recuperación de la primera actividad. Se vuelven a verificar el formato y el respaldo de toda la sesión sin regenerar las láminas. Si se identifica un problema de formato tras corregir el respaldo, se admite el ajuste editorial restante dentro del plazo. Puede consumir IA adicional.

Academy distingue las lecciones sin validar de las que requieren corrección. Revisa las versiones vigentes y, si solo falta cobertura de fuentes, elige un componente para regenerar, con preferencia por texto. La validación global espera a que se complete la generación. Reanudar no restablece los límites de intentos.

### Corrección de varios campos

La revisión de materiales puede proponer hasta seis sustituciones literales. Hub comprueba las rutas, la coincidencia única y el formato antes de volver a auditar la sesión. Si el ajuste directo no es aplicable, se conserva la corrección por generación dentro del presupuesto disponible. Academy usa fragmentos coincidentes para orientar la regeneración del componente. Las propuestas nunca sustituyen a las citas ni al recibo de revisión.

Los fragmentos idénticos se envían una vez por sesión con sus vínculos de lección. Al reintentar una sesión desde una ejecución detenida, se consumen únicamente los reintentos solicitados. Los rechazos documentales nuevos permiten reintento manual sujeto al límite de la unidad.

Las propuestas de Hub pueden ajustar respuestas esperadas, retroalimentación y errores críticos de los instrumentos. Se mantiene el evento que mide el indicador documental. La corrección rechaza los puntos y consignas modificados que incluyan una respuesta reservada completa, tanto de la versión original como de la propuesta.

## Recuperación de materiales agotados

Al iniciar o reiniciar Materiales, `prune_stale_material_lessons` (migración `20261229120000_prune_stale_material_lessons.sql`) retira las lecciones y componentes que ya no pertenecen al plan vigente. Antes, una regeneración del Plan dejaba lecciones duplicadas del plan anterior que fallaban siempre y bloqueaban QA. Solo actúa con el paquete en generación y su versión vigente, exige que existan todas las lecciones del plan y no toca lecciones en curso. Si alguna lección o componente retirado tiene trabajo de Producción vinculado, no borra nada y el reinicio falla con un aviso. Sin la migración aplicada, el reinicio conserva el comportamiento anterior y lo registra en el log.

En Materiales, una objeción localizada permite una segunda revisión si quedan al menos 15 segundos. Se exige respaldo literal verificable para cada observación y aprobación de la salida completa. La revisión puede consumir IA adicional.

Desde la primera revisión, Materiales cita igual que Base, Temario y Plan: el revisor elige pares de índices de afirmación y pasaje, y conserva sus propuestas de corrección. El servidor recupera el texto y el identificador de la fuente del snapshot, por lo que el modelo no transcribe citas ni elige fuentes fuera del contexto congelado. Antes, la copia literal fallaba con `QUOTE_NOT_IN_SOURCE` por diferencias de espacios, guiones o comillas del texto extraído de PDF, aunque hubiera respaldo. Un índice inválido se trata como `SOURCE_NOT_IN_CONTEXT` o `CLAIM_NOT_IN_OUTPUT` con un reintento. Si la salida no tiene frases indexables, se mantiene la cita literal. El recibo guarda el pasaje completo (hasta unos 500 caracteres) en lugar de una frase exacta.

En Academy un revisor puede ampliar una vez de cinco a siete el límite de las lecciones agotadas que necesitan corrección o están bloqueadas. Se conserva el contador. Reanudar es una acción separada con consumo de IA. En Hub el revisor puede cerrar una ejecución fallida vigente e iniciar otra para pendientes. Si falla la reserva después del cierre, actualizar el estado y generar desde la revisión vigente. Los materiales confirmados vigentes se conservan.
