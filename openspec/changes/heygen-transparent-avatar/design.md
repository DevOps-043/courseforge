## Contrato

`outputFormat` representa la elección de fondo. MP4 es el valor inicial y
WebM solicita alfa a HeyGen en `POST /v3/videos` con `type: "avatar"`.
Video completo usa una toma y el modo por escenas envía una solicitud por clip.
La configuración de automatización y el snapshot de cada job ya admiten
el formato e incluyen su valor en el cálculo de la clave de idempotencia.

La comprobación por escena lee el estado persistido, conserva presets propios
y usa los del perfil de automatización cuando faltan. El servicio rechaza un
fondo configurado o una incompatibilidad explícita antes de generar locución.
Si el catálogo omite la capacidad, HeyGen resuelve la compatibilidad. Los
catálogos históricos distinguían la omisión en `synced_fields`.

Al despachar un perfil WebM por escenas, los clips completados en MP4 se vuelven
a encolar con una revisión de avatar superior. Se conserva la locución
reutilizable y los clips ya WebM. La recuperación ignora jobs de una revisión
de avatar anterior.

La importación conserva el archivo original. Usa el decodificador de alfa de
libvpx para VP8 o VP9 y busca píxeles con alfa menor que 255 en el primer
fotograma y, si hace falta y se conoce la duración, hacia la mitad y el 80 %
del clip. Un resultado incompatible o completamente opaco en las muestras
falla antes de Storage. Un error del proceso de comprobación deja el resultado
del proveedor disponible para reintentar la importación. El servidor Linux
empaqueta el FFmpeg que suministra Remotion. En Windows se requiere FFmpeg local
con libvpx en el PATH. Las importaciones históricas se conservan.
La salida final de las composiciones usa los perfiles existentes.

[Contrato de transparencia de HeyGen](https://developers.heygen.com/docs/transparent-background-videos).
