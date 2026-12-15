# Publicación según la modalidad del curso

El taller híbrido mostraba la acción genérica de SofLIA y permitía seleccionar una
entrega parcial, aunque el emisor v2 exige el tramo completo de Academy. La etapa
espera la modalidad, presenta la publicación híbrida y conserva la entrega a
un aula de Hub como operación independiente. El paso se considera aprobado
cuando existe una decisión v2 de Academy.

La ruta de envío compara la modalidad solicitada con la del curso autorizado.
Las solicitudes sin el campo conservan la intención asíncrona. La guarda de
despacho del outbox sigue vigente.

## Verificación local

- Tipos web, lint con la línea base del proyecto, OpenSpec y pruebas de publicación.
- Ocho pruebas HTTP de autoridad y modo. Los casos incompatibles devuelven 409
  antes de consultar el paquete o encolar. Trece pruebas dirigidas del emisor
  híbrido y de la política de modalidad.
- Renderizado local de marcado React que contrasta los botones, casillas, portada
  y aviso parcial de ambas modalidades.
- La suite de impartición pasó 114 de 115. Falló también de forma aislada la prueba
  existente de recuperación de carga TUS. El test, su implementación de carga y
  el archivo de bloqueo coinciden con HEAD.

La validación del flujo en producción requiere un despliegue autorizado.

## Resumen previo al envío

El diálogo estándar de Architect se abre aunque haya faltantes. Muestra los
videos pendientes por lección y el tramo exclusivo de Hub. Enumera las sesiones
previstas, cuya programación se comprueba en Academy. Cuando todos los
requisitos de publicación están listos, el autor puede enviar a revisión y
programar después. Si falta un requisito de Academy, puede guardar el borrador
en Architect. El contrato del receptor permanece igual.

La comprobación local de marcado React cubrió la apertura con un video
pendiente, el botón de borrador y la confirmación cuando queda por programar
una sesión. Se comprobó también el comportamiento del botón asíncrono.
