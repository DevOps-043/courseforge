# Diseño

Base: `12463589` en `main`, checkout limpio antes del cambio.

## Referencias legibles
`lib/delivery-readable-text.ts` construye un mapa de nombres a partir de las lecciones del temario (ID real y la forma posicional `lesson-M-N`) y de las fuentes aprobadas. Reglas:
- Lección conocida → `la lección «Título»` en prosa y solo el título en listas (`readableLessonTitle`).
- Fuente conocida → `«Título»`.
- Citas entre corchetes o paréntesis formadas solo por IDs → se retiran.
- ID desconocido → se retira; `lesson-M-N` sin contexto conserva `Lección M.N`.
- Limpieza de conectores colgantes (`y`, `con`, comas) solo antes de punto, punto y coma o fin de línea.
- `readableDeliveryValue` recorre objetos sin tocar claves estructurales.

`displayText` acepta el mapa de forma opcional; sin mapa conserva el comportamiento previo y además elimina los restos vacíos. La generación normaliza la salida del modelo antes de validar plan y materiales. Así los IDs que el modelo copia del contexto dejan de persistirse y no provocan reintentos. El editor normaliza versiones históricas al abrirse, avisa del reemplazo y lo persiste solo al guardar.

## Presentación
Las reglas genéricas de `.panel` pasan a `:where()` para que las clases del componente se impongan sin `!important`. Las clases nuevas usan tokens `--engine-*`, sombras de 1 px en lugar de bordes y contraste semántico para avisos (ámbar), información (acento) y error (rojo). Los `h2` del panel usan la tipografía de interfaz, como los encabezados de Academy.

Riesgo aceptado: la regla base de color de borde afecta a todo elemento con `border` sin color explícito. Es la regla de compatibilidad documentada por Tailwind 4, con el token del tema en lugar de un gris fijo.
