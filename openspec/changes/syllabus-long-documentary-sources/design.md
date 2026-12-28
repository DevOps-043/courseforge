# Temario sobre la evidencia verificada de Base

## Diagnóstico
`prepareCourseGeneration` usa lotes solo en BASE. En SYLLABUS aplica `checkGenerationBudget` sobre todos los fragmentos READY y la RPC de snapshot limita SYLLABUS a 120,000. La ruta reserva la iteración antes de preparar las fuentes. Por eso el fallo determinista ocurre en el worker y consume la cuota.

## Decisión
Temario no repite la lectura completa. Cuando el texto READY supera `SOURCE_GENERATION_LIMITS.structureCharacters`:

1. `read_course_source_syllabus_evidence(p_artifact, p_organization)` devuelve `{revision, units, fragments, findings}`. `findings` contiene los hallazgos CONFIRMED de la ejecución de lotes más reciente (por `deadline`) de la revisión vigente, siempre que ninguno de sus lotes esté fuera de CONFIRMED o SPLIT. Si no existe, devuelve `null`. La RPC es `security definer`, solo para `service_role`, y comprueba curso y organización. No devuelve texto de fragmentos.
2. La aplicación exige que `revision` coincida con la política leída. `evidenceFromFindings` revalida cada cita contra el texto actual del fragmento y aplica el presupuesto por llamada de 120,000. Todo esto ocurre antes del snapshot.
3. El snapshot registra el manifiesto completo. La RPC cuenta las unidades UTF-16 de SYLLABUS como en BASE, con un tope de 1,200,000. `context.sources` contiene solo las citas, de modo que la auditoría de respaldo y el recibo usan la misma evidencia que el modelo.
4. `assertSyllabusSourcesReady` usa la misma RPC sin leer texto y se ejecuta en el POST antes de reservar. Rechaza con 409 si faltan fragmentos o falta evidencia de Base en conjuntos largos, y con 413 si hay más de 1000 fragmentos.

Las fuentes cortas, WEB_ONLY y el histórico no cambian ni consultan la RPC en la preparación.

## Límites
- La cobertura de Temario es la de los hallazgos que Base consideró relevantes para su propósito: hasta cuatro por lote, o menos en el plan ampliado. Si la última lectura completa corresponde a otro propósito de Base para la misma revisión, se usa esa.
- Plan instruccional conserva el contexto directo de 120,000.
- Los cursos que ya agotaron cinco iteraciones sin módulos no se recuperan automáticamente. Este cambio no modifica datos.

## Despliegue y reversión
Aplicar la migración antes de desplegar la aplicación. Sin la migración, la comprobación previa del POST responde 503 con el nombre de la migración pendiente para las políticas documentales, así que el orden es obligatorio. Para revertir la aplicación, basta desplegar la versión anterior: la RPC nueva queda sin uso. Para revertir el SQL:

```sql
-- Restaurar la definición de 20261110040000_align_base_source_snapshot_budget.sql
-- (volver a ejecutar su create or replace) y retirar la RPC nueva:
drop function if exists public.read_course_source_syllabus_evidence(uuid, uuid);
```

Los snapshots ya registrados se conservan.
