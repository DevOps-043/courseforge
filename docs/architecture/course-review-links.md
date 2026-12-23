# Vista previa externa del curso

En el detalle del curso, los perfiles de revisión pueden abrir **Compartir vista previa**, elegir Temario, Agendas o ambos y marcar las lecciones o sesiones antes de pulsar **Crear enlace**. La casilla del módulo selecciona todas sus lecciones. La selección empieza vacía y el servidor descarta los elementos no marcados. Una sesión incluye sus propios objetivos, temas y evidencia. Si el contenido cambió, hay que abrir el panel y seleccionarlo de nuevo. El enlace se muestra al emitirlo. Copiarlo antes de cerrar el panel. **Ver copia** abre la vista del destinatario. Para recuperar un enlace perdido o actualizar los contenidos, seleccionar el mismo alcance y reemplazarlo. Cada alcance conserva un único enlace independiente.

La copia refleja lo guardado al crearla. Si el temario ha cambiado hay que actualizar la agenda para compartirla. Cualquier persona con el enlace puede leerla sin cuenta y reenviarla. No contiene comentarios, acciones de edición ni acceso al resto del curso. Revisar el texto antes de distribuirlo, porque puede incluir datos confidenciales introducidos por el autor.

## Acceso y límites

La ruta /revision recibe el secreto en el fragmento del navegador. La acción pública consulta por resumen SHA-256 de un token aleatorio de 32 bytes, comprueba la organización propietaria actual y la caducidad de siete días. Solo devuelve campos editoriales explícitos. La emisión, consulta de estado y revocación requieren rol de revisión y organización autorizada para el recurso. No registrar enlaces ni tokens.

Revocar borra la copia correspondiente e impide nuevas lecturas. La pantalla comprueba el acceso al recuperar el foco y oculta el contenido al vencer. No permite retirar texto ya leído, copiado o capturado. Una copia vencida permanece inaccesible en la tabla hasta reemplazarla, eliminarla o eliminar el curso.

## Operación

La migración 20261223010000_course_review_links.sql es aditiva e idempotente. Usa RLS sin políticas públicas y permisos explícitos para service_role. La clave primaria agrupa por curso, organización y alcance. Hay índices de organización y resumen único. La baja del curso o la organización elimina sus copias en cascada.

Para revertir, volver al despliegue anterior que no sirve la vista, conservar la tabla aislada y solicitar autorización antes de eliminarla. Verificar con test:course-delivery y db:migrations:check.
