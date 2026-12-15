# Recuperación del borrador documental

La creación mantiene la reserva por organización, actor y clave del procedimiento existente. El cliente envía los datos autorales junto al título y la modalidad. Se guardan en generation_metadata.draft_fields y la ficha lee esos datos antes de iniciar Base. El ID opcional del formulario se conserva como referencia. El identificador técnico DOC- sigue siendo el vínculo documental.

Cada edición requiere acceso autorizado al artefacto, estado DRAFT y la revisión vigente. La escritura comprueba updated_at para detectar cambios entre lectura y actualización. La reserva de Base comprueba la revisión y conserva los datos en original_input. El guardado es explícito. Un borrador anterior que solo guardó el título requiere completar los campos ausentes.

La reserva, los campos y la modalidad se escriben por separado. Un fallo parcial puede dejar una ficha incompleta. Reintentar el alta sin cambiar la clave ni el contenido recupera el mismo ID y evita sobrescribir ediciones. La clave vive en la pantalla de alta. Si se pierde la respuesta y se recarga esa pantalla, revisar el listado antes de crear otra ficha.

Para revertir la interfaz se puede volver al cliente anterior conservando los metadatos. Ese cliente no ofrece edición de los campos nuevos. No se requiere migración.
