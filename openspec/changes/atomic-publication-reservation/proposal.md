# Hacer atómica la reserva del borrador de publicación (TD-28)

## Problema

La lectura y el guardado del borrador se ejecutaban por separado de la reserva.
Con las migraciones vigentes, una edición posterior a la reserva legacy puede
dejar una fila DRAFT/QUEUED que el worker no puede reclamar. En el otro orden,
un guardado READY puede cambiar el contenido mientras se prepara un payload y
la reserva legacy encola el contenido anterior.

## Alcance

- Versionar las entradas del borrador y bloquear sus cambios durante una reserva.
- Hacer atómicos el guardado y la reserva, con pertenencia del curso verificada.
- Conservar el contrato de outbox, los dos recorridos y la recuperación del worker.
- Devolver conflicto cuando cambie la revisión durante la preparación.
- Probar ambos órdenes y permisos SQL en un esquema local y llevar las pruebas a CI.

La corrección es local y aditiva. Las filas incoherentes históricas requieren
reconciliación operativa específica antes de reanudarlas.
