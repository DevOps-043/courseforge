# Despliegue y validación del caso denso

## Despliegue autorizado en main

El usuario autorizó crear el commit y desplegar en main. El commit
`592b5fea5bb6ca760bef0c6f464d1c24e9e4c897` se publicó con
`git push origin main`. Netlify confirmó el despliegue
`6b2aba4dcc1b046bd28210c0` con estado `ready` y ese mismo commit como
`published_deploy`. La consulta incluyó el sitio y su lista de dos despliegues
recientes, y ambas respuestas coinciden.

- [Commit desplegado](https://github.com/DevOps-043/courseforge/commit/592b5fea5bb6ca760bef0c6f464d1c24e9e4c897)
- [Despliegue publicado](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2aba4dcc1b046bd28210c0)
- [Producción](https://soflia-coursegen.netlify.app/)

## Prueba funcional autenticada: validación parcial

Se creó el curso QA híbrido `56039dec-e651-476c-8aa7-91ccc73ff270`
en Pulsehub mediante Chrome. Se subió el dossier completo de Áurea y se
seleccionó «Solo mis archivos». Base y temario se generaron en producción.
La petición de un temario de una lección produjo cinco módulos y quince
lecciones. El intento de condensarlo manualmente fue rechazado por la revisión
de respaldo; se descartó esa edición y se conservó el temario generado.
Se guardó una agenda con las mismas quince lecciones compartidas por ambos
destinos. El plan de Hub terminó con dos bloques y conservó el caso de Áurea.

La primera generación de plan Academy fue rechazada por respaldo documental.
Los logs de `instructional-plan-background` mostraron `UNSUPPORTED_OUTPUT`
para este artefacto a las 18:49:43, 18:52:14 y 18:53:00 UTC del 22 de diciembre
de 2026, seguido de un error fatal de `CourseSourceError`.

En la observación posterior el curso ya estaba en Materiales. La UI mostraba
Academy con ocho lecciones generadas, cero errores y generación aún en curso;
Hub con cero sesiones guardadas y una con error. El diagnóstico de Hub era
«Comprobación de respaldo · UNSUPPORTED_OUTPUT: La revisión detectó contenido
sin respaldo suficiente en las fuentes», intento 1/4, sin reintento directo
habilitado. No se eludió este control. No hay todavía dos decks finales
desplegados que permitan confirmar la ausencia de viñetas partidas.

### Mensaje de Server Action comunicado por el usuario

El usuario reportó que la acción `403a1187e7035598dd4c9c300490fbebb20b3b009c`
no existía en el servidor. La documentación de Next.js describe este mensaje
como una referencia ausente en el build actual y señala la diferencia de
builds entre cliente y servidor como causa frecuente; no se confirmó aquí
la causa exacta de esa petición. Se ejecutó una recarga completa de Chrome
con `Ctrl+Shift+R`. Después, «Actualizar estado de impartición» respondió
con «Impartición consultada a las 2:43:06 p.m.», sin repetir ese mensaje en
esta comprobación. Esto acredita recuperación de la consulta, no una
corrección permanente ni éxito de las generaciones.

- [Curso QA](https://soflia-coursegen.netlify.app/pulsehub/admin/artifacts/56039dec-e651-476c-8aa7-91ccc73ff270)
- [Logs del plan Academy](https://app.netlify.com/projects/soflia-coursegen/functions/instructional-plan-background)
- [Diagnóstico oficial de Next.js](https://nextjs.org/docs/messages/failed-to-find-server-action)

## Historial de acceso anterior a la prueba autenticada

La primera navegación nativa alcanzó la portada con la opción de iniciar sesión.
El usuario inició sesión posteriormente y autorizó continuar en Pulsehub. Se
verificó la sesión de autoría en `/pulsehub/admin` y se abrió el formulario
de un curso QA híbrido con el caso de Áurea. No se guardó el formulario ni se
inició generación.

La herramienta volvió a detectar interacción manual sobre Chrome y rechazó
las acciones. Se abrió una ventana independiente de QA, que quedó minimizada.
La recuperación devolvió `window is minimized` y la activación devolvió
`user input was detected in this window`. El navegador conectado sigue sin
estar disponible en este chat. Se pidió dejar visible la ventana QA y un
periodo de control sin interacción simultánea para continuar.

La publicación de código queda comprobada. La generación del caso denso y la
inspección de las láminas en el ambiente desplegado siguen pendientes. Las
pruebas de OpenAI registradas en `verification.md` usan persistencia local.

## Observación anterior al despliegue

La API de Netlify devolvió HTTP 200 para el sitio `soflia-coursegen`.
El despliegue publicado `6b2a9718ca13a0f5c1d41816` figura `ready`
con commit `663ffd2adee9a6676cfc97ebe5554dfc82ffc6ea`.
Ese commit era la base del checkout antes de publicar las correcciones. La
consolidación, el contrato estricto y el paginado v4 estaban aún sin commit.

Las URLs de login de producción y staging respondieron HTTP 200.
Eso acredita disponibilidad HTTP. La ejecución de generación autenticada,
sus jobs, el esquema enviado por el worker y la inspección de las láminas
continúan pendientes.

- [Producción](https://soflia-coursegen.netlify.app/login)
- [Staging](https://staging--soflia-coursegen.netlify.app/login)
- [Despliegue publicado](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2a9718ca13a0f5c1d41816)

La autorización posterior permitió publicar las correcciones como se registra
al inicio de este informe.
