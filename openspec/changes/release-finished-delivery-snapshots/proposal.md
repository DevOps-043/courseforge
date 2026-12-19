# Liberar la instantánea de ejecuciones de impartición terminadas

## Problema

Cada ejecución de impartición guarda en `course_delivery_runs.snapshot` el documento, el contexto
y la configuración con los que se generó, hasta 8 MiB. La fila se conserva para siempre, también
cuando la ejecución terminó o se canceló, aunque nada vuelve a leer esa instantánea. Es el hallazgo
H-09 de la auditoría del flujo híbrido. No hay medición del tamaño real en producción.

## Alcance

- Un trigger vacía `snapshot` (`'{}'`) cuando una ejecución pasa a `COMPLETED` o `CANCELLED`.
- La migración libera también las ejecuciones que ya estaban en esos estados.

## No objetivos

- No podar `course_delivery_versions` ni el historial de revisiones del documento.
- No borrar filas de ejecuciones, unidades, errores ni recibos de respaldo.
- No cambiar estados, transiciones, permisos ni el código de la aplicación.
- No ejecutar la migración en ningún entorno remoto: se aplica manualmente como las anteriores.

## Dominios y efectos

- `course-delivery`: persistencia de ejecuciones.
- Efecto de datos irreversible: la instantánea de las ejecuciones terminadas se descarta.
  No tiene lectores y el documento confirmado se conserva en el agregado y su historial.
- Sin llamadas a proveedores, Academy, Hub ni publicación.
