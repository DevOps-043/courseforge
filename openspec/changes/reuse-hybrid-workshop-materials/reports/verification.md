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

## Recuperación histórica · 12 dic 2026

- `npm run verify:pr`: compuerta completa aprobada, 124 pruebas de impartición,
  tipos web, lint con cero errores y cero diferencias frente al baseline,
  arnés, documentación, OpenSpec y las suites restantes del producto.
- Cuatro regresiones nuevas: historial filtrado por artefacto y tenant;
  previsualización sin escrituras; recuperación ligada al hash consultado;
  rechazo de temario/revisión/aprobaciones incoherentes; dependencias de fuentes
  pendientes; permiso de revisor, respuesta tardía y proyección sin soluciones.
- Componente real en navegador local con transporte simulado: recuperación
  deshabilitada hasta confirmar, plan de Academy distinto explícito, error de
  conflicto recuperable y retiro del control al cambiar de rol. No se probó
  todavía esta recuperación contra Next/PostgREST desplegado.

Con autorización operativa del usuario, se guardó revisión 13 del taller real:
se retiró únicamente el tramo curricular QA y el recorrido volvió a 45 minutos
Academy + 90 Hub. Se comparó el material de la sesión principal antes/después y
permaneció idéntico. No se eliminó el historial ni se modificó el aula anterior.
En Academy, AlexEM ve la revisión 1 aprobada y el formulario para programar otra
edición de la misma plantilla, conservando la sesión histórica.

Se ejecutó «Volver a validar» en 2.1, 3.1 y 4.1 sin generar ni consumir iteraciones.
Las tres conservan el rechazo por distribución. La recuperación histórica de
Hub y la reconciliación del plan asíncrono no se declaran aplicadas: el historial
solo conserva la huella de este último. No se sustituyeron hashes ni se forzó QA.
No hubo publicación de curso, SQL remoto, instalador ni cambios de Zoom.
