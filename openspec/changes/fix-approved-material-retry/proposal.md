## Why

El QA del taller «IA en la educación: diseña una actividad de aula» quedó bloqueado al reservar un reintento selectivo de DIALOGUE de la lección 1.1. El código permite iterar una lección lista desde el modal, pero la reserva SQL rechaza tanto APPROVABLE como PHASE3_APPROVED; marcar para corrección solo cambia la lección. El mensaje atribuye todos los conflictos a una migración y no permite actuar sobre la causa.

## What Changes

- Reabrir atómicamente un paquete aprobado o listo para QA cuando el usuario solicita corregir una lección elegible, retirando la aprobación vigente.
- Permitir reservar el reintento desde una lección lista o generada, conservando los límites de iteración, dos lecciones activas y las guardas de concurrencia.
- Hacer coherente la operación de marcar para corrección con esa transición.
- Mostrar diagnósticos seguros y accionables según conflicto, capacidad o infraestructura.
- Cubrir reserva, permisos, despacho, regeneración selectiva y validación con datos sintéticos.

No objetivos: publicar el curso, reparar datos remotos, producir videos, alterar linaje para eludir controles ni resolver el resto de P1 de la matriz.

## Capabilities

### New Capabilities

- `material-lesson-retry-recovery`: corrección selectiva desde materiales revisados, con invalidación de QA y errores recuperables.

### Modified Capabilities

Ninguna.

## Impact

Acciones de materiales, worker de validación, RPC de reserva y nueva migración aditiva en Architect. Se conserva la firma de reserva y la versión del paquete; no se alteran componentes ajenos a la selección, archivos MP4 ni asignaciones de video. Verificación exclusivamente local; producción y despliegue requieren autorización separada.
