# Comprobación previa de validación desplegada

La validación del caso denso en el ambiente desplegado queda pendiente de
publicar las correcciones.

La API de Netlify devolvió HTTP 200 para el sitio `soflia-coursegen`.
El despliegue publicado `6b2a9718ca13a0f5c1d41816` figura `ready`
con commit `663ffd2adee9a6676cfc97ebe5554dfc82ffc6ea`.
Ese commit coincide con la base del checkout actual. La consolidación,
el contrato estricto de materiales síncronos y el paginado v4 siguen
como modificaciones locales sin commit.

Las URLs de login de producción y staging respondieron HTTP 200.
Eso acredita disponibilidad HTTP. La ejecución de generación autenticada,
sus jobs, el esquema enviado por el worker y la inspección de las láminas
continúan pendientes.

- [Producción](https://soflia-coursegen.netlify.app/login)
- [Staging](https://staging--soflia-coursegen.netlify.app/login)
- [Despliegue publicado](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2a9718ca13a0f5c1d41816)

Se requiere autorización explícita de despliegue conforme a AGENTS.md
antes de publicar el cambio. La solicitud de validar el entorno autoriza
la prueba, pero no incluye por sí misma un cambio de versión desplegada.
