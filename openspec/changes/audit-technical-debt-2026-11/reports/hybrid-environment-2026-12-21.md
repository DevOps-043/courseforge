# Corte de QA del flujo híbrido en ambiente

Este informe conserva el corte inicial. La
[continuación tras las migraciones manuales](hybrid-postflight-continuation-2026-12-21.md)
actualiza el catálogo, acepta H-04 y registra las acciones posteriores autorizadas.

Fecha: 2026-12-21. Checkout principal `main`, inicialmente limpio.
Commit publicado comprobado en Netlify:
`5d3063334bd538cba56c9b388c1eb5c91169d5c1`, deploy
[`6b2970007c8fc93b87fce103`](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
Incluye los cuatro commits mínimos (ancestría Git con salida 0).

El usuario identificó Pulsehub y Soflia como organizaciones de pruebas y permitió
usar cualquier curso de Pulsehub. Se conservaron las ejecuciones y los contenidos
existentes. No se aplicó SQL de escritura, no se inspeccionaron secretos, no se
activaron flags y no hubo despliegue ni push.

## Resultado

| Prueba | Veredicto | Evidencia | Siguiente paso |
|---|---|---|---|
| H-09, snapshots | Aceptado | [Tres SELECT: 0, trigger O, false](../../release-finished-delivery-snapshots/reports/verification.md) | Conservar postflight; no inferir ahorro de disco |
| TD-32, aislamiento | Aceptado | [404 cruzados, 200 propios y logs](../../tenant-authorization-authority/reports/hybrid-context-environment-2026-12-21.md) | Mantener regresión; no equivale a cierre de TD-26 |
| TD-34, B-roll | No ejecutado | [Producción deshabilitada y falta de inspección temporal remota](../../optional-session-brolls/reports/environment-2026-12-21.md) | Curso QA apto, cargas, memoria y limpieza remotas |
| TD-28, concurrencia | No ejecutado | [Faltan objetos SQL; inventario QA con 0 filas incoherentes](../../atomic-publication-reservation/reports/environment-2026-12-21.md) | Resolver AMB-HYB-01 con autorización; después concurrencia |
| H-04, sondeo | No ejecutado (aceptación completa) | [46 respuestas ligeras 200, sin recargas durante revisión estable](../../lighten-delivery-progress-polling/reports/environment-2026-12-21.md) | Observar cambio de revisión/run y recarga correlacionada |
| TD-33, calibración | No ejecutado (aceptación completa) | [MATERIALS n=1; p50/p95/máximo 149078](hybrid-prompt-environment-2026-12-21.md) | Capturar AGENDA/PLAN y 1–2 semanas; conservar 400000 |
| Regresión híbrida | Falla (bloqueo operativo) | [Materiales en pausa por TIMEOUT; AMB-HYB-02](../../unify-workshop-authoring-form/reports/environment-2026-12-21.md) | Resolver ejecución con el responsable y repetir hasta aprobación |

La palabra «No ejecutado» en H-04/TD-33 se refiere a la aceptación completa;
los informes separan los pasos y mediciones efectivamente realizados. No se
presenta una prueba parcial como aceptada.

## Precondiciones y hallazgos

- **AMB-HYB-01:** faltan los objetos inspeccionados de las migraciones
  `20261221010000` y `20261221020000` en «SofLIA - Engine», proyecto
  `emsjctbdevufloxntjll`. El historial no devuelve ninguna de las tres versiones
  requeridas. H-09 acredita sus objetos y resultados, pero no fecha ni orden
  de aplicación. El responsable debe contrastar la conexión y coordinar las
  migraciones; esta tarea no autoriza aplicarlas.
- **AMB-HYB-02:** materiales del curso QA en pausa tras TIMEOUT de 180 s del
  proveedor; se conserva 1/4 sesiones. Bloquea aprobación y Producción. No se
  confirmó causa subyacente ni se atribuyó a una regresión del código.
- `publicationModeBlock`: **no ejecutado**, Publicar deshabilitado. No se invocó
  publicación con TD-28 ausente. El botón deshabilitado no sustituye ese diagnóstico.

## Validación documental y del arnés

Se ejecutaron `npm run docs:check`, `npm run openspec:validate` y
`npm run verify:harness` antes de preparar los commits de evidencia.

El primer `verify:harness` terminó con salida 1: 43 pruebas aprobadas, una
fallida y una omitida. Falló `el comando de build captura el manifiesto junto al
resolver incluso desde otro cwd` con `ENOENT` al leer el manifiesto en el temporal
virtualizado del sandbox. No se modificó producto, prueba ni aserción para omitirlo.

Se repitió la prueba dirigida con TEMP/TMP apuntando a
`D:/Pulse Hub/courseforge/.tmp/qa-hybrid-temp` únicamente en el proceso de prueba;
pasó 4/4, salida 0. Se relanzó el arnés completo con ese mismo temporal:
**salida 0, 44 pruebas aprobadas, 0 fallidas y 1 omitida** porque el entorno no
permite enlaces. Adaptadores (27), validación del arnés, enlaces y OpenSpec
(94/94) también aprobaron. El temporal permanece ignorado;
no se versiona ni se alteran variables persistentes del equipo.

La verificación local de documentación/arnés no acredita producto desplegado,
CI, memoria remota ni las pruebas de ambiente pendientes.

Comprobaciones finales antes de los commits:

| Comando | Salida | Resultado |
|---|---:|---|
| `npm run docs:check` | 0 | 633 documentos; enlaces locales verificados |
| `npm run openspec:validate` | 0 | 94 aprobados, 0 fallidos |
| `npm run verify:harness` con TEMP/TMP de prueba | 0 | 44 aprobadas, 0 fallas, 1 omitida |
| `git diff --check` | 0 | Sin errores de whitespace |
