## Why

En main 55d513f6 no había un Toaster global. Entrega 0 ya lo monta en esta rama,
con mitigaciones de rachas aprobadas. Fase 1 incorpora el panel persistente y
contextual sin consumidores. El prototipo no aceptado está en prototype/workflow-errors.

## What Changes

Avisos de error persistentes y contextuales en una región flotante superior
derecha, compartida entre los flujos del curso y las herramientas de producción.
Se conservan las ayudas locales y no se modifican contratos HTTP ni reintentos.
Los eventos se reportarán en el punto de fallo con recurso, operación y
ocurrencia; no por espejos genéricos de estado. Sonner quedará para éxito,
información y carga. Un cambio HTTP necesario se propondrá por separado.

La [revisión de Fase 0](phase-0-review.md) y el [plan](implementation-plan.md)
mantienen las decisiones aprobadas. Fase 1 tiene base compartida y el piloto de
Fase 2 requiere aceptación humana antes de continuar con HeyGen/Publicación.

## Capabilities

### New Capabilities
- `workflow-error-notifications`: errores visibles con cierre manual.

## Impact

Renderer, proveedor raíz, consumidores de Sonner y estados de error locales.
Sin migraciones, despliegues, llamadas pagadas ni almacenamiento persistente.
