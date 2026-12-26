# Diseño

## Evidencia primaria

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`, `executeDeliveryRun`:
  - `pending` excluye unidades listas; el filtro `remaining` solo se aplica a `MATERIALS`.
  - Antes de cada unidad se compara `Date.now() + deliveryUnitBudget(...)` con el plazo;
    si no cabe, `status = "PAUSED"`.
  - En el `catch` por unidad, `if (run.operation !== "MATERIALS") throw failure;` aborta el lote.
  - Al terminar, solo `MATERIALS` re-encola (`status = 'QUEUED'` con guardas de token,
    lease, revisión esperada y lease vigente) y solo si `activeUnit` indica que se
    procesó al menos una unidad. `PLAN` y `AGENDA` cierran con un `update` directo.
- `apps/web/netlify/functions/course-delivery-background.ts`: si el resultado es
  `QUEUED`, redespacha `{ runId, remaining }`. No depende de la operación.
- `apps/web/src/domains/course-delivery/config/delivery.config.ts`: presupuesto 540 s;
  plan 90 s de generación, 120 s de respaldo y 15 s de guardado por unidad.
- `supabase/migrations/20261026160000_synchronous_course_delivery.sql`:
  `claim_course_delivery_run` solo reclama `QUEUED` y fija un lease de 12 minutos;
  `commit_course_delivery_unit` exige token, lease vigente y revisión esperada.
- `DeliveryStagePanel.tsx`: la lista por sesión solo se muestra para `MATERIALS`;
  `canResume` es `true` para operaciones distintas de `MATERIALS`.

## Comportamiento nuevo

### 1. Re-encolado por presupuesto

La condición de re-encolado deja de depender de `MATERIALS`. Se aplica a `PLAN` y
`MATERIALS` con las mismas guardas:

- `status === "PAUSED"`, sin `halt` (la habilitación sigue activa) y con
  `activeUnit` (se procesó al menos una unidad en esta invocación);
- quedan unidades en `pending`;
- el `update` a `QUEUED` filtra por `id`, organización, artefacto, `status = 'RUNNING'`,
  `lease_token`, `expected_revision` y `lease_expires_at > now`.

Si el `update` no encuentra la fila (se canceló, se guardó otra edición o venció el
lease), el job devuelve `NOT_CLAIMED` y no redespacha. Es el mismo criterio que
`MATERIALS`.

`AGENDA` no llega a este caso: su única unidad cabe al inicio de la invocación.
Queda excluida de forma explícita para no ampliar el alcance.

### 2. Fallo por sesión en PLAN

En el `catch` por unidad, `PLAN` sigue la clasificación existente de `MATERIALS`:

| Causa | Comportamiento |
| --- | --- |
| Acceso al proveedor en `GENERATION` (`providerAccessFailure`) | Registrar error en la unidad, guardar unidades y abortar el lote (`FAILED`) |
| Fallo en `PREPARATION` o `PERSISTENCE`, o `INPUT_CHANGED` | Registrar error, guardar unidades y abortar el lote |
| Otro fallo en `GENERATION`, `VALIDATION` o `GROUNDING` | Registrar error, guardar unidades y continuar con la siguiente sesión |

El mensaje de la unidad usa `materialGenerationError` y `deliveryGenerationFailure`,
como en `MATERIALS`. El nombre del helper se conserva en este cambio; renombrarlo
queda fuera de alcance. `unit.retryable` no se usa en `PLAN` porque no hay
reintento por sesión.

Al terminar el bucle, si alguna unidad no quedó lista el estado es `FAILED` (regla
existente). En el cierre de `PLAN` con estado `FAILED`, `last_error` toma el
diagnóstico de la invocación, o el error de la última unidad no lista con error
en `run.units`, o el mensaje genérico «Revisa las sesiones con errores.», en ese
orden. Se calcula después de resolver el estado final, incluida la transición
de `PAUSED` con unidad procesada y sin pendientes a `FAILED`. Para los demás
estados se conserva el diagnóstico existente.

### 3. Sesiones fallidas no se reintentan solas

Al re-encolar se pasa `remaining = pending`. Las sesiones fallidas ya salieron de
`pending` con `shift`, así que no se incluyen. El filtro `remaining` del inicio de
`executeDeliveryRun` se aplica también a `PLAN`.

«Reanudar pendientes» (`RESUME`) no envía `remaining`, por lo que procesa todas las
unidades no listas, incluidas las fallidas. Es la acción explícita de la persona.

Cada invocación que re-encola procesó al menos una unidad, así que la cadena de
redespachos tiene como máximo tantas invocaciones como sesiones (24 como límite).

### 4. Estado visible en Plan

En la etapa 3 se muestra la lista de sesiones de la ejecución `PLAN` con su estado
(Guardado, Generando…, Pendiente, Requiere atención) y su error. No se muestra
«Reintentar esta sesión» ni el contador de intentos, porque `RETRY_UNIT` solo admite
`MATERIALS` en SQL. El botón «Reanudar pendientes» se conserva.

El sondeo no cambia: sigue activo mientras la ejecución está en `QUEUED` o `RUNNING`,
y el paso `RUNNING → QUEUED → RUNNING` lo mantiene activo.

## Alternativas descartadas

- **Reanudar desde el cliente al ver `PAUSED`.** Depende de que la pestaña siga
  abierta y duplica la lógica de reanudación en la UI. Se descarta.
- **Reutilizar `finish_delivery_material_run` para cerrar `PLAN`.** Unificaría el
  cierre, pero la RPC está nombrada y diseñada para la cola de reintentos de
  materiales. Queda para el cambio de recuperación uniforme.
- **Reintento por sesión (`RETRY_UNIT`) para `PLAN`.** Requiere migración de
  `request_delivery_material_retry` y `take_delivery_material_retry`. Fuera de alcance.
- **Reintentar automáticamente las sesiones fallidas en la siguiente invocación.**
  Gastaría llamadas en fallos que pueden repetirse (por ejemplo, contenido sin
  respaldo) sin que la persona lo decida. Se descarta.

## Compatibilidad y rollback

- Sin migración ni cambio de contrato HTTP. `DeliveryRunUnit` ya admite `error` y `attempts`.
- Ejecuciones creadas antes del despliegue: un `PLAN` en `PAUSED` sigue reanudándose
  con «Reanudar pendientes»; desde ahí aplica el comportamiento nuevo.
- Rollback: antes de revertir, cancelar o dejar terminar las ejecuciones `PLAN`
  en `QUEUED` o `RUNNING`. Una ejecución `PLAN` que quede en `QUEUED` la recoge
  el código anterior, que procesa todas las unidades no listas (incluidas las
  fallidas, ya que ignora `remaining` en `PLAN`). Es el comportamiento actual de
  `RESUME`, así que no se pierden datos ni se corrompe el estado.

## Seguridad y permisos

No cambian. El job usa el cliente de servicio con la firma de background existente.
El re-encolado conserva las guardas de token, lease, organización, artefacto y
revisión esperada. Un guardado concurrente (`save_course_delivery`) cancela la
ejecución y el `update` de re-encolado no encuentra la fila.

## Observabilidad

- Reutilizar `unidad_fallida` (con `unitId` y `attempt`) para fallos de sesión en `PLAN`.
- Nuevo evento `ejecucion_reencolada` con `operation` y cantidad de pendientes, sin
  contenido del curso.
- El job ya registra `redespacho_fallido` si el redespacho falla. En ese caso la
  ejecución queda en `QUEUED` y «Reanudar pendientes» la recupera.

## Verificación

Pruebas en `delivery-generation.test.ts` con `generate` simulado y reloj controlado:

1. Presupuesto agotado tras una sesión de `PLAN`: estado `QUEUED`, `remaining` con las
   pendientes y la sesión guardada conservada.
2. Invocación con `remaining`: solo procesa esas sesiones.
3. Fallo de validación en la sesión 2 de 3: la 3 se genera; final `FAILED` con error
   solo en la 2.
4. Fallo de acceso al proveedor: aborta el lote sin intentar las siguientes.
5. Fallo en `PERSISTENCE` o entradas cambiadas: aborta el lote.
6. Re-encolado cuando otra edición canceló la ejecución: `NOT_CLAIMED`, sin redespacho.
7. Sin unidad procesada en la invocación: no re-encola y conserva `PAUSED`, que se puede
   reanudar a mano (guarda contra cadenas vacías). Con unidad procesada pero sin
   pendientes, porque solo quedan sesiones fallidas, termina en `FAILED`. Es la misma
   regla que `MATERIALS`.
8. `MATERIALS` y `AGENDA` conservan sus resultados actuales (regresión).

Prueba del job: un resultado `QUEUED` de `PLAN` redespacha con `remaining`.
Prueba de renderizado del panel: la lista por sesión aparece en Plan sin botón de
reintento por sesión.

Compuertas: `test:course-delivery`, `test:delivery-sql` (regresión, sin cambios de
SQL), `lint`, `typecheck`, `architecture:cycles`, `openspec:validate` y `docs:check`.
Un ensayo con proveedor real requiere autorización aparte.
