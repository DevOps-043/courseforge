## Why
H-08 deja al revisor sin confirmación del rechazo y permite que una lectura anterior oculte una iteración.

## What Changes
Esperar la reserva, contrastar su número en las lecturas, conservar diagnósticos y ofrecer una iteración explícita después del rechazo. Actualizar solo un temario existente y disponible para revisión.

## Capabilities
### New Capabilities
- `syllabus-review-recovery` coordina revisión y generación.

## Impact
Contenedor y servicio de Temario, POST y PATCH de /api/syllabus. Sin migración ni cambio del límite de cinco iteraciones.
