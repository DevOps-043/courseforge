# Verificación local y revisión

## Resultado y causa

La prueba anterior a la corrección reprodujo SOURCE_CONFLICT/P0001 en ambos cursos documentales. La traza real fue confirm_artifact_deletion → DELETE syllabus → invalidate_syllabus_dependents → UPDATE curation → guard_course_source_curation_approval → course_source_all_material_context. Sin temario, el alcance curricular queda vacío. [Salida roja original](red.txt): 7 casos, 3 pasan y 4 fallan; los cursos WEB_ONLY y sin fuentes pasan. Las primeras ejecuciones de preparación tuvieron errores de fixture y no se usaron como evidencia de la causa.

La migración 20261230010000 redefine exclusivamente los dos guards, con invoker, search_path vacío y REVOKE. Se permiten cambios exclusivos de marcas y la invalidación idéntica desde otro trigger. Se conservan las validaciones de INSERT, transición, versión, QA y reinicio, incluso con el mismo estado o valores idénticos en una escritura directa. No se modifica confirm_artifact_deletion: los casos pasan con el orden existente.

Las filas históricas aprobadas se siembran antes de reinstalar los triggers reales. No se afirma que tengan recibos vigentes: se comprueba separadamente que el contexto inválido y los recibos ausentes siguen bloqueando nuevas aprobaciones. La fixture conserva las definiciones reales de las RPC, contexto, invalidación y guards; no simula su lógica. Usa esquema histórico mínimo y runtime PGlite local, sin .env ni conexión remota.

## Comandos y resultados

| Comando | Resultado observado |
| --- | --- |
| ARTIFACT_GUARDS_HISTORICO=1; node --test scripts/test-artifact-deletion-source-guards.mjs (variable de entorno, antes de crear la migración) | Node salió 1; 3/7 pasan, 4 fallan; SOURCE_CONFLICT/P0001. La envoltura PowerShell de esa captura terminó 0 al retirar la variable; no convierte la prueba roja en verde. |
| npm run test:artifact-deletion-sql | Salida 0: 10/10. Consultar [salida final](green.txt). Comprueba las dos políticas documentales, WEB_ONLY, ausencia de fuentes, materiales aislados, invalidación repetida, marcas, transiciones, INSERT, reinicios, claim, recibos y rollback por FK. |
| npm run db:migrations:check | Salida 0: 251 archivos SQL; colisiones históricas intactas. |
| npm run typecheck | Salida 0; tsc web con heap de 4 GiB. |
| npm run test:auth-bridge --workspace=apps/web | Salida 0: contrato 15/15 y suite 696/696. [Salida](auth-bridge.txt). Se corrigieron una declaración faltante y comparaciones entre objetos de distintos contextos VM antes de repetir la suite completa. |
| npm exec --workspace=apps/web -- tsc -p tsconfig.auth-bridge-test.json; desde apps/web: node --test .tmp/auth-bridge-tests/app/login/__tests__/artifact-authority.test.js | Salida 0: 19/19. Ejecutarlo desde la raíz produce ENOENT porque el loader usa cwd; esa ejecución equivocada no cuenta como validación. |
| npm run test:security-boundaries | Salida 0; las suites terminaron sin fallos, incluida la última de 31 casos. |
| npm run docs:check | Salida 0: 801 documentos y enlaces nuevos verificados. |
| npm run openspec:validate | Salida 0: 110 elementos, 0 fallos. |
| git diff --check | Salida 0. Avisos de normalización LF/CRLF de Git, sin errores de whitespace. |
| npm run verify:pr | Primera ejecución: salida 1 en capture-background-deployment.test.mjs:40, ENOENT del manifiesto en el temporal virtualizado del sandbox. [Salida](verify-pr.txt). |
| node --test scripts/capture-background-deployment.test.mjs con TEMP y TMP en .tmp/artifact-deletion-harness | Salida 0: 4/4. Se conserva el arnés y sus aserciones; solo cambia la ubicación temporal del proceso. |
| npm run verify:pr con esos mismos TEMP/TMP | Salida 0: compuerta completa aprobada; [salida](verify-pr-local-temp.txt). Incluye arnés, lint (0 errores; 542 warnings sin diferencias con baseline), tipos, grafo, seguridad, Auth Bridge, curación, materiales, publicación, audio, cobertura adicional, integridad de vídeo y producción híbrida. |

## Revisión adversarial y límites

Aplicadas las skills locales adversarial-review, verify-change y update-project-docs por el mismo agente; no es una revisión independiente. Se revisaron el diff, los escritores SQL vigentes, el tenant resuelto en servidor, la confirmación del manifiesto, el rollback y las ACL. La comparación de fila completa impide combinar marcas con estado, versión, QA o identidad para omitir los guards. La repetición sin cambios solo se exceptúa en llamadas anidadas de triggers; un reinicio directo idéntico sigue validándose. El trigger de invalidación real se ejecuta en las pruebas, también cuando las filas ya estaban marcadas.

withDeletionAccess registra únicamente codigo y mensaje mediante el logger existente, que redacta correos/Bearer y limita longitud. detail, hint, query y otros campos no se añaden al log. Las pruebas comprueban el mensaje SOURCE_CONFLICT y el error 23503 sin filtrar detail ni SQL a la UI. CI ejecutará el script nuevo después de instalar su runtime PGlite aislado; package.json y testing.md se actualizaron sin introducir dependencias ni tocar el lockfile.

No se aplicó SQL remoto, no hubo commit/push/deploy ni borrados manuales del artefacto afectado. Queda pendiente aplicar en staging y repetir desde la UI la eliminación con confirmación humana. PGlite no acredita Storage real, concurrencia entre conexiones ni el esquema completo desplegado. Conservar la validación pendiente del cambio anterior.

## Aplicación en producción (2026-12-30)

La persona responsable aplicó la migración directamente en producción desde el editor SQL de Supabase, sin pasar por staging. Comprobaciones posteriores en esa base:

- pg_proc: guard_course_source_curation_approval y guard_course_source_material_generation contienen el cuerpo corregido.
- pg_trigger: en curation y materials solo existen los guards course_source_*, *_provided_syllabus_version y update_*_updated_at. Los triggers BEFORE se ejecutan por orden alfabético y update_*_updated_at va después de course_source_*, así que el guard compara la fila antes de que se escriba updated_at y la excepción para filas ya marcadas se cumple.
- Por haberse aplicado desde el editor, la versión 20261230010000 no queda registrada en supabase_migrations.schema_migrations: hay que conciliarla.

Pendiente: conciliar el historial y reintentar desde la UI la eliminación del artefacto afectado.

## Reversión

Crear una migración posterior que restaure los dos cuerpos de 20261120010000, manteniendo SECURITY INVOKER, search_path='' y los REVOKE. Reintroduce el bloqueo de eliminación documental. No requiere revertir datos ni cambiar el orden de borrado. Restaurar un curso ya eliminado necesita respaldo verificable.
