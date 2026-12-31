# Corrección selectiva de materiales en Architect

En Materiales, una lección lista o generada puede corregirse desde **Explorar
Materiales Generados → Iterar**. Seleccionar solo **Diálogo con SofLIA** conserva
los demás componentes, sus IDs y assets de video. El botón de reintentar
pendientes sigue seleccionando únicamente contenido inválido o faltante.

Al reservar se consume una iteración, se retira el resultado de validación de
la lección y la aprobación del paquete. **Marcar para Corrección** hace coherentes
ambos estados sin consumir iteraciones. Después de generar deben ejecutarse
validación completa, envío a QA y aprobación. La publicación sigue comprobando
distribución vigente y no se habilita mediante una corrección del hash de contenido
anterior. Una decisión QA iniciada antes de corregir debe refrescar su estado.

La reserva admite paquetes en generación, corrección, rechazo, listos para QA o
aprobados y lecciones generadas, listas, en corrección o bloqueadas. Rechaza
borradores, validación en curso, la propia lección activa, intentos agotados y
más de dos lecciones activas. El modal oculta el formulario de iteración mientras
la lección está en proceso. El servidor conserva los controles aunque la vista
del usuario esté desactualizada.

| Diagnóstico | Acción |
|---|---|
| MAT-RETRY-CONFLICT | Actualizar y comprobar estado e intentos; no repetir una reserva ya confirmada. |
| Dos lecciones activas | Esperar a que termine una; no es necesario esperar toda la tanda. |
| MAT-RETRY-SCHEMA | Soporte debe revisar disponibilidad del contrato RPC y migración correspondiente. |
| MAT-RETRY-UNAVAILABLE | Actualizar antes de reintentar: la respuesta incierta no prueba que la reserva haya fallado. Escalar con la referencia si persiste. |

Contrato: acciones de materiales y worker firmado; autorización por identidad y
organización activa antes del acceso privilegiado; RPC `security invoker`
ejecutables solo por `service_role`. La migración aditiva
`supabase/migrations/20261210010000_reopen_material_lesson_corrections.sql`
mantiene la firma de reserva y usa bloqueos padre→lección y versión/iteración
esperadas. No reescribe componentes ni archivos. Aplicada en producción el 10 de
diciembre de 2026 antes del código, con autorización explícita. Evidencia en el
[registro de despliegue](../../openspec/changes/fix-approved-material-retry/reports/despliegue.md).
Restaurar definiciones anteriores no restaura QA retirado: requiere nueva
revisión, conservando datos y generaciones.

El marcado firmado incluye la versión e iteración autorizadas por la acción.
Una petición anterior sin esas guardas devuelve conflicto: actualizar la
aplicación antes de repetirla, sin convertirla en una escritura sin condición.

## Lecciones de un plan anterior

Tras regenerar Base, Temario o Plan, el worker reconcilia las entradas de cada
lección con el plan aprobado al reiniciar o reintentar. Un cambio del objetivo
deja pendientes sus componentes activos; un cambio solo del quiz conserva los
otros componentes. Los tipos retirados del plan siguen almacenados, pero quedan
fuera de los componentes activos y de publicación. Conservar un archivo no
equivale a aprobarlo para el plan nuevo: se mantienen las comprobaciones de fuentes,
distribución y QA. La reserva sigue consumiendo una iteración como antes.

`MATERIAL_PLAN_CHANGED` indica que el plan o la ejecución cambió antes de preparar
o guardar: actualizar y sincronizar antes de generar de nuevo.
`MATERIAL_PLAN_SYNC_SCHEMA` requiere revisar la migración de sincronización;
no repetir intentos contra un despliegue incompleto. La corrección requiere
aplicar la migración `20261231120000_synchronize_material_lesson_plan.sql` antes
del worker consumidor; todavía no está aplicada en remoto en este cambio.
Contrato y límites: [sincronización de Materiales](../../openspec/changes/sync-material-lessons-with-plan/design.md).
Pruebas de la corrección: `npm run test:material-plan-sync` y las suites existentes;
[evidencia local](../../openspec/changes/sync-material-lessons-with-plan/reports/verification.md).

Verificación local: `npm run test:coordinated-materials`,
`npm run qa:material-lesson-retry`, `npm run db:migrations:check` y
`npm run verify:pr`. El QA visual usa modal y hook reales con transporte sintético
y red externa bloqueada; no acredita PostgREST ni generación del proveedor.
El SQL real se ejecuta en PGlite efímero. Evidencia y límites en
[OpenSpec](../../openspec/changes/fix-approved-material-retry/reports/verification.md).
