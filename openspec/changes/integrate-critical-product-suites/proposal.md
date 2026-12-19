# Integrar las suites críticas de producto en las compuertas

## Problema

TD-31 identifica cuatro suites completas de web ausentes de `verify` y,
por extensión, de `verify:pr` y CI. Las pruebas de seguridad y cobertura
adicional cubren parte de esos flujos, pero no sustituyen las suites completas.

## Alcance

- Medir por separado Auth Bridge, curación, generación de materiales y publicación.
- Restaurar las fixtures desalineadas con los contratos de las rutas vigentes.
- Ejecutar las cuatro suites completas desde `verify` y probar que el arnés
  detecta la retirada de cualquiera de ellas.
- Conservar las compuertas existentes, la evidencia SQL aislada y el registro TD-31.

La autorización amplía el alcance de la auditoría de impartición a esta unidad
global de pruebas. No modifica contratos de producción ni ejecuta servicios reales.
