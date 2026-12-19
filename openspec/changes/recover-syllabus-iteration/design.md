# Revisión del temario generado

Al pulsar «Iterar temario», el contenedor bloquea otras solicitudes y espera el POST de /api/syllabus. Si recibe módulos, los aplica directamente. Cuando recibe processing, usa el nuevo campo iterationNumber, asignado por el servidor. Para respuestas anteriores espera el contador previo más uno. El cliente sigue consultando cada tres segundos y descarta lecturas anteriores a la reserva. Si persiste una lectura antigua, muestra instrucciones para recargar. No vuelve a despachar el trabajo automáticamente.

El GET puede incluir módulos en STEP_ESCALATED. La vista conserva el contenido y muestra el diagnóstico. Una advertencia sobre fases dependientes se presenta por separado para evitar confundirla con un fallo de generación.

El PATCH de rechazo requiere acceso al curso y rol revisor. Actualiza una fila existente en STEP_READY_FOR_QA, STEP_REVIEW o STEP_ESCALATED. Devuelve 409 si la fila ya no está disponible para revisión. El rechazo registra los comentarios sin iniciar generación. La acción de iterar desde el panel usa los comentarios actuales y respeta el límite de cinco. Los temarios proporcionados conservan su propio flujo de importación.

El contador identifica la ejecución dentro del ciclo actual. Descartar y reiniciar restablece el contador. Las pruebas locales no cubren el descarte concurrente entre pestañas ni la integración desplegada.

La iteración recibe los comentarios y el temario anterior recuperado por el servidor como borrador de referencia. El borrador completo se incluye hasta 32 000 caracteres para acotar el tamaño de la solicitud al modelo. Si supera el límite, se conservan los comentarios y las fuentes vigentes. El intento de reescritura documental recibe el mismo contexto de revisión junto con el diagnóstico del auditor. La salida sigue pasando por la validación de estructura y respaldo documental antes de guardarse.
