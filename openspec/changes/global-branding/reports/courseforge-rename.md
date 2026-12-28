# Nombre SofLIA CourseForge

Fecha: 2026-12-28.

Se cambia `APP_CONFIG.name` de SofLIA Architect a SofLIA CourseForge en
[la configuración pública](../../../../apps/web/src/config/app.ts). La metadata
raíz y el lateral compartido consumen ese campo. Se conserva el nombre corto
SofLIA. No requiere migración de datos ni cambia los contratos técnicos.

Validación local:

- `npm run test:branding`: 5 pruebas aprobadas, 0 fallos.
- `npm run typecheck`: aprobado.
- `npm run verify:pr`: adaptadores, arnés, enlaces y OpenSpec aprobados
  (108 elementos). La etapa `test:harness` detectó un fallo en
  «el comando de build captura el manifiesto junto al resolver incluso desde
  otro cwd», de `scripts/capture-background-deployment.test.mjs`, fuera de los
  archivos modificados: `ENOENT` al leer el manifiesto temporal
  `background-deployment.generated.json`. Resultado del arnés: 43 aprobadas,
  1 fallida y 1 omitida. La compuerta completa no se acredita como aprobada.
- `git diff --check`: aprobado.

La documentación canónica de marca y su escenario OpenSpec se actualizan junto
con la configuración. No se realizó revisión visual ni despliegue. La marca se
incorpora al próximo build; el contenido histórico conserva sus textos.

Se preservan los cambios previos de `package.json`, las migraciones y los cambios
OpenSpec ajenos. No se crean commits ni se modifica el repositorio Hub.

## Identidad del asistente y flujo síncrono

Revisión adicional del 2026-12-28. Los botones, avisos y confirmación del editor
de agenda ya usan SofLIA. En el dominio `course-delivery` solo quedaban dos
nombres de pruebas con LIA; se corrigen junto con el título y el botón descritos
en la guía operativa. No se encontró Sofía ni Sofia en el código activo revisado
de este dominio.

`APP_CONFIG.assistant.name` se cambia de Lia a SofLIA. Es configuración compartida:
su efecto alcanza el contexto predeterminado del asistente de toda la aplicación,
no solo la agenda. `assistant.displayName` ya era SofLIA. Se actualiza también el
comentario del contexto, la documentación de marca y el escenario OpenSpec.
Las rutas `/api/lia`, identificadores y contenido histórico permanecen compatibles.
Los prompts personalizados guardados no se reescriben.

Validación ejecutada después del cambio:

- `npm run test:course-delivery`: 359 pruebas aprobadas, 0 fallos.
- `npm run test:branding`: 5 pruebas aprobadas, 0 fallos.
- `npm run typecheck`: aprobado.
- Comprobación del contexto compilado: contiene `Eres SofLIA,`.
- Búsqueda de nombres antiguos en `course-delivery` y la guía operativa: sin coincidencias.
- `npm run verify:pr`: adaptadores, arnés, enlaces (786 documentos) y OpenSpec
  (108 elementos) aprobados. Se reproduce el fallo del manifiesto temporal en
  `test:harness` descrito arriba; no se acredita la compuerta completa.

No se realizó revisión visual, generación con proveedores reales ni despliegue.
