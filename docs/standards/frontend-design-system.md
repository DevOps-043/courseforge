# Estándar frontend SofLIA en CourseForge

Estado: implementado en la base compartida y consumidores indicados abajo.
Fecha: 2026-12-29. Origen: [auditoría comparativa](../research/soflia-frontend-standard-audit.md).

## Fuentes de verdad

- [engine-design-system.css](../../apps/web/src/app/engine-design-system.css): marca,
  superficies, texto y acciones por tema.
- [engine-controls.css](../../apps/web/src/app/engine-controls.css): dimensiones,
  densidades, foco, texto de estados y apariencia de campos/controles.
- [globals.css](../../apps/web/src/app/globals.css): publicación de tokens Tailwind 4.
- [root-fonts.ts](../../apps/web/src/app/root-fonts.ts) y
  [fuentes licenciadas](../../apps/web/src/app/fonts/README.md): distribución local.

La marca usa navy y aqua. La acción principal usa navy/blanco en claro y
aqua/navy en oscuro. Los alias históricos `primary` (aqua) y `secondary` (navy)
conservan compatibilidad; código nuevo consume `action`, `on-action`, `content`,
`content-muted` o directamente tokens engine según su función. No se usa el
color base de estado como texto sin considerar contraste: existen roles
`--engine-danger-text`, `success-text`, `warning-text` e `info-text` por tema.

Newsreader se usa en títulos de página/sección; Inter Tight en UI y lectura;
IBM Plex Sans en etiquetas/datos; monoespaciada del sistema en código.
`font-sans`, `font-display`, `font-label` y `font-mono` resuelven esos roles.
Las fuentes y sus licencias están en el repositorio, sin descarga en el build.

## Componentes públicos

| Componente | Contrato y uso |
| --- | --- |
| [Button / IconButton](../../apps/web/src/shared/components/Button/Button.tsx) | Variantes primary, secondary, ghost, danger; outline es alias compatible de secondary. `size="standard"` o `"compact"`; loading bloquea el control y comunica aria-busy. IconButton exige aria-label. El tipo predeterminado es button; envíos usan type="submit". |
| [Input / TextArea](../../apps/web/src/components/ui/TextField.tsx) | Controles nativos sin wrapper para labels existentes. Mantienen ref, eventos, valores, name, límites, atributos ARIA y tamaño nativo `size` de input. `density="standard"` o `"compact"`. |
| [TextField](../../apps/web/src/components/ui/TextField.tsx) | Añade label, help, error, icon y endAdornment; genera ids estables y une ayuda/error a aria-describedby, conservando asociaciones externas. Error activa aria-invalid. |
| [EngineSelect](../../apps/web/src/components/ui/EngineSelect.tsx) | Mantiene opciones, agrupación, teclado y popover. Añade help/error y asociaciones ARIA; tamaños standard/compact. |
| [EngineIcon](../../apps/web/src/components/ui/EngineIcon.tsx) | Recibe icono Lucide importado explícitamente; tamaños compact=16, standard=20, large=24 y trazo 1,75. Decorativo por defecto; etiqueta explícita lo identifica como imagen. |

Botones y controles estándar usan 44 px de alto; compactos 34 px, texto de 14 px,
labels/ayuda de 12 px y radios de 12/8 px. Inputs estándar en móvil usan 48 px y
texto de 16 px. TextArea ofrece altura mayor y resize vertical. Los tamaños usan
rem para conservar preferencias tipográficas del usuario; cifras expresadas con
raíz de 16 px. Espaciado compartido: 4, 8, 12, 16, 24, 32 y 48 px.

El foco usa outline sólido por tema, independiente de sombras. Las animaciones
no esenciales de controles se desactivan con movimiento reducido. Disabled también
funciona mediante fieldset nativo; la carga conserva el texto accesible del botón.

## Cobertura y límites

Adoptado en [acceso](../../apps/web/src/app/login/LoginForm.tsx),
[registro](../../apps/web/src/app/register/page.tsx),
[creación de cursos](../../apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx),
[duración](../../apps/web/src/domains/artifacts/components/VideoDurationPolicyFields.tsx),
[inspector](../../apps/web/src/domains/materials/components/composition-editor/CompositionInspector.tsx)
y [controles de texto](../../apps/web/src/domains/materials/components/composition-editor/CompositionTextControls.tsx).
Las clases engine existentes también reciben dimensiones y foco compartidos.

En el flujo documental, la cobertura incluye
[edición de módulos y lecciones importadas](../../apps/web/src/domains/syllabus/components/SyllabusImportOutlineEditor.tsx),
[revisión del temario](../../apps/web/src/domains/syllabus/components/SyllabusImportPanel.tsx),
[subida de documentos fuente](../../apps/web/src/domains/syllabus/components/SyllabusDocumentUploader.tsx),
[inventario de evidencias por lección](../../apps/web/src/domains/course-sources/CourseSourceCuration.tsx)
y [revisión histórica de respaldo](../../apps/web/src/domains/course-sources/CourseSourceReviewPanel.tsx).
Comparten [tarjetas y presentación documental](../../apps/web/src/components/ui/DocumentLesson.module.css),
sin modificar las condiciones de aprobación ni introducir revisión manual en el flujo automático.

El contrato es la base para las siguientes pantallas. Permanecen componentes
especializados y estilos locales fuera de esta migración; no se certifica una
conversión exhaustiva de todas las pantallas. Selectores de color, sliders,
controles de archivos y tarjetas de selección conservan su semántica específica.
No se cambian fuentes elegidas para cursos, documentos importados, previews,
iframes ni lógica de render/publicación.

## Verificación

La [QA local](../../apps/web/tools/qa/frontend-standard.smoke.mjs) compila React y
CSS reales con esbuild/PostCSS. Comprueba fuentes locales, temas, densidades,
contraste, teclado, labels/errores, valores, límites, fieldset disabled, carga y
ausencia de overflow a 320 px. Acceso/registro usan componentes reales con mocks
locales de navegación y HTTP; nunca servicios de identidad reales.

Ejecutar con Node y un runtime Playwright disponible:
`node apps/web/tools/qa/frontend-standard.smoke.mjs [ruta-a-node_modules-con-playwright]`.
Sin argumento resuelve Playwright del entorno. No añade dependencias al producto.
Las capturas y resultados se guardan en `apps/web/.tmp/frontend-standard-qa/`.
La [QA de lecciones documentales](../../apps/web/tools/qa/documentary-lessons.smoke.mjs)
se ejecuta con el mismo argumento de runtime Playwright. Usa componentes reales
y HTTP/navegación simulados bajo un origen HTTPS local interceptado para verificar
la edición, orden, bloqueo, subida, filtros, revisiones y confirmación. Las capturas
y resultados quedan en `apps/web/.tmp/documentary-lessons-qa/`.
La [evidencia del cambio](../../openspec/changes/unify-soflia-frontend/reports/verification.md)
registra comprobaciones ejecutadas y limitaciones.
