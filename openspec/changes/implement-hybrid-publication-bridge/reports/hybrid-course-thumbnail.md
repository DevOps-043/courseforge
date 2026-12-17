# Portadas de cursos híbridos

Architect reutiliza el bucket público de miniaturas. Genera un objeto por carga, con una ruta acotada por organización y artefacto. Acepta los formatos y el límite de 5 MiB del cargador y verifica en el servidor el origen, la ruta, el tamaño y el formato de la imagen antes de preparar el paquete v2.

Academy guarda la referencia en la columna existente `courses.thumbnail_url` dentro de la aprobación. El catálogo y el detalle del instructor ya consumen esa columna. Una portada pendiente de revisión no sustituye la vigente. Los paquetes históricos, revisiones sin portada y rechazos conservan el valor previo.

## Verificación local

- Architect: 147 pruebas de impartición aprobadas. La prueba de transferencia por HTTP local necesitó ejecutar el runner fuera del aislamiento. Pasaron también typecheck, ESLint focalizado y la validación estricta de OpenSpec.
- Academy: 61 pruebas dirigidas de recepción, contrato, decisión y panel. PostgreSQL embebido comprobó aprobación, reintento, preservación al omitir o rechazar y sustitución al aprobar otra portada. Pasó también ESLint focalizado.
- Se verificó la paridad del contrato entre repositorios. Chrome a 390 y 1100 px comprobó elección, vista previa, bloqueo durante la carga y retirada del borrador con una carga simulada.
- Queda pendiente el piloto con Storage real, usuarios autenticados y la migración aplicada en el entorno autorizado.

## Orden de despliegue

1. Aplicar en la instancia SOFIA Academy `20261217120000_hybrid_publication_thumbnail.sql`. Requiere las tablas del puente híbrido y la columna `courses.thumbnail_url`.
2. Desplegar el receptor actualizado de Academy y después Architect. El emisor negocia soporte cuando hay una portada. El receptor comprueba que la proyección esté habilitada antes de aceptar un paquete con portada.
3. En QA, publicar un taller con portada, abrir el detalle en Academy tras aprobar y repetir con una portada nueva. Comprobar que el reemplazo solo aparece después de la segunda aprobación.

La migración no reprocesa cursos. Para deshabilitar futuras proyecciones, retirar el trigger `hybrid_publication_thumbnail` de `public.hybrid_publication_decisions`. Conserva las portadas ya guardadas y el receptor rechazará nuevas entregas con portada mientras la proyección esté deshabilitada.
