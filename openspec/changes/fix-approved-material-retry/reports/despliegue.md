# Integración y despliegue autorizados

10 de diciembre de 2026. El usuario autorizó integrar y desplegar Academy y
Architect, incluidas sus migraciones. Este informe amplía la evidencia local;
las menciones de «sin despliegue» en el informe anterior describen aquella fase.

Se integra `a11639ae` sobre `e754b586`, sin conflictos de código. Se repitió
`npm run verify:pr`: aprobado, incluidos lint, tipos, grafo sin ciclos, permisos,
guardia de migraciones y 119 pruebas de impartición. No se generó contenido con
proveedores reales ni se reservaron reintentos sobre lecciones reales.

La migración `20261210010000` se aplicó en SofLIA Engine mediante SQL Editor,
en transacción con `lock_timeout=5s` y `statement_timeout=60s`. Antes: tablas y
firma existentes, cero lecciones en generación, versión no aplicada. Después:
registro de migración presente, anon sin EXECUTE y service_role con EXECUTE.
Se registró el SQL exacto en `supabase_migrations.schema_migrations`.
El DDL reemplaza funciones; no ejecuta reservas ni cambia materiales históricos.

Sitio objetivo: `soflia-coursegen`, producción desde `main`. Su despliegue previo
era `6b19f2acb4b8071f7d98fa52`, commit `e754b586`. Netlify confirmó `ready` y
publicación del deploy `6b1b096334a2f708c128d8af`, commit completo
`e09fb2b19c4441c016d3e4b190eed8e6517d53df`, el 10 de diciembre a las
20:21:08 UTC (14:21:08 CDMX). `getSite` confirmó ese mismo deploy como publicado;
GET de https://soflia-coursegen.netlify.app/login devolvió HTTP 200.

La actualización final de este informe es exclusivamente documental y se sube
con `[skip netlify]`; no sustituye el commit de código ya publicado.

Recuperación: volver al despliegue anterior si falla la aplicación, conservar los
datos y el registro de migración. Restaurar funciones antiguas no devuelve QA que
una corrección posterior retire: esa lección requiere nueva revisión. El piloto
real de corrección y aprobación continúa pendiente; la salud del despliegue no
acredita generación ni QA de un curso completo.
