## Why
H-03 deja al autor sin confirmación cuando consulta la impartición y recibe los mismos datos.

## What Changes
Identificar el alcance de la consulta, anunciar progreso y resultado, y ofrecer reintento cuando falla la carga de la modalidad.

## Capabilities
### New Capabilities
- `delivery-refresh-feedback` informa al autor del resultado de la consulta manual.

## Impact
Controlador y panel de impartición. Se conserva el GET autorizado del curso sin iniciar generación.
