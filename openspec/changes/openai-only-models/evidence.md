# Evidencia

## Verificación local

- `npm run verify:pr` verificó el arnés y la aplicación web.
- `npm run test:coordinated-materials` verificó 64 casos de entrega, 37 de generación y recuperación de materiales y 6 pruebas PostgreSQL de reintentos de Hub y Academy.
- `npm run test:course-sources` verificó 86 pruebas de fuentes y 35 de persistencia documental en PostgreSQL. Incluye la persistencia de materiales híbridos con recibos por sesión o componente y la protección de las versiones ante escrituras tardías.
- Las suites de temario y curaduría verificaron la búsqueda de OpenAI, las citas, la configuración heredada y los contratos de persistencia.
- Las suites de HyperFrames y Remotion verificaron los contratos de producción. En diapositivas, cada lote conserva el límite de una reparación y aplica el respaldo si falla la llamada al modelo.
- Una ejecución local de `20261121020000_openai_model_settings.sql` en PostgreSQL embebido comprobó los reemplazos de texto e imagen, respaldos distintos, filas de historial, valores predeterminados e idempotencia.

## Verificación en staging

La migración de configuración y la generación real contra el nuevo despliegue requieren acceso autenticado a Engine y Architect, respectivamente.

## Catálogo GPT-6

Las suites de modelos, temario, materiales y curaduría pasaron. Las pruebas focalizadas de configuración de entrega, HyperFrames y Bundle Agent también pasaron. Pasaron también la comprobación de tipos, lint con la línea base vigente y la validación de 87 elementos de OpenSpec.

Con la ruta temporal local, `npm run verify:pr` pasó las etapas anteriores y se detuvo en la última suite, entrega, con 144 de 145 pruebas aprobadas. El caso de carga reanudable de MP4 falló fuera de la ruta de configuración y reprodujo el mismo error al ejecutarse con las pruebas focalizadas de entrega.

El arnés de Netlify falló con la ruta temporal predeterminada del entorno. La prueba aislada pasó al usar la carpeta local `.tmp` del proyecto para `TEMP` y `TMP`, sin editar la prueba. La revisión visual autenticada y las llamadas a OpenAI en staging quedan pendientes.
