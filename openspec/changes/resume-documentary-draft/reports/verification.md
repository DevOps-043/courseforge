# Verificación local de H-02

- `npm run test:course-sources --workspace=apps/web` pasó con 88 pruebas, incluidas edición, repetición del alta, revisión obsoleta, reserva de Base y acceso denegado. La persistencia de estas pruebas se simuló en memoria.
- `npm run typecheck` pasó tras corregir dos comparaciones de esquemas incompatibles.
- ESLint focalizado pasó para DocumentaryDraftEditor, CourseSourceDraft, CourseSourceBaseStart, el repositorio, HTTP y el servicio de Base.
- `npm run openspec:validate` pasó con 77 elementos y `npm run docs:check` con 523 documentos antes del cierre de la evidencia. `git diff --check` pasó.
- En el navegador local, el editor real mostró los cambios pendientes, ocultó la generación durante la edición y recuperó descripción, público y resultados al guardar y recargar. La petición de edición, la navegación y la persistencia se simularon para esta comprobación aislada.

Pendiente probar alta híbrida, enlace del listado, reapertura y recuperación tras fallo de modalidad con Supabase de prueba. No se ejecutaron build, verify:pr, generación real ni despliegue.
