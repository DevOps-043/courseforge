# H-04 — observación desplegada del sondeo ligero

- **Fecha:** 2026-12-21.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`,
  [deploy](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
- **Datos autorizados:** Pulsehub; el usuario indicó que el curso podía ser
  cualquiera. Se observó «Productividad y Gestión del Tiempo»,
  `8a400bd5-afda-4541-b742-0df2f5417823`, sin editarlo ni iniciar jobs.
- **Pasos:** abrir el curso desde el listado de Pulsehub; habilitar observación
  Network de DevTools mediante CDP; registrar solicitudes/respuestas y leer cuerpos
  con `Network.getResponseBody`. No se capturaron cookies ni cabeceras privadas.
- **Esperado:** `?view=progress` durante una ejecución, sin documento/configuración;
  recarga completa únicamente cuando cambia revisión o ejecución.
- **Observado:** el GET completo inicial fue HTTP 200 (`25056.180`). Se capturaron
  46 respuestas ligeras HTTP 200 en tres lecturas consecutivas: 2 + 19 + 25.
  Todas las inspeccionadas mantuvieron revisión 8 y la ejecución
  `70654818-0f08-4c66-ab00-442dd7e817b1`, `MATERIALS`, `RUNNING`,
  `expected_revision = 8`. No hubo otra respuesta GET completa entre ellas.
  Los lotes segundo y tercero no tuvieron paginación ni truncamiento de eventos.

| Evidencia | Valor observado |
|---|---|
| URL completa inicial | `/api/artifacts/8a400bd5-afda-4541-b742-0df2f5417823/delivery` |
| URL de sondeo | `/api/artifacts/8a400bd5-afda-4541-b742-0df2f5417823/delivery?view=progress` |
| Primera respuesta ligera | requestId de DevTools `25056.184`, HTTP 200 |
| Última del corte | requestId de DevTools `25056.256`, HTTP 200 |
| Claves superiores | `success`, `view`, `artifactId`, `revision`, `run`, `correlationId`, `requestId` |
| `view` | `progress` |
| Documento / configuración | ausentes en los cuerpos ligeros inspeccionados |
| Recargas completas con revisión/ejecución estables | 0 después de la carga inicial |

- **Veredicto:** **No ejecutado** para el escenario completo de aceptación.
  Sí se verificaron sondeo, forma ligera y ausencia de recargas con revisión
  estable. No se observó en este corte un cambio de revisión/ejecución: falta
  acreditar la recarga completa correspondiente. No se presenta la observación
  parcial como aceptación total.
- **Siguiente paso:** observar una confirmación real de revisión o un nuevo run
  en un curso QA y correlacionarla con el único GET completo necesario.

## Continuación — aceptación con cambio de revisión observado

Fecha: 2026-12-21. Commit desplegado `5d306333`.
El SELECT de runs QUEUED/RUNNING de Pulsehub y Soflia devolvió
`0 rows`, `Success. No rows returned`. Para ejecutar la prueba se inició una
única generación PLAN de una sesión en el curso QA de Pulsehub
`8d35b434-2115-4b08-8b12-ad684789942c`. No se alteraron modelo, límites o flags,
ni se reanudó la ejecución con TIMEOUT del otro curso.

- **Inicio:** POST `/api/artifacts/8d35b434-2115-4b08-8b12-ad684789942c/delivery`
  HTTP 202; run `065080cc-11cb-4445-9c8d-6a1ecafd3301`, operación PLAN.
- **Pasos:** abrir una segunda pestaña observadora del mismo curso; habilitar
  Network y conservar su cursor; no interactuar ni refrescar el observador
  mientras el plan se genera; inspeccionar los cuerpos de cada respuesta.
- **Esperado:** sondeo ligero sin documento/configuración, sin GET completo
  mientras la revisión permanezca estable, y recarga al confirmar una revisión.

**Observado en el observador, sin truncamiento ni páginas pendientes:**

| Secuencia DevTools / requestId | HTTP | Vista | Revisión | Estado del mismo run |
|---|---:|---|---:|---|
| 31–121 / `23840.167`–`23840.182` | 200 | progress, 16 respuestas | 7 | RUNNING |
| 127 / `23840.183` | 200 | progress | 8 | COMPLETED |
| 133 / `23840.184` | 200 | GET completo | 8 | COMPLETED |

Los 17 cuerpos ligeros inspeccionados no tienen propiedades `document` ni
`config`; el GET completo sí las contiene. Entre las 16 respuestas con revisión
7 no hubo GET completo. Tras el primer progreso de revisión 8 hubo uno solo,
sin refresco manual o cambio de foco provocado en el observador.

Una respuesta ligera anterior (`23840.166`, secuencia 25, HTTP 200) no tenía
cuerpo disponible en DevTools (`No resource with given identifier found`);
se excluye de las afirmaciones de forma y revisión. No se inventó su contenido.

La UI acabó mostrando el plan de una sesión con siete bloques y `Generado`.
Se dejó pendiente su revisión y aprobación; generar no equivale a aprobar.

**Veredicto actualizado: Aceptado** para el escenario de H-04 con confirmación
real de revisión. La evidencia anterior del curso de Productividad se conserva
como primer corte parcial. No acredita todos los casos de carreras ni reemplaza
las pruebas locales del hook.
