# Verificación de generación de lecciones

Base 592b5fea, checkout principal, 2026-12-22.

La consulta de diagnóstico encontró una escena con avatar, una con voz y 18
sin modalidad. El siguiente guion superaba el límite local de 5000 caracteres
que se comprobaba antes de registrar el trabajo. La ruta respondía que estaba
encolado y el cliente podía mostrar un trabajo anterior de otro tipo.

- Remotion pasó con FFmpeg disponible en PATH. Los dos casos de transparencia
  existentes requerían FFmpeg con salida rawvideo en Windows. Se usó una
  instalación temporal de @ffmpeg-installer/win32-x64 fuera del proyecto.
- Las pruebas cubren selección de 18 pendientes, guion de 6137 caracteres y
  unión ordenada de dos WAV sintéticos mediante el binario de Remotion.
- Prueba adicional con respuestas simuladas y primera parte guardada. Se
  solicitó sólo la segunda, con duración y tiempos de palabras acumulados.
- HyperFrames pasó. La comprobación local excluye despliegue, cuenta facturable
  y generación real. El empaquetado Linux queda pendiente de validación en CI.

[Límites de HeyGen](https://developers.heygen.com/docs/usage-limits).

La compuerta verify:pr, typecheck, docs:check y openspec:validate finalizaron con código 0.

## Seguimiento tras el despliegue de 709a67b8

En la segunda lección hubo dos intentos fallidos en voice_generation. El
último agotó el tiempo de espera en 120,174 s sin guardar la primera parte
ni obtener un identificador de video. No se verificó el cobro de voz.
En la primera lección no se encontró otro lote.

- verify:pr, typecheck y las pruebas de Remotion terminaron con código 0.
- Con un fallo simulado en la tercera petición se conservaron dos partes
  y no se solicitaron las siguientes.
- Un guion sintético de 6137 caracteres produjo nueve partes. FFmpeg unió
  los WAV de prueba sin perder muestras (409 s a 24 kHz, mono de 16 bits).
- No se realizaron llamadas facturables. Falta confirmar los tiempos de
  respuesta de Starfish con una generación real.

## Seguimiento del error de filename en 2de33907

- Al empaquetar heygen-long-speech.server.ts con esbuild para Node en
  CommonJS se reprodujo ERR_INVALID_ARG_VALUE en createRequire del renderer
  ESM. Tras la corrección se repitió la prueba con dos WAV de 4800 bytes
  de PCM cada uno y se verificaron los 9600 bytes en orden.
- El inventario del paquete CommonJS de heygen-avatar-video-background
  incluye el nuevo resolvedor y excluye @remotion/renderer.
- Remotion e HyperFrames terminaron con código 0 en Windows. Se simuló
  la resolución de linux-x64-gnu con y sin binario. No se ejecutó FFmpeg
  en Linux ni se inició una generación facturable.
- verify:pr terminó con código 0 tras quitar una marca literal del mensaje de error.

## Rechazo de video por saldo API

La consulta autenticada del trabajo existente devolvió FAILED y
MOVIO_PAYMENT_INSUFFICIENT_CREDIT. Se verificó el estado persistido y la
existencia de la pista de voz. No se consultó un recibo ni se hizo un reenvío.

- typecheck, Remotion e HyperFrames finalizaron con código 0.
- Servicio con proveedor y repositorio simulados. Se verificó el bloqueo
  antes de la voz, después de sintetizar y con voz recuperada. Con saldo
  suficiente y voz recuperada se solicitó únicamente el avatar.
- Efecto del monitor con respuestas y reloj simulados. Tras dos consultas
  pasó de WAITING_PROVIDER a FAILED, mostró el error y detuvo el temporizador.
- La prueba local no cubre un render de pago ni la interfaz en navegador.
- verify:pr finalizó con código 0.
