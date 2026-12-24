# Verificación de la iteración de diapositivas

## Reanudación con cambio de entorno — 23 de diciembre de 2026

El usuario autorizó retomar las pruebas tras cambiar el entorno. Se verificó el
despliegue `6b2c16b742741f2fcc8c6c0b`, estado ready, commit `10ae1303`, publicado
a las 18:47:04 UTC. No se leyeron valores secretos ni se modificó el entorno.

- **Hub:** intento 3 de la reserva `bda08d0c-de07-4d98-8abe-7d588984448a`.
  La traza a las 19:07:41 UTC confirma síntesis con OpenAI/gpt-6.2-sol,
  `appliedSlideCount: 2`, `modelExecuted: true`, `usedFallback: false`.
  A las 19:08:07 UTC la revisión de respaldo rechazó el material con
  `UNSUPPORTED_OUTPUT`, una fuente en contexto, `retryable: false`. La revisión
  persistida continúa en 12 y se conserva el material anterior. No se realizó
  otro reintento automático. El bloqueo actual es de respaldo, no de saldo.
- **Academy:** job `025bfe1d-4b66-4f4a-bdf9-6544a23c0e3f`, iniciado a las
  19:08:43 UTC y terminado a las 19:11:29 UTC. Auditoría: 21/21 diapositivas
  aplicadas por OpenAI/gpt-6.1-terra, seis lotes aplicados, sin fallback.
  QA PASS, cero findings, máximo 216 caracteres visibles por lámina.
- Se usó el mismo caso de Áurea, apariencia clara e indicaciones del autor de
  la iteración anterior. El texto público de Academy contiene 45 viñetas,
  ninguna vacía ni compuesta solo por cifras; la mayor tiene 65 caracteres.
  Se revisó el texto de las 21 láminas y visualmente las láminas densas 2 y 3 en
  Chrome. No se observaron desbordamientos ni viñetas partidas en esas capturas;
  los recuentos permanecen junto a su denominador y se distinguen tasas y cambio
  relativo. Esta inspección no acredita todos los tamaños de pantalla.
- No se observó error 400 en las trazas consultadas de estas ejecuciones. El
  éxito técnico de la síntesis no equivale a aprobar el respaldo de Hub.

Evidencia local: `.tmp/slide-generation-deployed/hub-progress-env-retry.json`,
`hub-env-retry-log.txt`, `academy-env-retry-summary.json`,
`academy-env-retry-audit.json`, `academy-env-retry-spec.json`,
`academy-env-retry.html` y `academy-env-retry-slide-03.jpg`.
La comparación de dos decks nuevos lado a lado sigue pendiente: Hub no tiene
una nueva presentación aprobada. No se relaja el QA ni se presenta el deck
histórico como si fuera el resultado del reintento.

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

En producción se observó el control en ambos puntos de entrada. Academy dispone
de una presentación con QA PASS y permitió iniciar una iteración mediante el nuevo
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
adicional se publicó en `94271699cfe1c0d4f610b284a036baedbc9073cf`, despliegue
`6b2c011792ebd75c0f539d10`, estado ready a las 17:14:03 UTC.

## Resultado real posterior y bloqueo verificado

El reintento 2 de Hub, a las 17:19:17 UTC, confirmó HTTP **429** y código
`credit_balance_exhausted` en los dos modelos. No es un error 400. La reserva
`bda08d0c-de07-4d98-8abe-7d588984448a` conserva el material anterior y no hay
una presentación síncrona nueva válida. No se vuelven a efectuar llamadas de
generación mientras el proveedor indique saldo agotado. Se corrige la
propagación de ese error para detenerse tras una llamada, sin cambiar de modelo
ni degradarlo a un error de contenido. La regresión usa HTTP simulado y no gasta
IA real. La clasificación existente reconoce `credit` como BILLING.
La suite de slides/Remotion pasó 268 pruebas y lint terminó sin errores ni
diferencias con su baseline de 542 warnings tras la integración de main.

La API de la iteración de Academy informó SUCCEEDED: job
`7d8b43cf-9392-4af4-a727-a8c4f9b525d5`, 16:46:04–16:46:17 UTC. Sin embargo,
la auditoría detallada confirmó `appliedSlideCount: 0`, proveedor
`deterministic_fallback` y errores de proveedor/contrato en los seis lotes. Se
recuperó el deck anterior validado, no una iteración nueva de IA. La respuesta
SUCCEEDED y el QA PASS no bastan para afirmar que se aplicaron las indicaciones.
No se presenta esta ejecución como una iteración real exitosa. Resultado visible:
21 diapositivas, QA PASS, cero findings y 234 caracteres como máximo por lámina.
Los 44 bullets no contienen entradas vacías ni fragmentos solo numéricos; el
mayor tiene 67 caracteres. El texto desarrolla tasas, diferencia absoluta y
relativa, daños, comparabilidad y decisión. Las capturas de las láminas 1–3
mostraron jerarquía clara; en la lámina densa 3 los numeradores permanecen junto
al denominador y el texto de dos líneas sigue dentro de una sola viñeta.
Esta inspección visual acotada no certifica todas las dimensiones de pantalla.

Artefactos locales auténticos: `.tmp/slide-generation-deployed/academy-iteration.html`,
`academy-iteration-spec.json`, `academy-iteration-summary.json` y
`academy-iteration-audit.json`, `academy-dense-slide-03.jpg`. La comparación de dos decks finales lado a lado
queda bloqueada hasta restablecer el saldo y completar Hub; no se sustituye su
resultado por una maqueta ni por el deck histórico rechazado.

La auditoría motivó una corrección adicional del orquestador: una solicitud de
iteración exige que la síntesis aplique todas las diapositivas; recuperar el
deck anterior ya no se comunica como éxito. El fallo sucede antes de preparar
visuales o persistir, y conserva el resultado previo. Esto no modifica el QA.
La prueba de regresión comprueba el rechazo, la ausencia de preparación posterior
y la identidad intacta del deck. Esta corrección y la propagación de saldo
agotado están pendientes de su despliegue final.
La suite final de Remotion/Slides pasó 269 pruebas y lint conserva cero errores
y ninguna diferencia con baseline. Documentación y OpenSpec se validaron después
de archivar la implementación; la tarea de comparación permanece sin marcar.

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
