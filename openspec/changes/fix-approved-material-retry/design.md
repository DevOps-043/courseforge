## Context

Ver motivación en proposal.md. La reserva existente bloquea primero materials y después material_lessons, preserva version y avanza iteration_count. El worker usa ambas guardas para descartar resultados obsoletos. La regeneración selectiva ya fusiona el componente nuevo con los conservados y valida el conjunto y delivery_route_hash; no hay que reemplazar ese contrato.

La causa reproducible en código es una incompatibilidad de estados; el error RPC exacto de la ejecución remota del QA sigue sin estar disponible. No se afirma diagnóstico remoto confirmado.

## Goals / Non-Goals

Corrección local acotada a reserva, reapertura coherente y diagnósticos. Se conserva firma RPC, versión, selección explícita y controles de publicación. No se toca la cola de impartición ni se actualizan materiales remotos.

## Decisions

1. Migración aditiva que reemplaza la reserva e incorpora una operación atómica para marcar corrección. Padres elegibles: PHASE3_GENERATING, PHASE3_NEEDS_FIX, PHASE3_REJECTED, PHASE3_READY_FOR_QA y PHASE3_APPROVED. Reserva: lecciones GENERATED, APPROVABLE, NEEDS_FIX o BLOCKED. DRAFT, VALIDATING, PENDING y GENERATING de la propia lección se rechazan. La alternativa de cambiar solo el estado desde el cliente deja una ventana de aprobación obsoleta.
2. Ambas operaciones bloquean padre antes de lección y comprueban relación, versión e iteración. Reservar consume una iteración, limpia DoD y qa_decision y pasa a GENERATING. Marcar no consume intentos; limpia DoD/QA y conserva GENERATING si hay otras lecciones activas. Los fallos no modifican ningún registro.
3. RPC security invoker con search_path vacío, ejecutable solo por service_role. Las acciones mantienen identidad y recurso de organización activa antes de cualquier reserva o despacho. No se introducen credenciales ni nuevos permisos de usuario.
4. Mantener bloqueo de publicación mediante las validaciones de materiales vigentes, linaje y QA existentes. Cambiar delivery_route_hash para aprobar contenido viejo queda excluido: el diálogo debe regenerarse y volver a validarse.
5. Clasificar errores de reserva con referencias estables, sin exponer detalles SQL ni recomendar migraciones al usuario final. La operación conserva selección y límites existentes; se explica que corregir exige nueva revisión QA.
6. Envío a QA y decisión QA comparan versión, estado y updated_at del paquete autorizado antes de escribir. Una revisión iniciada antes de la reserva no puede volver a aprobar el paquete en generación. La alternativa de contar lecciones y actualizar sin condición permite una carrera con la nueva reapertura.
7. La acción firma versión e iteración observadas al marcar; el worker no sustituye esas guardas por una lectura reciente que autorice sobrescribir una generación posterior. Payloads anteriores sin snapshot se rechazan con conflicto seguro y requieren refrescar la aplicación.
8. Versión del padre e iteración de lección se leen en la misma consulta autorizada. No se combina una lección leída antes de un reinicio con una versión del paquete leída después: ambas operaciones y su despacho usan ese snapshot.

## Risks / Trade-offs

- Reapertura de paquete aprobado → se retira aprobación en la misma transacción; una reserva fallida no la retira.
- Doble clic o solicitud obsoleta → comparación de versión/iteración bajo bloqueo; solo una reserva gana.
- Fallo al despachar → recuperación existente por iteración y despertar de cola; se prueba sin red ni proveedor pagado.
- PGlite no representa PostgREST, despliegue ni concurrencia real de múltiples conexiones → ejecutar SQL real y carreras de solicitudes locales; declarar pendiente el piloto real.
- Error remoto original desconocido → registrar que el arreglo cubre el conflicto demostrado localmente, sin atribuir retrospectivamente todos los errores a esa causa.

## Migration Plan

Aplicar solo en PostgreSQL efímero local durante esta tarea. La migración no cambia tablas ni contenido histórico, es repetible y toma locks de filas únicamente al invocar las operaciones. Mantiene clientes anteriores compatibles. Un futuro rollout requiere autorización y debe aplicar migración antes del código. Recuperación hacia atrás: restaurar las definiciones anteriores de reserva y marcado; no restaurar aprobaciones retiradas ni borrar generaciones, sino revisar y aprobar de nuevo. No se ejecuta rollback ni SQL en producción aquí.
