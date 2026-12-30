# Diseño

## Evidencia

confirm_artifact_deletion (20261110010000) borra primero syllabus. invalidate_syllabus_dependents (20261009010000) actualiza marcas en plan, curación, materiales y publicación. Los guards vigentes de 20261120010000 validan cualquier UPDATE protegido. Sin temario, course_source_curriculum (20261106040000) devuelve modules=[] y course_source_all_material_context lanza SOURCE_CONFLICT/P0001. No se encontraron redefiniciones posteriores de esas funciones. guard_course_source_publication (20261107010000) y guard_provided_syllabus_dependency ya permiten invalidaciones.

## Condición y escritores

INSERT y cambios sustantivos en estados protegidos conservan la validación. Solo se excluyen UPDATE limitados a upstream_dirty, upstream_dirty_source y updated_at con al menos una marca realmente distinta. También se permite repetir exactamente la misma fila ya marcada desde otro trigger (pg_trigger_depth()>1), para que una segunda invalidación siga siendo idempotente. Un UPDATE directo sin diferencias no obtiene esta excepción: reserve_material_lesson_retry podría escribir exactamente los mismos valores si now() coincide dentro de una transacción. Comparar filas completas conserva validaciones de identidad, versión, evidencia y QA.

start_material_generation incrementa version al reiniciar. reserve_material_lesson_retry (20261210010000) puede reescribir PHASE3_GENERATING y qa_decision=null sin cambiar sus valores previos. claim_material_generation (20261121010000) solo escribe updated_at en el padre. OLD/NEW no distingue ese reintento de un heartbeat: se conserva la validación de ambos. No se amplía la excepción a cualquier UPDATE con estado igual. commit_course_source_curation_progress y accept_all_course_source_materials (20261120010000) validan además el contexto explícitamente.

La excepción permite retirar marcas sin modificar contenido. Se conservan SECURITY INVOKER, search_path vacío, ACL y triggers. La fixture siembra estados históricos antes de reinstalar todos los triggers reales; la aprobación histórica no acredita recibos vigentes. Los escenarios de validación se ejecutan con los guards activos. La prueba usa un esquema histórico mínimo y SQL real; no acredita el esquema completo desplegado ni Storage real.

## Reversión

Restaurar los dos cuerpos desde 20261120010000 mediante una nueva migración, conservando ACL y REVOKE. Reintroduce el bloqueo documental. Recuperar un curso eliminado requiere respaldo. Las pruebas pasan conservando el orden de borrado; no se modifica confirm_artifact_deletion.
