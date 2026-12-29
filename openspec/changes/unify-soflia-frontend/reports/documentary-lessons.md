# Extensión del estándar a lecciones documentales

Estado: implementación y verificaciones locales completadas. Fecha: 2026-12-29.

## Alcance y cambios

- SyllabusImportOutlineEditor: tarjetas por módulo/lección, campos compartidos,
  acciones compactas e iconos. Mantiene valores, IDs, límites y operaciones.
- SyllabusImportPanel y SyllabusDocumentUploader: superficies por tema, acciones,
  zona de subida, archivos y mensajes. Conservan formatos, cuotas y payloads.
- CourseSourceCuration: inventario de evidencias legible en tarjetas desplegables;
  conteos y filtros coherentes con la lista. Continuación usa el botón compartido.
- CourseSourceReviewPanel: controles compartidos y EngineSelect manteniendo la
  selección por política y lección, verificación, conflictos y bloqueo.
- DocumentLesson.module.css concentra presentación reutilizada por ambos dominios;
  los estilos legacy de fuentes ya no sobreescriben Button ni EngineSelect.

El worktree ya contenía la implementación anterior del estándar y su documentación.
Se conservaron esos cambios y se extendió el cambio OpenSpec activo; sin commits,
despliegues ni modificaciones a contratos backend.

## Evidencia recogida

- `npm run typecheck`: exit 0.
- `npm run test:course-sources`: exit 0; 134 pruebas de dominio y 35 de migraciones,
  todas aprobadas en entorno aislado.
- QA documental: 8 combinaciones (editor/fuentes e importación completa × claro/
  oscuro × 1280/320 px), exit 0. Edición y orden conservan los IDs; se comprueban
  bloqueo por fieldset, límites, subida simulada y rechazo de formato, filtrado de
  evidencias de otra lección y de web bajo DOCUMENTS_ONLY, guardado versionado,
  confirmación explícita y disponibilidad para continuar.
- Capturas de escritorio claro y móvil oscuro inspeccionadas. Sin overflow horizontal.
- El primer fixture HTTP no ofrecía crypto.randomUUID; se corrigió el entorno de
  QA para servir el origen HTTPS interceptado, sin modificar código de negocio.
- Se corrigieron dos warnings del script de QA; lint final pasó con 0 errores,
  542 warnings y 0 diferencias con el baseline, sin ampliarlo.
- `npm run test:syllabus-import --workspace=apps/web`: exit 0; 16 pruebas aprobadas.
- `npm run verify:pr` con TEMP/TMP dentro del workspace: exit 0, «Compuerta
  completada». Incluye arnés, documentación, OpenSpec, lint, tipos, grafo sin ciclos
  ni referencias sin resolver, seguridad, autenticación, curación, materiales,
  publicación, audio, cobertura, integridad y producción híbrida. Log local:
  `.tmp/documentary-lessons-verify-pr.log`.
- Revisión final del diff y `git diff --check` sin errores de whitespace.

Comando visual:
`node apps/web/tools/qa/documentary-lessons.smoke.mjs 'D:/Pulse Hub/SofLIA-Learning/node_modules'`.
Resultados/capturas: `apps/web/.tmp/documentary-lessons-qa/` (no versionados).

## Revisión y límites

Revisión propia, no independiente: diff, filtros por curso/lección, valores y
handlers conservados, bloqueo, confirmación, alcance CSS y ausencia de cambios a
permisos, APIs, datos o contenido de los documentos.

La QA sustituye sólo navegación, HTTP y acciones de búsqueda server-side. No sube
documentos a servicios reales, no activa IA ni crea sesiones. No se ejecutó build
de Next.js ni una revisión autenticada completa del producto.
