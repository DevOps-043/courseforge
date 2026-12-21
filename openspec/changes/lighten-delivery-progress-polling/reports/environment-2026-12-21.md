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
