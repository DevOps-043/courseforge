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
