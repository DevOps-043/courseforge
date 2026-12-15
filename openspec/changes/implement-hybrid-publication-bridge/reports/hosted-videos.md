# Videos de YouTube y Vimeo en el envío híbrido

Fecha: 2026-12-07.

Academy ya recibe ambos proveedores en el contrato v2 y guarda su ID al
aprobar un curso. El cambio de Architect normaliza IDs y enlaces HTTPS
reconocidos, incluso referencias históricas guardadas como directas. Vimeo
con hash de privacidad no es representable en el contrato actual. Los
enlaces se reducen a proveedor e ID sin descargar el contenido. El MP4 y los
adjuntos deben cumplir los controles de Storage vigentes.

El contador de Publicar indica asignación. El resumen señala los IDs o
enlaces inválidos. El servidor distingue video y adjunto y cita la lección
si falla la resolución de Storage. El mensaje previo de producción no
identificaba el recurso rechazado.

## Evidencia local

- Pasaron las 14 pruebas dirigidas del emisor. Cubren YouTube, Vimeo, enlaces
  guardados como directos, dominio falso, proveedor incompatible, hash de
  privacidad de Vimeo y validación de custodia para archivos.
- En el sandbox pasaron 117 de 118 pruebas de entrega. Falló la carga TUS
  de prueba vía localhost. Fuera del sandbox pasó la prueba aislada.
- En el sandbox, la compuerta de PR se detuvo en el canario de manifiesto
  local por un archivo temporal ausente. El canario pasó fuera del sandbox.
- Fuera del sandbox pasó `npm run verify:pr`, incluidas las 118 pruebas
  de entrega. También pasaron la validación estricta del cambio OpenSpec,
  la comprobación documental y el lint de los archivos modificados.
- No se desplegó el cambio. Queda pendiente reintentar la publicación del
  taller QA y comprobar el resultado en Academy y Hub con cuentas de prueba.
