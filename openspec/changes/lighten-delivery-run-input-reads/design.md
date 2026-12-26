# Diseño

## Evidencia primaria

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`, `executeDeliveryRun`:
  en cada unidad llama a `readDeliveryContext` y `readDeliveryWorkspace`. Compara
  `syllabusHash` siempre, y `nexusHash` y `sourcesHash` solo en `MATERIALS`. Después
  exige `workspace.revision === run.expected_revision` y clona `workspace.document`
  como base de la unidad.
- En el job, el contexto solo se consume como `context.lessons`, `context.modules`,
  `context.sources`, `context.syllabusHash`, `context.nexusHash` y `context.sourcesHash`
  (en `UnitStep`, `applyAgendaUnit`, `applyPlanUnit`, `applyMaterialsUnit` y
  `deliveryReadableNames`). El título del prompt sale de `run.snapshot.context.title`.
- `delivery-readiness.ts`: `sessionPlanInputHash` usa `context.syllabusHash`;
  `sessionMaterialInputHash` usa `context.sources` mediante `sessionSources`.
- `delivery-live-payload.ts`: `buildHybridSessionTemplate` recibe
  `Pick<DeliveryContext, "sources"> & Partial<Pick<DeliveryContext, "lessons">>`.
- `delivery-repository.ts`: `readDeliveryContext` calcula `syllabusHash` con
  `deliveryHash(modules)`, `nexusHash` con `deliveryHash(lesson_plans ?? null)` y
  `sourcesHash` con `deliveryHash(evidenciaDocumental || allSources)`. Comprueba el
  artefacto en la organización antes de leer tablas sin `organization_id` (TD-32).
  `readDeliveryRevision` ya lee revisión y modalidad sin transferir el documento.
- `commit_course_delivery_unit` y `commit_course_source_delivery_unit` guardan
  `p_document` sin transformarlo, exigen `revision = expected_revision` y la
  incrementan en uno junto con la ejecución.

## Diseño

### 1. Lectores compartidos

`readDeliveryContext` se divide internamente en lectores reutilizables, sin
cambiar su resultado:

- `assertDeliveryArtifact(admin, artifactId, organizationId)`: comprueba el artefacto
  en la organización y devuelve `idea_central`. Sigue siendo la primera lectura.
- `readDeliveryCurriculum`: `syllabus.modules` y `state`, y calcula `modules`,
  `lessons` y `syllabusHash`.
- `readDeliveryNexus`: `lesson_plans` y `state`, y calcula `nexusHash`.
- `readDeliverySources`: `curation` (id), `curation_rows select("*")`, la política y
  la evidencia documental. Calcula `allSources`, `sources` y `sourcesHash` con la
  lógica actual, sin cambios.

`readDeliveryContext` compone los cuatro y añade `materials select("*")` y el estado
de curación, en el mismo orden de autorización actual. Las huellas se calculan en un
único sitio, lo que evita que la lectura completa y la ligera diverjan.

Por decisión del supervisor sobre RA-01, esos tres primeros lectores no reciben
parámetros para variar columnas: siempre seleccionan `id,organization_id,idea_central`,
`modules,state` y `lesson_plans,state`, respectivamente. Los estados se obtienen
con `syllabus.data?.state` y `nexus.data?.state`, conservando el contrato inferido
de `DeliveryContext`, incluido `nexusState: any`. Esto no añade tablas por operación:
AGENDA y PLAN siguen sin consultar NEXUS, materiales ni curación.

### 2. Lectura de entradas del job

Nueva función `readDeliveryRunInputs(admin, artifactId, organizationId, operation)`.
Devuelve `DeliveryRunInputs`:

```ts
type DeliveryRunInputs = Pick<DeliveryContext,
  "modules" | "lessons" | "syllabusHash" | "sources"> & {
  nexusHash: string | null;
  sourcesHash: string | null;
};
```

`DeliveryContext` conserva `nexusHash` y `sourcesHash` como `string`; solo la lectura
del job admite `null`. En `MATERIALS`, `readDeliveryRunInputs` garantiza los dos como
`string`. Si por error llegara `null`, no coincidiría con la huella del snapshot y la
unidad fallaría como entrada cambiada: falla del lado seguro, sin generar.

| Operación | Lecturas | Campos |
| --- | --- | --- |
| `AGENDA` y `PLAN` | `assertDeliveryArtifact` y `readDeliveryCurriculum` | `modules`, `lessons` y `syllabusHash`; `nexusHash` y `sourcesHash` en `null`; `sources` vacío |
| `MATERIALS` | Las anteriores más `readDeliveryNexus` y `readDeliverySources` | Todos |

En `PLAN`, `sources` vacío solo afecta a `deliveryReadableNames`, que ya combina
`run.snapshot.context.sources` (o las fuentes documentales de `prepareCourseGeneration`,
que lo sustituyen). El modelo solo recibe esas fuentes, así que una fuente nueva leída
a mitad de la ejecución no puede aparecer en su salida. El resultado es equivalente.

Tipos:

- `UnitStep.context` pasa a ser `DeliveryRunInputs`.
- `sessionPlanInputHash` acepta `Pick<DeliveryContext, "syllabusHash">`.
- `sessionMaterialInputHash` acepta `Pick<DeliveryContext, "sources">`.

`DeliveryContext` y `DeliveryRunInputs` cumplen esos subconjuntos, así que los demás
llamadores no cambian.

### 3. Documento del workspace

Dentro de una invocación:

1. **Primera unidad:** `readDeliveryWorkspace` completo, como hoy. Se comprueba
   `revision === run.expected_revision`.
2. **Al confirmar una unidad:** el job conserva como documento vigente exactamente
   el objeto enviado a la RPC (`deliveryDocumentSchema.parse(document)`) y la revisión
   devuelta.
3. **Unidades siguientes:** `readDeliveryRevision` (sin documento). Si la revisión
   difiere de `run.expected_revision`, falla como hoy («Otra edición sustituyó esta
   ejecución»). Si coincide, la unidad clona el documento vigente en memoria.
4. **Unidad fallida** (continúa en `MATERIALS` o `PLAN`): no hubo commit, así que el
   documento vigente no cambia.

La comprobación de revisión se mantiene antes de gastar en el modelo. La garantía
final la siguen dando las RPC de commit, que rechazan una revisión distinta.

### 4. Observabilidad

Nuevo evento `entradas_leidas` por unidad, con `unitId`, `operation`, `documento`
(`completo` o `revision`) y `durationMs`. No incluye contenido del curso.

## Alternativas descartadas

- **Calcular las huellas en SQL.** Exigiría reproducir en PostgreSQL la serialización
  canónica de `deliveryHash`. El riesgo de divergencia invalidaría aprobaciones. Se
  descarta.
- **Detectar cambios por `updated_at`.** No todas las tablas implicadas lo mantienen
  de forma fiable, y cambiaría la semántica de `INPUT_CHANGED`. Se descarta.
- **Leer las entradas una sola vez por invocación.** Dejaría de detectar cambios del
  temario o de las fuentes ocurridos durante la invocación (hasta 9 minutos). Se
  descarta: la comprobación por unidad se conserva, pero más ligera.
- **Prescindir de la comprobación de revisión.** Las RPC de commit detectan la
  sustitución, pero solo después de gastar en el modelo. Se descarta.

## Compatibilidad y rollback

- Sin migración ni cambio de contrato. Las ejecuciones en curso y en cola no
  necesitan tratamiento especial: cada invocación empieza con una lectura completa.
- Rollback: revertir el commit. El código anterior vuelve a las lecturas completas
  por unidad.

## Seguridad y permisos

La comprobación del artefacto en la organización sigue antes de cualquier tabla sin
`organization_id`. El job sigue usando el cliente de servicio con la firma de
background. La lectura nueva devuelve un subconjunto de lo que ya leía.

## Verificación

1. **Equivalencia de huellas:** con las fixtures del dominio, `readDeliveryRunInputs`
   (en `MATERIALS`) y `readDeliveryContext` producen los mismos `modules`, `lessons`,
   `syllabusHash`, `nexusHash`, `sourcesHash` y `sources`, con política web y
   documental.
2. **Lecturas por operación:** con el doble de Supabase, en `PLAN` no se consultan
   `materials`, `curation`, `curation_rows`, `instructional_plans` ni la RPC de
   evidencia; en `MATERIALS` no se consulta `materials`.
3. **Documento:** en una ejecución de 3 sesiones se lee el workspace completo una vez
   y la revisión dos veces, y el documento de la sesión 3 incluye lo confirmado en
   la 1 y la 2.
4. **Detección de cambios:** temario cambiado a mitad de la ejecución (`PLAN` y
   `MATERIALS`) y fuentes o plan Nexus cambiados (`MATERIALS`) siguen produciendo
   `INPUT_CHANGED`.
5. **Revisión sustituida** entre unidades: falla sin llamar al modelo.
6. **Unidad fallida seguida de otra correcta:** la segunda parte del último documento
   confirmado, no del borrador fallido.
7. **TD-32:** un artefacto de otra organización falla antes de leer las demás tablas.
8. **Regresión** de las suites existentes de generación, continuación de planes y
   materiales.

Evidencia estructural: número de consultas y bytes leídos por unidad con la fixture
del dominio, antes y después, registrados en `reports/verification.md`. La duración
real en ambiente queda pendiente de autorización y se medirá con `entradas_leidas`.

Compuertas: `test:course-delivery`, `test:delivery-sql`, `lint`, `typecheck`,
`architecture:cycles`, `test:security-boundaries`, `openspec:validate` y `docs:check`.
