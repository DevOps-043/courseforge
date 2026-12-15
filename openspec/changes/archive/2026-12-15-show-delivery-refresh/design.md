# Consulta manual de impartición

La acción usa el GET completo de impartición y conserva el límite de 15 segundos. Mientras el usuario espera se ignoran los clics repetidos, el foco y las consultas parciales de progreso. Una recarga por cambio de contexto o por comando tiene prioridad. Se comprueban el identificador del curso y la versión local de la petición antes de presentar el resultado.

La hora corresponde a la última comprobación manual exitosa según el reloj del navegador. Los sondeos automáticos no anuncian éxitos. El panel mantiene la última vista válida ante un error y permite reintentar desde Base aunque falte la vista inicial. El botón no intenta reconstruir el borrador, guardar ajustes ni iniciar IA.
