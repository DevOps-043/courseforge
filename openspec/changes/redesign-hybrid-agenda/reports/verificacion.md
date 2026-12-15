# Fase 2 · Agenda de sesiones

Base local 15628a7f de CourseForge. Sin cambios en Academy. La referencia local origin/main de SofLIA-Learning (6d036fa54) muestra fecha y hora en ScheduleTemplate, el acceso a participantes en SessionTemplate y las reglas de instructor en schedule.service y session-administration.service.

## Pruebas de regresión

- Antes del cambio no existía la propuesta local. La prueba de sustitución sobre el temario vigente reprodujo el rechazo de editDelivery. Dos módulos homónimos produjeron una sola sesión antes de distinguirlos por posición.
- Pasaron las 141 pruebas de `npm run test:course-delivery --workspace=apps/web`. El primer intento en sandbox falló en la transferencia local de video. La suite completa pasó fuera de la sandbox. Cubre uno, dos, cuatro y ocho encuentros, cantidad no indicada, una sesión por módulo, repaso, ambos enfoques híbridos, síncrono y actualización del temario con invalidación de dependencias.
- Chrome con Playwright en una página temporal local con los editores React y CSS reales, un controlador simulado y seis lecciones ficticias. Revisión visual a 1100 y 390 píxeles. Se comprobó cancelar una propuesta, aplicar un módulo con una excepción, crear destinos ausentes, error al quitar la última sesión, foco al añadir y deshacer, bloqueo por temario pendiente, propuesta y guardado con Tab y Enter, y recuperación al volver a montar el editor con los datos guardados en memoria.
- Sin autenticación ni persistencia real, sesiones externas, IA, publicación, SQL remoto o despliegue. La navegación completa entre Base y Temario y la recarga contra Supabase corresponden a la validación real.

## Confirmación del tester

1. En Base usar cuatro sesiones de 90 minutos. En Temario revisar el aviso de aprobación y acceder desde él a la revisión. Aprobar y actualizar el estado de impartición.
2. Proponer un taller complementario y comprobar cuatro sesiones, estudio previo y todas las lecciones compartidas. En versión en vivo comprobar que solo la primera está también en Academy.
3. Cambiar el destino del módulo y devolver una lección a su destino anterior. Si quedan tramos sin temas, completarlos o quitarlos. Añadir un tramo con teclado y deshacerlo. Cancelar una nueva propuesta y comprobar que no cambió el borrador.
4. Guardar y recargar la ficha. Revisar la vigencia de planes y materiales. Repetir en modo síncrono sin tramos de Academy y con el número de sesiones vacío.

## Resultado final

Pasó `npm run verify:pr` con código 0 fuera de la sandbox, incluidas 141 pruebas de impartición. Pasaron `npm run typecheck`, `npm run lint` (556 advertencias existentes, sin diferencias tras corregir el nombre de la variable de módulo), `npm run openspec:validate` (84 elementos), `npm run docs:check` (568 documentos) y `git diff --check`. El grafo de 2516 módulos quedó sin ciclos ni referencias sin resolver. También pasó ESLint dirigido tras separar los tipos compartidos de los editores.
