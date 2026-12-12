# Verificación local

- `npm run test:course-delivery` · 120 pruebas aprobadas. Incluye la
  reutilización de planes compatibles y la huella de Academy cuando el
  contenido de estudio coincide, la invalidación al cambiar ese contenido y
  dos entregas de la misma preparación a destinos distintos con Academy
  simulada.
- `npm run test:materials-generation -w apps/web` · 49 pruebas aprobadas de
  generación, recuperación y reintentos de materiales.

- `npm run verify:pr` · Compuerta completa aprobada, incluidos lint,
  comprobación de tipos y validación de OpenSpec.

Las pruebas usaron datos sintéticos y dobles de los servicios remotos.
