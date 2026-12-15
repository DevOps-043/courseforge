## Context
La RPC de creación reserva un artefacto documental por clave. El formulario enviaba solo título y modalidad. El sondeo del temario podía consumir la versión previa antes de reservar la iteración.

## Decisions
Ampliar la petición de borrador opcionalmente hasta 64 KiB. Guardar campos validados en generation_metadata.original_input y controlar la edición por revisión y updated_at. Mantener el ID DOC interno. Separar la reserva del inicio de IA. Esperar al POST antes de consultar el temario y utilizar la escritura de módulos existente. Mantener el requisito de publicación y activación en Academy.

## Risks
Creación, campos e impartición son escrituras separadas. Un fallo parcial permite reintentar con la misma clave. No se recuperan campos históricos nunca enviados. El aviso de recarga depende del navegador. Revertir el código conserva los metadatos adicionales.

## Segunda revisión
La agenda inicial se calcula localmente sin despacho ni persistencia implícitos. La edición híbrida compara la huella del temario aprobado que vio el autor con la actual en servidor. Si cambia respecto de la agenda anterior, todos los planes y materiales quedan pendientes. Se conservan las restricciones de pertenencia, cantidad y cobertura. Los recorridos previos mantienen sus destinos.

El auditor puede corregir una vez errores de citas de Base dentro del presupuesto. Una salida sin respaldo se rechaza directamente. El diagnóstico de pantalla usa códigos conocidos sin datos documentales. En producción, inherit dentro de items retira únicamente avatar, diapositivas y subtítulos personalizados. Las comprobaciones de aprobación preceden a la escritura. No cambia el formato de composición, los proveedores ni la entrega de medios.
