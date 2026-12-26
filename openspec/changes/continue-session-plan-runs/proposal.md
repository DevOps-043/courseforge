# Continuación automática de la generación de planes de sesión

## Problema

La generación de planes de sesión (`PLAN`) procesa las sesiones en serie dentro de
una invocación del job `course-delivery-background` con un presupuesto de 540 s
(`DELIVERY_LIMITS.runBudgetMs`). Antes de empezar cada sesión reserva su peor caso
(`deliveryUnitBudget`): 225 s sin modelo de respaldo y 315 s con respaldo. Por eso
una invocación procesa una o dos sesiones antes de agotar el presupuesto.

Hoy hay dos comportamientos distintos según la operación:

| Situación | `MATERIALS` | `PLAN` |
| --- | --- | --- |
| Se agota el presupuesto con sesiones pendientes | Vuelve a `QUEUED` y el job se redespacha solo | Queda en `PAUSED`; el sondeo se detiene y la persona debe pulsar «Reanudar pendientes» |
| Falla una sesión (generación, validación o respaldo) | Se marca la sesión con su error y el lote continúa | Se aborta todo el lote como `FAILED`; las sesiones posteriores no se intentan |

Evidencia: `apps/web/src/domains/course-delivery/services/delivery-generation.ts`
(`executeDeliveryRun`: re-encolado solo para `MATERIALS`, `throw` inmediato para
el resto en el `catch` por unidad) y `apps/web/netlify/functions/course-delivery-background.ts`
(redespacho cuando el resultado es `QUEUED`).

Con 12 sesiones, la persona tendría que reanudar manualmente varias veces, y un
fallo en la sesión 2 deja sin intentar las sesiones 3 a 12. Esto contradice el
escenario «Fallo de una sesión» de `synchronous-hybrid-authoring`. Las cifras
salen de la configuración, no de mediciones de producción.

## Alcance

- Cuando una ejecución `PLAN` agota el presupuesto con sesiones pendientes después
  de procesar al menos una, volver a `QUEUED` con la misma reserva y dejar que el
  job se redespache, igual que `MATERIALS`.
- Cuando falla una sesión de `PLAN` por causas recuperables de generación,
  validación o respaldo, registrar el error en la unidad y continuar con las
  siguientes. La ejecución termina en `FAILED` si alguna sesión quedó sin guardar.
- El redespacho automático no vuelve a intentar las sesiones que fallaron en la
  invocación anterior. Solo «Reanudar pendientes», pulsado por la persona, las
  vuelve a procesar.
- Mostrar en Plan el estado de cada sesión de la ejecución (guardada, generando,
  pendiente o con error), sin botón de reintento por sesión.

## No objetivos

- No cambiar `AGENDA`: tiene una sola unidad y siempre cabe en el presupuesto.
- No cambiar `MATERIALS`, su cola de reintentos (`retry_units`) ni `RETRY_UNIT`.
- No añadir reintento por sesión para `PLAN` ni límite de intentos nuevo.
- No añadir concurrencia, cambiar presupuestos ni timeouts.
- No crear migraciones ni cambiar RPC, permisos o contratos HTTP.
- No ejecutar generación con proveedores reales ni desplegar.

## Dominios y efectos

- `course-delivery`: job de generación (`delivery-generation.ts`) y panel de etapa
  (`DeliveryStagePanel.tsx`).
- Efecto externo: el redespacho automático gasta llamadas al modelo configurado sin
  una nueva pulsación. Se limita a sesiones que la persona ya pidió generar al
  pulsar «Generar planes», dentro de la misma reserva y configuración fijada.
- Contrato de la ejecución: `units[].error` y `units[].attempts` pasan a poblarse
  también en `PLAN`. Son campos que ya existen en `DeliveryRunUnit`.
