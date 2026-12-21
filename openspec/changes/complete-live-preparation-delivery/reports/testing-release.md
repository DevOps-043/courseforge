# Candidato coordinado para pruebas

Fecha: 2026-11-05. Rama: codex/complete-synchronous-system. Estado: código publicado en los tres repositorios, verificación de producto aprobada e instalador Windows de pruebas verificado; despliegue web y piloto real pendientes.

Learning y Hub ya tienen la rama remota publicada. Learning aprobó nuevamente 171 pruebas en 27 archivos. Hub aprobó build:app y el smoke nativo del programa (vídeo estable, audioTransport, audioMix, cameraOverlay, sceneRecovery y receptorAislado). Hub construyó el instalador local 0.9.9-sync.20261105 desde 5a0e75d2, sin firma embebida, publicación ni feed de actualización. Se verificaron versión, entradas, 43 dependencias, ausencia de instrucciones de desarrollo/archivos de entorno, contexto runtime y Python/ambos sidecars. Su tamaño es 597809249 bytes y SHA-256 a3cdd61d81407b8cb92fe124fa5246ac0709368328cbcb53e358792f66cdb187; evidencia en openspec/changes/complete-synchronous-system/reports/windows-testing-package.json del repositorio Hub. No se ejecutó el instalador ni se acredita una instalación real.

Engine incorporó origin/staging 37dcf7dc con merge 797a66c7, conservando los siete commits ajenos nuevos. La corrección del grafo retiró los once ciclos sin excluir fuentes del análisis. Después de la integración aprobaron 358 pruebas HyperFrames, npm run verify completo (297 pruebas, tipos/lint y cero ciclos; código 0) y verify:harness separado (código 0, 20 pruebas). La compilación del worker y 181 regresiones dirigidas habían aprobado antes del merge; consultar la [evidencia del ajuste de imports](../../remove-composition-import-cycles/reports/verification.md).

La guía de recorrido y orden de publicación está en docs/operations/synchronous-testing-release.md del repositorio Hub. Publicar Learning primero, luego Engine/Hub. El diagnóstico de configuración usa nombres y booleanos; no compartir valores de secretos en evidencia. Engine se habilita globalmente mediante SYNCHRONOUS_COURSES_ENABLED y conserva permisos de curso; el valor debe configurarse en el entorno administrado para probar el flujo, no por editar archivos locales versionados.

El usuario confirmó que no había filas en la consulta del historial de 20261026160000; la reparación acotada está preparada y pasó dieciséis pruebas SQL locales. Su ejecución/fila final sigue pendiente de confirmación. No repetir la migración de negocio ni hacer db push general para resolver ese pendiente.

El navegador está deshabilitado en esta sesión y no hay conexión Netlify ni CLI autenticada disponible. La publicación Git no acredita una URL de deploy, variables administradas, worker remoto vivo, cuenta Zoom ni una llamada real. No se presentan como completados. No se ha fusionado main ni se ha alterado un sitio productivo.

## Publicación de la rama de pruebas

Continuación del 2026-11-05: el usuario habilitó el navegador e inició sesión en Netlify. Learning completó el deploy 6aed311b87cd372cd48e585c desde 5ffa4092 en contexto branch-deploy, mediante bash scripts/netlify-build.sh. Su URL comprobada en el panel y abierta en navegador es https://codex-complete-synchronous-system--soflia-learning.netlify.app; el permalink es https://6aed311b87cd372cd48e585c--soflia-learning.netlify.app. Se publicaron catorce funciones y una edge function; duración total 4m 39s. Esto acredita despliegue y portada, no sesión académica ni grabación.

En soflia-coursegen se agregó codex/complete-synchronous-system a branch deploys, conservando staging y main como producción. SYNCHRONOUS_COURSES_ENABLED ya vale true en el contexto branch-deploy; no se cambió. SOFLIA_API_URL recibió un override exclusivo para codex/complete-synchronous-system hacia la URL QA de Learning; los cinco contextos previos conservan https://soflia.ai. Se verificó el guardado de seis valores en cinco contextos y una rama; no se leyeron ni cambiaron claves privadas.

Este commit inicia el build Git de Engine. Su deploy, URL final y acceso funcional se registrarán tras comprobar el resultado. El registro de historial de la migración manual y el piloto siguen abiertos.

La inspección del panel detectó una actualización posterior de staging hasta a7da3c51: treinta y cinco commits de autoridad/tenancy y sus verificaciones. Se integran antes de seleccionar el candidato final. Los trece conflictos de los cambios paralelos del compositor adoptan los contratos canónicos de staging; se conserva el soporte CommonJS del lint y la fachada de tipo HTTP, y se retiran tres módulos internos propios que quedaron sustituidos. No se modifican permisos para resolver conflictos. Verificación posterior y nuevo deploy pendientes; el primer deploy dcfae647 todavía no es el candidato final.

El 2026-11-07 el merge f35fef29 pasó npm run verify:pr con las dependencias del lockfile. Lint quedó en cero diferencias de baseline. El grafo registró 2321 módulos, cero ciclos y cero referencias sin resolver. Las 25 pruebas de entrega y la suite de autorización de 657 pruebas aprobaron. En HyperFrames pasaron 328 de 329 pruebas en el intento completo. La prueba restante de revocación y revisiones vencidas, interrumpida por la espera del equipo, pasó en ejecución dirigida con el lockfile. Este commit documental activa el deploy de la revisión integrada.

Netlify confirmó el deploy c88078d4 de Engine QA el 2026-11-07. Publicó 28 funciones, una función edge y las reglas de redirección y cabeceras. La entrega de una preparación con cuenta autorizada queda para el piloto. [Engine QA](https://codex-complete-synchronous-system--soflia-coursegen.netlify.app) · [Evidencia del deploy](https://app.netlify.com/projects/soflia-coursegen/deploys/6aef49cb63a3e86c72c0eceb).

## Continuidad de Hub · 2026-12-21

Las cinco pruebas de delivery-generation.test.ts pasaron localmente. Cubren reanudación, corrección editorial híbrida, respaldo, continuación por tiempo y pérdida de reserva al cancelar. Se simulan el proveedor y la persistencia.

El conjunto de impartición pasó las 220 pruebas, incluida la exclusión de fallos previos en la continuación firmada. Typecheck y lint pasaron sin nuevas advertencias. Se verificaron enlaces y OpenSpec.

La sesión siguiente quedó en cola y una reserva posterior no inició el intento. Se añadió el despacho remoto salvo en desarrollo explícito y la recuperación de reservas vencidas. Pasaron las 221 pruebas de impartición, con entornos simulados de desarrollo y sin indicadores, además de la comprobación de tipos y lint sin diferencias.
