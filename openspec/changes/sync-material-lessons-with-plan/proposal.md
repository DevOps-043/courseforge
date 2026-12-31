## Why

Tras regenerar Base, Temario y Plan, Materiales reutiliza lecciones cuyo objetivo
y componentes pertenecen al plan anterior. La guarda aborta antes del proveedor,
consume intentos y oculta el conflicto con `GENERATION_FAILED`. La incidencia
`ERR-MAT-08` está documentada en la rama de errores visibles.

## What Changes

Reconciliación atómica de las entradas de una lección con el plan aprobado al
inicializar y antes de generar. Conservación de contenido e IDs; invalidación
selectiva, exclusión de componentes retirados de la vista activa y publicación.
Guardado ligado al plan que produjo el resultado y diagnósticos específicos.

## Capabilities

### New Capabilities
- `material-plan-synchronization`: vigencia de Materiales tras iterar el plan.

## Impact

Worker de Materiales, selección/validación de componentes, lecturas de publicación
y migración aditiva de Architect. Sin nuevos consumidores del panel, cambios de
política de fuentes, dependencias ni generación pagada durante QA. Aplicación de
SQL remoto y despliegue requieren autorización separada.
