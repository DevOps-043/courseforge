# TD-33 — muestra real de telemetría de impartición

- **Fecha:** 2026-12-21. Evento observado: `2026-12-21T18:40:05.846Z`.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`,
  [deploy publicado](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
- **Pasos:** abrir Functions → `course-delivery-background` en el panel
  autenticado de Netlify; leer el log en modo `Real-time`; seleccionar las líneas
  con `event = prompt_medido` y `component = imparticion.generacion`; calcular por
  operación sobre esa muestra visible. No se inició ninguna generación para medir.
- **Esperado:** eventos por AGENDA, PLAN y MATERIALS con `characters`, `sections`
  y `limit`; p50, p95, máximo y sección dominante sobre una ventana representativa.
- **Observado literal:** un evento de MATERIALS, `characters = 149078`,
  `limit = 400000`, `sections.context.sources = 100886`. La UI solo ofrecía
  `Real-time` deshabilitado; no se obtuvo una exportación histórica de 1–2 semanas.
  [Log inspeccionado](https://app.netlify.com/projects/soflia-coursegen/functions/course-delivery-background).

| Operación | Eventos capturados | p50 | p95 | Máximo | Sección dominante |
|---|---:|---:|---:|---:|---|
| AGENDA | 0 | No calculable | No calculable | No calculable | No calculable |
| PLAN | 0 | No calculable | No calculable | No calculable | No calculable |
| MATERIALS | 1 | 149078 | 149078 | 149078 | `context.sources`: 100886 |

Se usó rango más próximo: ordenar caracteres y elegir el elemento de índice
`ceil(n × p) − 1`. La sección dominante es la de mayor suma de caracteres en
los eventos de la operación. Con un evento, ambos percentiles equivalen a ese
valor; no estiman la distribución real. Cero capturados no significa cero
generaciones en el ambiente.

Proyección del evento sin identificadores de usuario, curso o ejecución:

```json
{
  "timestamp": "2026-12-21T18:40:05.846Z",
  "component": "imparticion.generacion",
  "event": "prompt_medido",
  "operation": "MATERIALS",
  "limit": 400000,
  "characters": 149078,
  "sections": {
    "instruction": 4474,
    "context.course": 36,
    "context.config": 105,
    "context.curriculum": 6383,
    "context.hybridRoute": 1332,
    "context.agenda": 11206,
    "context.session": 2935,
    "context.plan": 12456,
    "context.sources": 100886,
    "protectedRules": 1299,
    "sourceRules": 566,
    "practiceRules": 211,
    "documentRules": 167,
    "correction": 0,
    "slideRules": 112,
    "sessionRules": 278,
    "quizRules": 117,
    "outputContract": 6270
  }
}
```

- **Veredicto de TD-33:** **No ejecutado** para la aceptación completa y la
  calibración: muestra insuficiente; captura y cálculo anteriores sí ejecutados.
  La instrumentación de MATERIALS está observada en ambiente. No se acepta
  AGENDA/PLAN ni la ausencia de rechazos de cursos legítimos por este único evento.
- **Siguiente paso:** reunir 1–2 semanas de eventos para las tres operaciones,
  con ventana y cobertura explícitas. `DELIVERY_LIMITS.promptCharacters` conserva
  400.000. TD-33 no pasa a «verificado en ambiente».

## Continuación — muestra PLAN y consolidado capturado

Fecha: 2026-12-21; mismo commit desplegado `5d306333`. Después del postflight
se capturó el evento `2026-12-21T20:03:02.743Z`, operación PLAN, del run QA
`065080cc-11cb-4445-9c8d-6a1ecafd3301`, usado para verificar H-04.
En el panel de la función el botón `Real-time. Open menu` permanece deshabilitado:
no se obtuvo una ventana histórica completa.

Proyección literal del evento sin IDs:

```json
{
  "timestamp": "2026-12-21T20:03:02.743Z",
  "level": "info",
  "component": "imparticion.generacion",
  "event": "prompt_medido",
  "operation": "PLAN",
  "limit": 400000,
  "characters": 93109,
  "sections": {
    "instruction": 4223,
    "context.course": 82,
    "context.config": 102,
    "context.curriculum": 8173,
    "context.hybridRoute": 381,
    "context.agenda": 6428,
    "context.session": 6426,
    "context.plan": 0,
    "context.sources": 63096,
    "protectedRules": 0,
    "sourceRules": 387,
    "planRequirements": 2028,
    "correction": 0,
    "outputContract": 1621
  }
}
```

Consolidado de los **dos eventos capturados**, a las 18:40:05.846Z y 20:03:02.743Z
del 21 de diciembre. No es una extracción completa de ese intervalo; no se
asume ausencia de otros eventos. Se conserva el método de percentil declarado:

| Operación | n capturado | p50 | p95 | Máximo | Sección dominante |
|---|---:|---:|---:|---:|---|
| AGENDA | 0 | No calculable | No calculable | No calculable | No calculable |
| PLAN | 1 | 93109 | 93109 | 93109 | `context.sources`: 63096 |
| MATERIALS | 1 | 149078 | 149078 | 149078 | `context.sources`: 100886 |

Para PLAN se observaron también `respaldo_iniciado` a las 20:04:04.935Z y
`unidad_guardada` a las 20:04:05.108Z. No se presenta su guardado como aprobación
de calidad ni se omite el uso del respaldo. El run terminó y cambió la revisión,
lo que sí permite verificar el sondeo de H-04.

**Veredicto actualizado:** instrumentación PLAN/MATERIALS observada, pero
**No ejecutado** para la aceptación completa y calibración de TD-33. AGENDA,
cobertura sistemática de 1–2 semanas y ausencia de falsos rechazos legítimos
siguen pendientes. No se modificó `DELIVERY_LIMITS.promptCharacters`.
