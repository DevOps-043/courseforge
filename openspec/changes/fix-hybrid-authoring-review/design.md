## Context
La RPC de creación reserva un artefacto documental por clave. El formulario enviaba solo título y modalidad. El sondeo del temario podía consumir la versión previa antes de reservar la iteración.

## Decisions
Ampliar la petición de borrador opcionalmente hasta 64 KiB. Guardar campos validados en generation_metadata.original_input y controlar la edición por revisión y updated_at. Mantener el ID DOC interno. Separar la reserva del inicio de IA. Esperar al POST antes de consultar el temario y utilizar la escritura de módulos existente. Mantener el requisito de publicación y activación en Academy.

## Risks
Creación, campos e impartición son escrituras separadas. Un fallo parcial permite reintentar con la misma clave. No se recuperan campos históricos nunca enviados. El aviso de recarga depende del navegador. Revertir el código conserva los metadatos adicionales.
