# Retención del historial de versiones de impartición

## Problema

El trigger `preserve_course_delivery_version` copia el documento completo del
taller (hasta 8 MiB) en `course_delivery_versions` antes de **cada** actualización
del agregado. No hay ninguna poda, así que la tabla solo crece.

El job guarda una vez por sesión, de modo que generar los planes o los materiales
de un curso de 24 sesiones crea unas 24 versiones completas por operación, y cada
reintento o regeneración suma más. Casi ninguna de esas versiones se puede
restaurar:

- el único lector de la tabla es `previewDeliveryRestore` (y `restoreDeliveryDraft`
  a través de él);
- solo acepta documentos híbridos con `planApproval` y `materialsApproval`
  coherentes con el temario aprobado;
- durante la generación las aprobaciones están a `null`, así que las versiones
  intermedias del job nunca son restaurables.

La auditoría del flujo híbrido ya liberó la instantánea de las ejecuciones
terminadas (`release-finished-delivery-snapshots`), pero dejó fuera este historial.
Es el punto 5 del análisis del flujo síncrono. No hay medición del tamaño real.

## Alcance

- Conservar por curso:
  - las 20 versiones más recientes;
  - todas las versiones con plan y materiales aprobados, que son las candidatas a
    restauración.
- Podar el resto en el mismo trigger que crea las versiones, sin trabajos
  programados.
- Marcar al insertar si una versión es aprobada, en una columna propia, para que la
  poda no tenga que leer documentos de varios MiB.
- Podar una vez las versiones existentes que no cumplan la regla.
- Indicar en el mensaje de restauración que una revisión puede no conservarse.
- Documentar una consulta de solo lectura para medir el historial antes y después
  de aplicar la migración.

## No objetivos

- No cambiar qué versiones son restaurables ni las comprobaciones de la
  restauración.
- No listar en la UI las revisiones disponibles; se puede proponer aparte.
- No cambiar el agregado, las RPC de guardado, los permisos de tablas ni
  `course_delivery_runs`.
- No ejecutar la migración en ningún entorno remoto: se aplica manualmente, como
  las anteriores.
- No forzar `VACUUM FULL`: el espacio lo reutiliza PostgreSQL tras el `VACUUM`
  automático.

## Efectos y riesgos

- **Efecto de datos irreversible.** La migración y el trigger borran versiones no
  aprobadas anteriores a las 20 últimas de cada curso. Ninguna de ellas puede
  restaurarse hoy, pero desaparecen del historial de auditoría. Aplicar la
  migración requiere autorización explícita.
- **Privilegios.** `service_role` solo tiene `SELECT` e `INSERT` sobre la tabla, y
  todas las RPC que actualizan el agregado son `security invoker`. En lugar de
  conceder `DELETE` a `service_role`, la función del trigger pasa a
  `security definer` con `search_path = ''` y se revoca para los roles de
  navegador. Es el mismo patrón que
  `20261119010000_course_source_structure_trigger_permissions.sql`.
- **Restauración de una revisión podada.** Si alguien escribe el número de una
  revisión podada, recibe el error de revisión no disponible, ahora con el motivo.
  No puede ocurrir con una revisión aprobada.

## Dominios y efectos

- `course-delivery`: una migración nueva, el mensaje de `previewDeliveryRestore` y
  pruebas SQL con PGlite.
- Documentación: `docs/operations/synchronous-hybrid-courses.md`.
- Sin llamadas a proveedores, Academy, Hub ni publicación.
