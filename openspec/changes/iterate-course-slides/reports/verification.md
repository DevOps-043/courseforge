# Verificación de la iteración de diapositivas

## Alcance comprobado localmente

El control `SlideIterationControl` se comparte entre Hub y Academy. Hub reserva
una unidad de `MATERIALS` y omite la regeneración general. Academy conserva la
API y el job de slides. Ambos pasan las indicaciones a `generateCourseDeck` y
al sintetizador editorial existente; no se añade otro generador.

La inspección del curso QA desplegado mostró que algunos conceptos públicos
explican el cálculo sin contener sus cifras. La síntesis de sesión recibe ahora
los extractos de las fuentes aprobadas, deduplicados y acotados al contexto
autorizado. Las respuestas del quiz y las notas privadas no se incorporan.

Resultados ejecutados:

- `npm run test:course-delivery`: 232 pruebas correctas. Incluye validación del
  comando, reserva de la sesión elegida, rechazo de sesión ajena, conservación
  de materiales no editados y cancelación durante la síntesis.
- Suite Remotion/Slides: 250 pruebas correctas fuera del sandbox. Una ejecución
  previa dentro del sandbox falló en el test de concatenación FFmpeg de HeyGen;
  el mismo test y la suite completa pasaron fuera del sandbox, sin modificarlo.
- Archivo de pruebas del renderer tras comprobar identidad de la iteración:
  64 pruebas correctas. La identidad incorrecta se rechaza antes del proveedor.
- QA aislada en Chrome con el componente React real y callback simulado:
  envío vacío deshabilitado, doble clic produce una solicitud, controles
  bloqueados durante ejecución y error que conserva texto y presentación.
  Captura local: `.tmp/slide-iteration-control/qa-control.png`. Esta prueba no
  acredita generación real ni integración en el entorno desplegado.

Logs locales: `.tmp/slide-iteration-delivery-final-pass.log`,
`.tmp/slide-iteration-slides-verified.log`,
`.tmp/slide-iteration-editorial-final.log` y
`.tmp/slide-iteration-verify-final.log`.

## Comprobaciones en curso

La compuerta `npm run verify:pr` terminó con código 0 y «Compuerta completada».
Incluyó adaptadores, arnés, documentación, OpenSpec, lint (0 errores, sin
diferencias con baseline), tipos, grafo (0 ciclos) y suites de producto.
Este resultado precede a la corrección adicional del cargador documental de
Academy, cuyas regresiones y comprobaciones finales se registrarán aparte.

La comprobación adicional de tipos terminó con código 0 y lint conserva cero
errores y 544 warnings existentes, sin diferencias frente al baseline.
El grafo adicional terminó con cero ciclos y cero referencias sin resolver.
La suite de Remotion/Slides suma 254 pruebas correctas. Tras integrar los
cambios recientes de main, tipos y `npm run test:hybrid-production` terminaron
con código 0; esta última incluye 233 pruebas del dominio y los contratos de UI
y API de presentación (`.tmp/slide-iteration-merged-hybrid.log`).

Tras corregir el cargador, `npm run test:remotion --workspace=apps/web` terminó
con código 0 (`.tmp/slide-iteration-remotion-documentary-pass.log`). Las tres
regresiones nuevas comprueban lectura documental con cifras completas, rechazo
sin fallback a evidencia vacía y compatibilidad de la ruta de curación. También
comprueban el rechazo cuando una fuente cambia antes de persistir. No se cambió
ningún umbral ni aserción del QA de contenido.

El cambio editorial anterior está publicado en el despliegue Netlify
`6b2afb2840892a6e14fc8b54`, commit `c6e0bb0db580cf14328706cf3806e8fbca66e292`.
La iteración y la carga documental están en `89d0f7fb`, integradas con main en
`981cbf9c9abc4e404d071b97afb4943c5f37e138`. El push terminó correctamente y
Netlify publicó `6b2bf871db67e8226c2bf4c2` en estado `ready` a las 16:37:32 UTC
del 23 de diciembre de 2026. Se recargó Chrome antes de usar el cliente nuevo.

En producción se observó el control en ambos puntos de entrada. Academy generó
una presentación con QA PASS y permitió iniciar una iteración mediante el nuevo
botón. Hub conservó la versión anterior tras dos rechazos: primero por respaldo
insuficiente y después por validación. Se canceló la reserva fallida mediante la
acción normal de Materiales antes del segundo intento; no se anuló el QA.
La traza del segundo intento de Hub (`bda08d0c-de07-4d98-8abe-7d588984448a`)
registra cero diapositivas aplicadas y fallback inmediato. El registro anterior
no distingue el estado HTTP ni el parámetro rechazado por el proveedor.

Se añade un diagnóstico que conserva únicamente estado HTTP, código y parámetro
con caracteres acotados. Nunca persiste el mensaje ni el cuerpo de error del
proveedor. La regresión simula HTTP 400 con texto privado y comprueba que no se
registra, que el reintento sigue acotado a dos llamadas y que no se marca copy
como generado. La suite Remotion/Slides después de integrar main suma 267
pruebas correctas (`.tmp/slide-provider-diagnostic-tests.log`). Este diagnóstico
adicional aún no está desplegado.

La primera generación Academy real de la lección «Contrastar los
resultados con la regla» del curso QA
`56039dec-e651-476c-8aa7-91ccc73ff270` fue bloqueada por QA estructural:
«La diapositiva contiene texto interno pendiente de completar (2 incidencias)».
No se obtuvo una presentación válida. Se investiga el diagnóstico del worker;
no se interpreta esta ejecución como éxito ni se debilita el QA.
El diagnóstico persistido acredita 19/21 slides desarrolladas por OpenAI, dos
entradas incompletas tras reparación acotada y cero fuentes cargadas. Job:
`fffacc57-93d1-4d5c-a9e7-3b3fb16855c4`. La corrección del cargador utiliza el
contrato documental existente en lugar de relajar las reglas del contenido.
La ausencia de error 400 y de viñetas partidas en ambos resultados desplegados
permanece pendiente hasta inspeccionar sus salidas y diagnósticos.
