# Verificación local

## Comparación visual

Se ejecutaron el POST y la vista previa de sesión a través de su ruta, el
POST de Academy, el handler de Netlify y el handler de desarrollo local. Se
reutilizaron los módulos de producción de preparación, compilación y QA.
Autorización HTTP, verificación de firma, base de datos, configuración de
modelos, Storage y la escritura del artefacto editorial simulan sus fronteras
para aislar la prueba. El worker ejecuta las comprobaciones de job, componente y
rol sobre el almacenamiento simulado. La entrada manual evita sintetizar texto.

Se compararon los mismos títulos y puntos, en español, plantilla `course-module`,
tema claro, formato 16:9 y sin generación de imágenes. Chrome 159 capturó las
diapositivas a 1920 × 1080. El control denso paginado entrega además a Academy
los mismos grupos generados por el adaptador de sesión.

| Caso | Sesión | Academy |
| --- | --- | --- |
| Representativo, dos puntos cortos | 1 lámina, PASS, texto completo | 1 lámina, PASS, texto completo |
| Denso, seis puntos largos en una entrada | 5 láminas, PASS, texto completo y en orden | Job rechazado por QA. El borrador que se inspeccionó muestra solo 4 de los 6 puntos |
| Denso, con las mismas cinco páginas como entrada manual | 5 láminas, PASS, texto completo | 5 láminas, PASS, texto completo |

Se observó la misma jerarquía tipográfica en los dos recorridos para las
composiciones evaluadas, con títulos de 86 px y cuerpo de 24 px. La medición
DOM de títulos y texto visible detectó cero elementos fuera del lienzo. La
inspección de las capturas confirmó títulos legibles y más aire al paginar el
caso denso. Sesión alterna el lado del texto entre páginas. Su paginado conserva
todas las palabras aunque algunos puntos largos se partan entre viñetas.
La lámina densa rechazada incumple límites de número de puntos, longitud de
punto y cantidad total de texto, aun cuando el borrador visible cabe en lienzo.
Su composición dividida renderiza como máximo cuatro elementos por bloque de
viñetas, que explica los dos puntos omitidos en esa vista de diagnóstico.

Se compararon byte a byte 25 archivos antes y después (6 HTML, 18 capturas PNG y
1 informe de métricas). El HTML de Academy publicado por el worker y por el
ejecutor local también coincidió en los casos aceptados. La captura
representativa de sesión coincide byte a byte con la de Academy.

La comparación se repitió tras mover la planificación a `generateCourseDeck`.
Los mismos 25 archivos coinciden con la referencia. La sesión entrega los
materiales aprobados a esa función y Academy la usa con el componente o spec
preparado. Las rutas de producción delegan la compilación al orquestador.

## Casos de recuperación local

- El worker recibió un job que no podía reclamar y no escribió assets.
- En el caso representativo se simuló un fallo de Storage al guardar HTML, tras
  guardar el spec. La ejecución falló con diagnóstico y el reintento, tras
  permitir una nueva reclamación, publicó el mismo HTML.
- Una segunda solicitud representativa reutilizó el spec preparado y publicó
  el mismo HTML. Se comprobó la etapa que informa la reutilización.
- Con generación de imágenes simulada, el caso válido solicitó fondo y apoyo
  en ese orden y guardó sus identificadores en el trabajo. El caso denso
  rechazado por el QA estructural no llegó al proveedor.
- El caso denso rechazado produjo diagnóstico y no publicó HTML en ambos
  ejecutores. El HTML capturado para ese caso procede del borrador.
- La cancelación del cliente detiene la espera. No existe en este flujo una
  operación de cancelación activa del worker. La compilación compartida carece
  de efectos en la reserva o la transición de estados.

Los resultados completos y el guion local quedaron en
`.tmp/slide-generation-comparison/` en el checkout de la prueba. El guion usa
`node .tmp/slide-generation-comparison/run.cjs <salida> <ruta-a-playwright>`
desde la raíz, con Chrome instalado. `before` corresponde a `663ffd2a`,
`after` al primer paso de compilación compartida, `extended` a la
comprobación de reutilización en ese paso y `unified` al punto de creación
compartido. El mosaico `after/comparacion.png` ordena las
filas como en la tabla y coloca sesión a la izquierda y Academy a la derecha.

## Suites y revisiones

- `npm run verify:pr` completó con código 0 en el paso de compilación
  compartida y tras unificar la creación. Lint registró cero errores y cero
  diferencias con el baseline. El arnés omitió un caso de enlaces simbólicos
  por limitaciones del entorno. El ajuste final de la comprobación tras guardar
  pasó además tipos, lint focalizado y la prueba HTTP de una sola llamada.
- `npm run test:remotion -w apps/web` pasó 243 pruebas, con casos del
  renderizador, planificación, QA, jobs y consumidores de producción,
  también después de unificar el punto de creación.
- `node --test` sobre `slide-worker-access.test.js` y
  `slide-generation.test.js` compilados por Remotion pasó 12 pruebas, incluidas
  autorización del worker y cancelación de la espera del cliente.
- Las suites compiladas de preparación, artefacto y lectura editorial de decks
  pasaron 44 pruebas.
- `npm run test:session-decks` pasó 221 pruebas de impartición y las
  comprobaciones HTTP y UI, incluyendo producción concurrente, preview,
  descarga, control de acceso y QA bloqueante, también después de unificar
  el punto de creación.
- La prueba HTTP cuenta una sola llamada a `generateCourseDeck` para crear y
  confirmar un deck nuevo. Las lecturas posteriores siguen comprobando el HTML
  guardado con los materiales aprobados.
- `npm run docs:check`, `npm run openspec:validate` y `git diff --check` pasaron.
- La revisión del diff comprobó que el spec sigue determinando tanto el HTML
  como el QA, y que la versión de sesión, la identidad de jobs, las firmas y
  las escrituras permanecen compatibles con las pruebas locales.

## Límites

### Prueba posterior con OpenAI real

Se entregaron los mismos dos dosieres ficticios a los generadores automáticos
reales con GPT‑6.1 Terra. La prueba construyó el guion de Academy y el plan y las
fuentes de sesión a partir de cada dosier. Se utilizó tema claro, plantilla
`course-module` y 16:9 con los gráficos de plantilla. La persistencia, el
transporte de cola y el contexto de autorización estuvieron aislados en el
arnés local. El POST y el handler de Academy y la producción de sesión fueron
los del repositorio.

OpenAI devolvió HTTP 400 `invalid_json_schema` en los dos intentos del flujo
estándar de sesión. En el diagnóstico del caso denso, el proveedor indicó que
`concepts.items.required` omitía `blockId`. La prueba de compatibilidad
repitió sesión con `strict: false` solo en el formato de respuesta enviado a
OpenAI. La validación Zod de CourseForge, la comprobación de materiales y el QA
del deck siguieron activos. Esta prueba no modifica el flujo estándar del producto.

| Caso | Sesión con ajuste local | Academy estándar |
| --- | --- | --- |
| Representativo | HTTP 200, QA PASS, 3 diapositivas del modelo proyectadas en 4 láminas | QA PASS, 3 láminas |
| Denso | HTTP 200, QA PASS, 3 diapositivas del modelo proyectadas en 5 láminas | QA PASS, 6 láminas, incluida una portada |

Las capturas de Chrome de las 18 láminas muestran el texto dentro del lienzo.
En el caso denso, Academy mantiene los dos grupos en la misma lámina, separa
tasas, daños, sesgo y decisión por tema, y muestra el umbral de 3 puntos.
La sesión conserva tasas y decisión, pero el paginado deja fragmentos como
«urbanos.» y «real.» como viñetas independientes. Ambas salidas abrevian
«4 puntos porcentuales» a «4 puntos» en la lámina de tasas.

Los dosieres, el diagnóstico del proveedor, los decks y las capturas quedaron
en `.tmp/slide-generation-real/`. El mosaico `denso-temas.png` empareja contexto,
tasas y decisión por tema. `comparador.html` permite recorrer los decks completos.
Quedan fuera de esta comparación la generación de imágenes, las plantillas y
fuentes específicas de cada organización y la ejecución desplegada en Netlify
y Supabase.

### Repetición tras corregir el contrato y el paginado

Se regeneró el mismo dosier denso. El arnés comprobó la igualdad del dosier
con la prueba anterior y registró que la petición síncrona llevaba
`text.format.strict: true` y `blockId` en la lista de propiedades
obligatorias. OpenAI devolvió HTTP 200 para sesión y para los dos lotes de
Academy con GPT‑6.1 Terra. El arnés conservó la petición de producción.

| Flujo | Láminas | QA | Salida observada |
| --- | ---: | --- | --- |
| Sesión síncrona | 5, a partir de 4 láminas del modelo | PASS | Conserva ambos denominadores, 10 % frente a 6 %, diferencia de 4 puntos porcentuales, descenso relativo de 40 %, daños y umbral de decisión. |
| Academy | 6, incluida portada | PASS | Distingue las dos medidas de cambio, separa los daños y la comparabilidad y recomienda repetir antes de extender. |

Las 11 láminas capturadas en Chrome a 1920 × 1080 mantienen el texto dentro del
lienzo. En esta ejecución, la sesión obtuvo puntos breves y los proyectó como
viñetas completas. En una comprobación independiente con los puntos largos
que antes dejaban «urbanos.» y «real.» solos, el paginado v4 conservó las
frases enteras como párrafos. Se recompiló la salida de sesión real con la
implementación final y coincidieron el spec, el HTML byte a byte y el QA
descontando su hora de emisión.

Los decks, el mosaico `denso-temas.png` y `comparador.html` están en
`.tmp/slide-generation-real-fixed/`. Se usó el proveedor real con autorización,
cola y persistencia aisladas en el arnés local. No hubo cambios desplegados.

Las 224 pruebas de impartición de `npm run test:session-decks` y las
comprobaciones HTTP y UI pasaron. Incluyen el contrato requerido y anulable de
OpenAI, la reparación de un quiz con ese formato, la conservación de puntos
largos completos y la redistribución de prosa ante una página residual breve.

`npm run verify:pr` terminó con código 0 después de estas correcciones.
Incluyó lint sin errores ni diferencias de baseline, tipos, análisis de grafo
y las suites de producto. Se mantuvo la omisión del caso de enlaces simbólicos
del arnés por limitación del entorno. `npm run test:remotion -w apps/web`
pasó 243 pruebas durante la corrección. El comparador local se abrió en Chrome
y se verificó la navegación independiente de los dos decks.
