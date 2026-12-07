# MP4 final de HyperFrames en la publicación híbrida

El taller QA mostró su MP4 de la lección 1.1 como completado. La URL de
Producción coincidía con la seleccionada en Publicar. El envío de producción
quedó sin confirmar con la referencia `c6cf56a4-d23d-470d-b8d3-4cb78eced0b2`.
La interfaz no expone el estado de la fila de Storage.

El finalizador de HyperFrames registra `READY_FOR_QA`, mientras que el
emisor híbrido anterior solo buscaba archivos con `APPROVED`, `EXPORTED`
o `PUBLISHED`. Se reprodujo la incompatibilidad con una referencia
interna y datos sintéticos.

En la confirmación del publicador se admite el MP4 final del componente
vigente si su procedencia y su huella están verificadas por el servidor.
Al transferir solo se contempla esta vía para los archivos que el paquete
usa como video de lección. Se vuelve a comprobar su identidad y se calcula
SHA-256 sobre la lectura real. Adjuntos, videos compartidos de otros
artefactos y la decisión humana de Academy conservan sus controles.

## Evidencia local

- Pasaron las 119 pruebas de `npm run test:course-delivery` fuera del
  sandbox, con casos de video interno verificado, adjunto, componente ajeno,
  organización ajena, falta de evidencia, rechazo de QA y cambio de bytes.
- Pasaron la comprobación de enlaces y la validación estricta del cambio.
- Pasaron las 39 pruebas del arnés. La primera compuerta de PR detectó un
  aviso de lint en la prueba nueva. Tras corregirlo, pasó `npm run verify`
  completo, incluidas las 119 pruebas de entrega.
- La prueba con el archivo del taller QA queda pendiente del despliegue.
