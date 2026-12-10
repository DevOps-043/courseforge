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
era `6b19f2acb4b8071f7d98fa52`, commit `e754b586`. La promoción y su estado final se
registrarán después de la confirmación de Netlify.

Recuperación: volver al despliegue anterior si falla la aplicación, conservar los
datos y el registro de migración. Restaurar funciones antiguas no devuelve QA que
una corrección posterior retire: esa lección requiere nueva revisión. El piloto
real de corrección y aprobación continúa pendiente; la salud del despliegue no
acredita generación ni QA de un curso completo.
