# Lectura ligera de entradas en el job de impartición

## Problema

Antes de generar cada sesión, `executeDeliveryRun` comprueba que las entradas del
curso no cambiaron desde la reserva. Para eso hace dos lecturas completas por sesión:

1. `readDeliveryContext`: artefacto, `syllabus`, `instructional_plans`,
   `materials select("*")`, `curation`, `curation_rows select("*")`, la política de
   fuentes y, con fuentes documentales, la RPC `read_course_source_delivery_evidence`.
2. `readDeliveryWorkspace`: el documento completo del agregado (hasta 8 MiB).

El job no usa la mayor parte de lo que lee:

| Dato leído | Uso en el job |
| --- | --- |
| `materials select("*")` | Ninguno; solo lo usan la aprobación y `deliveryReadiness` |
| Estado de `curation` e `instructional_plans.state` | Ninguno |
| `instructional_plans.lesson_plans` | Solo su huella, y solo en `MATERIALS` |
| `curation_rows` y la evidencia documental | Huella y fuentes de la sesión, solo en `MATERIALS`; en `PLAN` solo alimentan nombres legibles de fuentes que el modelo no recibió |
| Documento completo del workspace | Igual al que el propio job confirmó en la sesión anterior; solo hace falta comprobar que la revisión no cambió |

Con 24 sesiones esto supone 24 lecturas del documento y 24 lecturas del paquete de
materiales por ejecución, que se repiten en cada redespacho. Es el punto 3 del
análisis del flujo síncrono. No hay medición de producción: el coste es estructural
y crece con el tamaño del documento, los materiales y las fuentes.

## Alcance

- Una lectura de entradas del job, por operación, que devuelva solo lo que el job
  consume y calcule las huellas con la misma función que `readDeliveryContext`:
  - `PLAN`: comprobación del artefacto en la organización y `syllabus.modules`.
  - `MATERIALS`: lo anterior más `lesson_plans` y las fuentes, con la misma
    selección y huella actuales.
  - Nunca `materials`, ni estados de etapa, ni `idea_central`.
- Leer el documento completo una vez por invocación. En las sesiones siguientes,
  comprobar solo la revisión (`readDeliveryRevision`) y partir del documento
  confirmado en memoria.
- Registrar la duración de la lectura por sesión para poder medir antes y después.

## No objetivos

- No cambiar la definición de ninguna huella (`syllabusHash`, `nexusHash`,
  `sourcesHash`) ni las comparaciones que provocan `INPUT_CHANGED`.
- No cambiar `readDeliveryContext`, el snapshot de la UI, la aprobación ni
  `deliveryReadiness`. Siguen leyendo el contexto completo.
- No cambiar `prepareCourseGeneration`, la atestación de fuentes ni las RPC de commit.
- No crear migraciones ni RPC nuevas. No cambiar contratos HTTP ni permisos.
- No reducir `curation_rows select("*")` en `MATERIALS`: la huella de fuentes depende
  de las filas completas y cambiarla invalidaría aprobaciones vigentes.
- No prometer una mejora cuantificada en producción.

## Dominios y efectos

- `course-delivery`: `delivery-repository.ts` (lectura nueva y extracción de lectores
  compartidos), `delivery-generation.ts` (bucle del job) y `delivery-readiness.ts`
  (tipos de las funciones de huella de entrada).
- Sin efectos externos: no cambia ninguna llamada a proveedores, Academy, Hub ni la
  publicación.
