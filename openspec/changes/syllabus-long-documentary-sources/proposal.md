## Why
Un curso cuyas fuentes READY suman más de 120,000 unidades genera Base con la lectura por lotes, pero Temario falla siempre. Rechaza con «Las fuentes exceden el presupuesto de generación» y queda en STEP_ESCALATED. Cada reintento consume una de las cinco iteraciones y, al agotarlas, el temario queda bloqueado. El paso 5 del [plan de fuentes largas](../course-owned-document-sources/long-source-plan.md) dejó pendiente este caso.

## What Changes
- Temario con fuentes largas reutiliza las citas literales confirmadas por la lectura completa de Base para la revisión vigente. Las revalida contra el texto actual antes de registrar el snapshot.
- La migración aditiva `20261228130000_syllabus_documentary_evidence.sql` añade la RPC de backend `read_course_source_syllabus_evidence`. Además, el snapshot de SYLLABUS registra el manifiesto completo, como Base.
- `POST /api/syllabus` comprueba las fuentes antes de reservar la iteración y devuelve 409/413 con el motivo en lugar de un 500 genérico.

## Capabilities
### New Capabilities
- `syllabus-long-documentary-sources`: Temario sobre conjuntos documentales que superan el contexto directo.

## Impact
Servicio `course-source-generation.service.ts`, `course-source-base-batches.ts` (exporta `evidenceFromFindings`), POST de `/api/syllabus` y una migración aditiva. No cambian el worker, la UI, el flujo WEB_ONLY ni el histórico. Plan instruccional mantiene el mismo límite de 120,000 y queda como hallazgo para otro cambio.
