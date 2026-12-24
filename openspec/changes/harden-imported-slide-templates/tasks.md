## Implementación

- [x] Diagnosticar la plantilla del equipo (preparación, campos, fidelidad) y versionarla como fixture.
- [x] Corregir la referencia de la smoke de fidelidad para decks que apilan diapositivas.
- [x] Añadir propósitos semánticos al contrato, inferirlos al analizar y editarlos en el diálogo.
- [x] Seleccionar diseños por propósito con coincidencia exacta de campos.
- [x] Paginar de forma determinista el contenido que excede la plantilla.
- [x] Ajustar con IA lo que no cabe, en Academy (síntesis) y en el Hub (segundo plano).
- [x] Hacer que el QA de densidad use la capacidad de la plantilla importada.
- [x] Admitir fuentes incrustadas en la CSP del deck de sesión.
- [x] Incluir las pruebas de bases y selección en `test:coverage-gaps`.
- [x] Añadir pruebas de propósitos, selección, paginación, ajuste con IA, QA y flujo del Hub.
- [x] Actualizar la documentación de arquitectura y operación.
- [x] Importar «SofLIA en vivo» en la organización: subtítulo de Apertura y máximos de la ficha.
- [ ] Generar con proveedor real un deck de Academy y uno de sesión con la plantilla y revisar vista previa y descarga.

## Correcciones autorizadas de la auditoría

- [x] Exigir revisión de respaldo posterior al ajuste y rechazar cifras nuevas.
- [x] Añadir regresiones de rechazo, citas incompletas, auditor ausente y contenido inventado.
- [x] Completar verify:pr y repetir la smoke de fidelidad.


## Corrección local de slots tras la prueba desplegada

- [x] Admitir mapas parciales de slots conocidos y conservar el esquema de cada slot.
- [x] Probar compilación Academy/Hub de importadas sin imágenes, con QA vigente y rechazo de slots inválidos.
