# Diseño

## Recorrido verificado

- [Presentación de sesión](../../../apps/web/src/domains/course-delivery/components/DeliverySessionDeck.tsx) → [POST y GET del deck](../../../apps/web/src/app/api/artifacts/[artifactId]/delivery/sessions/[sessionId]/deck/route.ts) → [servicio de sesión](../../../apps/web/src/domains/course-delivery/services/delivery-deck.server.ts) → [adaptador de materiales aprobados](../../../apps/web/src/domains/course-delivery/services/delivery-deck.ts). El adaptador conserva contenido proyectable y referencias, pagina por presupuesto y alterna dos composiciones. El servicio guarda en `production_assets` con identidad determinista y vuelve a compilar al leer para verificar integridad. Preview y descarga exigen QA utilizable y autorización vigente.
- [Studio de Slides](../../../apps/web/src/app/admin/slides/SofliaEngineSlidesGenerator.tsx), [Producción](../../../apps/web/src/domains/materials/hooks/useProductionAssetState.ts) y [automatización](../../../apps/web/src/domains/production/automation/production-automation-dispatcher.service.ts) → [POST de Academy](../../../apps/web/src/app/api/production/slides/generate/route.ts) → reserva y respuesta 202 → `runSlideDeckGeneration`. Lo llaman tanto el ejecutor local como el [worker de Netlify](../../../apps/web/netlify/functions/slides-generation-background.ts), que verifica la reserva y la membresía. El [orquestador](../../../apps/web/src/domains/production/slides/generation/course-deck-generation-orchestrator.service.ts) planifica y sintetiza texto si aplica. La ruta también puede reutilizar un spec preparado y resolver plantilla, tipografía e imágenes. Academy guarda spec, HTML, QA y metadatos editoriales. Sus clientes consultan el [estado del job](../../../apps/web/src/app/api/production/slides/jobs/route.ts). El [lector editorial](../../../apps/web/src/domains/production/slides/generation/course-deck-editorial-reader.server.ts) puede volver a renderizar para preparar la composición.

## Frontera común

Antes del cambio, ambos flujos ya compartían exactamente el renderizador HTML y
el validador. Las diferencias están en la entrada y la planificación: texto
aprobado y paginado para sesión, y storyboard, guion, entrada manual o spec
preparado para Academy. El modelo se usa en Academy cuando corresponde sintetizar
copy. La entrada manual conserva la agrupación solicitada y pasa por QA. La
comparación local confirma la diferencia de paginación incluso sin proveedor.

`generateCourseDeck` es el punto de creación de ambos consumidores. Acepta
materiales de sesión, un componente de Academy o un spec previamente preparado.
El origen de sesión entra con títulos, puntos y referencias aprobados. El
planeador de sesión pagina esos puntos conservando sus palabras y su orden.
El origen de componente usa las etapas de planificación y, cuando corresponde,
síntesis editorial. El origen preparado conserva el spec y las etapas
de reutilización utilizadas por Academy.

El orquestador llama a `compileCourseDeck` para renderizar y evaluar el spec.
Academy proporciona la preparación de plantilla y fuente, el proveedor de
imágenes y el registro de diagnósticos. El orquestador ejecuta el QA estructural
antes de solicitar imágenes y valida el HTML final antes de devolverlo.
Sesión confirma el HTML guardado contra el resultado de la misma llamada de
creación. Las lecturas posteriores compilan desde los materiales aprobados para
verificar integridad. La autorización, la cola y la persistencia
siguen en los adaptadores de cada entrada. Los consumidores que solo requieren
HTML mantienen el uso directo del renderizador.

Integrar el paginado de sesión en la entrada manual Academy modificaría el conteo
y la unidad editorial de las diapositivas enviadas, con efectos sobre edición,
sincronización y límites del spec. La salida de sesión completa y el rechazo
de Academy al exceder presupuesto se preservan. La reversión es de código y
carece de migración o cambios de versión de los decks almacenados.

[Evidencia local](reports/verification.md)

## Corrección tras la prueba con OpenAI

La respuesta de materiales síncronos tiene un contrato de proveedor con los
campos `blockId` obligatorios y anulables en conceptos y láminas. El decodificador
convierte `null` en ausencia antes de validar y guardar el material. El modo
estricto se conserva. El contrato híbrido mantiene sus referencias de bloque
obligatorias y la reparación de quizzes también admite la respuesta de sesión.

El adaptador de sesión muestra las ideas breves en viñetas y las ideas largas
en párrafos dentro del presupuesto por página. Si una idea excede la página,
se aprovechan los límites de oración y se reparte cualquier continuación como
prosa. Se conservan las palabras y referencias aprobadas. QA mantiene el
presupuesto de viñetas y controla el total de texto de cada página. La versión
`session-deck-v4` identifica el nuevo paginado. Los assets previos quedan como
historial y una producción nueva usa los materiales aprobados vigentes.
