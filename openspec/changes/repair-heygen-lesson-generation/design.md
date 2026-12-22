## Recuperación de tiempos de espera

El primer pedido de voz agotó los 120 segundos en producción. Para video
completo se usan partes de hasta 750 caracteres, con pausa natural cuando
sea posible. El checkpoint identifica el corte para reanudar los trabajos
anteriores. Un timeout confirmado localmente queda visible sin reenvío
automático del worker.

## Diseño

La selección masiva respeta escenas configuradas y eliminadas. El video completo divide la narración en límites de frase, guarda cada respuesta de voz en el trabajo y concatena el audio antes de pedir un único avatar. El control de duración se aplica al audio. La recuperación conserva las partes generadas en el checkpoint existente.

## Ejecución en Netlify

El worker busca el compositor instalado desde la raíz de ejecución y comprueba
la ruta absoluta de FFmpeg. Evita depender de import.meta.url al empaquetar en
CommonJS. La validación WebM en Linux comparte la resolución del binario.

## Saldo y estado terminal

El servidor consulta la cuenta de la organización antes de sintetizar y antes
de enviar el video. Si ya hay voz se omite la primera comprobación y se usa la
duración guardada. Se conserva el margen del 10 % de las escenas. Un saldo
insuficiente o no verificable detiene el trabajo sin propagar un reintento.
Las cuentas por uso sin límite explícito conservan el envío.
