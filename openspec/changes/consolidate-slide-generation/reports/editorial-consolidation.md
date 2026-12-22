# Consolidación editorial tras el piloto de Áurea

## Diagnóstico contrastado

La captura proporcionada por el usuario muestra el mismo título y tres puntos
en el HTML y en el detalle textual: «Contenido base: comprobación individual en
Hub», precedencia del estudio en Nexus, duración de la evaluación y evidencia
de entrega. El renderer está representando fielmente una ficha instruccional;
no está desarrollando el tema a partir de sus insumos.

El historial confirma:

- `663ffd2a:apps/web/src/domains/course-delivery/services/delivery-deck.ts`
  copió títulos y puntos aprobados al spec, con paginación determinista.
- `9e7fa635` ya tenía esa misma decisión en la primera versión del adaptador.
- `592b5fea` trasladó ese planeamiento al orquestador común y mejoró la
  paginación; mantuvo el vaciado literal de la entrada síncrona.
- Academy dispone de `synthesizeDeckVisibleCopy`: recibe borrador y evidencia,
  genera copy educativo, repara respuestas y valida el texto antes del render.

Esto acredita la ausencia de la etapa editorial en la sesión. No acredita que
todo el sistema anterior tuviera mejor calidad visual. La prueba local anterior
usaba puntos ya redactados para el alumno, por lo que no cubría este defecto.

## Decisión y cambios

La generación de Materiales de sesión llama ahora al orquestador común con
contexto editorial público. Academy y sesión usan la misma función de síntesis
y el mismo QA. El adaptador nuevo solo selecciona los conceptos públicos y
reconcilia el texto final con los bloques, referencias y notas de su material.
Las notas no se envían al modelo; siguen reservadas en Materiales.

La síntesis sucede antes del respaldo documental y la aprobación. Leer,
producir o descargar contenido aprobado conserva el comportamiento
determinista. No se añadieron tablas, migraciones ni llamadas al modelo desde
las consultas o descargas. No se reescribieron datos del curso desplegado.

Se comparten reglas que distinguen insumos instruccionales de copy final.
QA rechaza los rótulos y frases de organización observados. El normalizador
ya no recorta texto ni descarta viñetas antes de pedir reparación. El plazo
del worker se transmite al sintetizador, conservando las reservas para
respaldo y guardado. Los fallos se someten a la recuperación existente.
Esta etapa añade coste y latencia de modelo en Materiales: usa lotes de hasta
cuatro láminas y reparación acotada por el mismo plazo. La prueba con proveedor
real debe medir esos tiempos además de revisar fidelidad y calidad visual.

## Verificación y límites

La regresión del caso denso simula OpenAI y comprueba el envío de conceptos,
la exclusión de notas y respuestas, el desarrollo de tasas/daños/decisión y la
producción posterior sin otra llamada al proveedor. No es una generación real.
Hay regresiones del fallback, plazo agotado, exceso de copy y cancelación
durante la síntesis, además de las pruebas existentes de recuperación.

La prueba desplegada y la comparación visual con proveedor real siguen
pendientes. La evidencia de producción anterior se conserva en
[validación desplegada](deployed-validation.md). Esta corrección editorial
no se presenta como ya desplegada ni como una certificación de calidad final.

Resultados ejecutados:

- `npm run typecheck`: código 0.
- `npm run test:course-delivery`: 229 pruebas, cero fallos; código 0.
- `npm run test:remotion --workspace=apps/web`: 244 pruebas, cero fallos;
  código 0. Las regresiones del copy usan proveedor simulado.
- `node scripts/test-session-decks.cjs`: código 0. Producción concurrente,
  recuperación, preview, descarga, acceso, integridad, aprobación y estados UI.
- Lint de la compuerta: cero errores; 544 warnings existentes, sin diferencias
  frente a la línea base.
- Documentación y OpenSpec: enlaces verificados y 97 elementos válidos.

La primera ejecución de `verify:pr` encontró `ENOENT` en la prueba de captura
del manifiesto bajo el directorio temporal `#!sandbox` de Windows. La prueba
aislada reproduce el fallo. La misma prueba con `TEMP` y `TMP` apuntando a
`.tmp/slide-copy-harness-temp` pasa las cuatro comprobaciones sin editar código.
Se detuvo la primera compuerta con código 1 y se volvió a ejecutar con esa
carpeta temporal. La segunda ejecución de `npm run verify:pr` terminó con
código 0 y «Compuerta completada». Incluyó las 229 pruebas de sesiones, los
contratos HTTP y los estados de revisión integrada e interfaz híbrida.
Los logs locales están en `.tmp/slide-copy-verify-pr-final.log`,
`.tmp/slide-copy-delivery-complete.log`, `.tmp/slide-copy-remotion-final.log`
y `.tmp/slide-copy-session-api.log` (evidencia temporal ignorada por Git).
