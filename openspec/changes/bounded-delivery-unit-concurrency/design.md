# Diseño

## Evidencia primaria

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`,
  `executeDeliveryRun`:
  - un bucle `while` toma una unidad cada vez (primero de
    `take_delivery_material_retry` en `MATERIALS`, después de `pending`) y comprueba
    `deliveryUnitBudget` antes de empezarla;
  - variables compartidas por todo el bucle: `stage`, `activeUnit`, `diagnostic`,
    `halt`, `workspaceVigente` y `run.expected_revision`;
  - `persistUnits` escribe `run.units` completo con la guarda de arrendamiento;
  - con fuentes documentales, sobrescribe `run.snapshot.context.sources` con las de
    la sesión. `generateDeliveryUnit`, `applyMaterialsUnit` (evidencia de
    reparación) y `deliveryReadableNames` leen ese campo;
  - cada unidad clona `workspace.document`, aplica su resultado y envía el
    documento completo a `commit_course_delivery_unit` o
    `commit_course_source_delivery_unit`, que exigen `revision = expected_revision`
    y la incrementan.
- Escrituras de cada unidad en el documento:
  - `applyPlanUnit`: `plans[id]`, `planInputHashes[id]`, quita `id` de
    `stalePlans` y lo añade a `staleMaterials`;
  - `applyMaterialsUnit`: `materials[id]`, `materialInputHashes[id]` y quita `id` de
    `staleMaterials`;
  - el bucle: `planApproval = null` (salvo `MATERIALS`) y `materialsApproval = null`.
- Lecturas de las validaciones: `validateGeneratedSessionPlan`, `planIssues` y
  `hybridPlanIssues` (`lib/hybrid-route.ts`) leen configuración, agenda, ruta
  híbrida y el plan de la sesión. `reviewSessionMaterials` y
  `buildHybridSessionTemplate` reciben el documento con los materiales de la
  sesión. No se encontró ninguna lectura de planes o materiales de otras sesiones.
  **Es una premisa del diseño:** la implementación debe comprobarla antes de
  empezar, y si encuentra una lectura de ese tipo debe detenerse.
- `supabase/migrations/20261121010000_coordinated_material_retries.sql`:
  `take_delivery_material_retry` bloquea la fila (`for update`) y extrae la primera
  unidad de `retry_units`. `request_delivery_material_retry` rechaza unidades sin
  error, así que no puede reintentar una sesión en curso, que no tiene error.
- `DeliveryStagePanel.tsx` muestra el estado de cada unidad por separado.
- `delivery.config.ts`: `generationTimeoutMs` 90 s, `materialsGenerationTimeoutMs`
  180 s, `groundingBudgetMs` 120 s, `persistenceReserveMs` 15 s y `runBudgetMs` 540 s.

## Diseño

### 1. Límite de concurrencia

`DELIVERY_LIMITS.unitConcurrency = { PLAN: 3, MATERIALS: 2 }`. Los valores son
provisionales. `AGENDA` usa siempre 1.

### 2. Ranuras

`executeDeliveryRun` lanza `min(N, unidades pendientes)` ranuras con
`Promise.all`. Cada ranura repite:

1. Si el lote está detenido o la ejecución está desactivada, termina.
2. Comprueba que el presupuesto de una unidad cabe en el tiempo restante
   (`deliveryUnitBudget`, como hoy). Si no cabe, marca la pausa y termina.
3. Toma la siguiente unidad: en `MATERIALS`, primero de
   `take_delivery_material_retry` y después de `pending`, con la misma
   deduplicación de hoy. Si no hay ninguna, termina.
4. Procesa la unidad (sección 3).

Tomar la unidad de `pending` es síncrono dentro de la ranura, así que dos ranuras
no pueden tomar la misma. La llamada a `take_delivery_material_retry` ya es atómica
en la base de datos.

La condición de reencolado deja de usar `activeUnit` y pasa a usar un contador de
unidades procesadas en la invocación. El resto del cierre (reencolado, cierre de
materiales y cierre de planes) no cambia.

### 3. Unidad

El estado de cada unidad es local: `stage` y su diagnóstico.

- **Fuentes por unidad.** Cuando `prepareCourseGeneration` devuelve fuentes, la
  unidad trabaja con una vista propia de la ejecución,
  `{ ...run, snapshot: { ...run.snapshot, context: { ...run.snapshot.context, sources } } }`,
  y la pasa a `generate`, a `UnitStep` y a `deliveryReadableNames`. Ya no se muta
  `run.snapshot.context.sources`. `run.units` y `run.expected_revision` siguen
  siendo compartidos.
- **Entradas.** `readDeliveryRunInputs` y la comparación de huellas no cambian.
- **Documento base.** La primera lectura completa se comparte entre las ranuras
  como una única promesa. La comprobación de revisión (`readDeliveryRevision`
  frente a `run.expected_revision`) se hace **dentro de la sección serie** de la
  sección 4, para no compararla con un guardado de otra unidad a medias. La unidad
  clona el último documento confirmado como base de validación.
- **Generación, validación y respaldo.** Sin cambios, sobre su copia.
- **Guardado.** Entra en la sección serie (sección 4).

### 4. Sección serie

Una cola de promesas (un mutex mínimo, sin dependencias nuevas) serializa:

- `persistUnits`;
- la comprobación de revisión al empezar una unidad;
- el guardado.

El guardado, dentro de la sección serie:

1. Si el lote se ha detenido, no guarda; la unidad se trata como cancelada
   (sección 5).
2. Construye el documento a guardar desde `workspaceVigente.document` (el último
   confirmado) y le aplica **solo** las escrituras de la unidad, con
   `applyUnitWrites(base, unitDocument, operation, unitId)`:
   - `PLAN`: `plans[id]`, `planInputHashes[id]`, `planApproval = null`,
     `materialsApproval = null`, quita `id` de `stalePlans` y añade `id` a
     `staleMaterials`;
   - `MATERIALS`: `materials[id]`, `materialInputHashes[id]`,
     `materialsApproval = null` y quita `id` de `staleMaterials`.
3. `deliveryDocumentSchema.parse`, la RPC de guardado con `run.units` actual, y la
   comprobación `revision === run.expected_revision + 1`, como hoy.
4. Actualiza `workspaceVigente`, `run.expected_revision` y la unidad.

Con N = 1, el documento que se guarda es idéntico al actual, porque la base es el
documento del que partió la unidad.

### 5. Fallos que detienen el lote

Hoy detienen el lote los fallos de preparación, de persistencia, de entradas
cambiadas y de acceso al proveedor. Con concurrencia:

- la primera unidad que falla así marca el lote como detenido, guarda su error
  como hoy y registra su diagnóstico como el del lote;
- se aborta un `AbortController` compartido. `generateDeliveryUnit` recibe un
  parámetro opcional `signal` y lo combina con su timeout mediante
  `AbortSignal.any`;
- las unidades en curso que reciben la cancelación, o que llegan al guardado con el
  lote detenido, se descartan: no se guardan, `generating = false`, sin error, y
  se revierte el incremento de `attempts` de esa invocación. Vuelven a quedar
  pendientes para la reanudación;
- las ranuras no toman unidades nuevas.

Un fallo recuperable de una unidad no detiene a las demás, como hoy.

## Alternativas descartadas

- **Guardar varias sesiones en un solo commit.** Exige una RPC nueva y retrasa el
  progreso visible.
- **Una ejecución por sesión.** Multiplica arrendamientos y redespachos, y rompe la
  cola de reintentos de materiales.
- **Fusión genérica de documentos.** Aplicar solo las escrituras conocidas de la
  unidad es más simple y más fácil de verificar.
- **Dejar terminar las unidades en curso al detener el lote.** Gasta generación que
  no se puede guardar: tras entradas cambiadas o un conflicto de revisión, ningún
  guardado posterior sería válido.

## Verificación

Pruebas del dominio con dobles controlables de `generate` (promesas que la prueba
resuelve en el orden que quiere), sin proveedor real:

1. Con N = 3 y cinco sesiones de `PLAN`, nunca hay más de tres generaciones a la vez,
   y las cinco se guardan.
2. Los guardados son serie: la revisión avanza de uno en uno y el documento final
   contiene los cinco planes aunque terminen en otro orden.
3. `applyUnitWrites` no pierde los resultados de otras sesiones: el segundo guardado
   contiene el plan del primero, y `stalePlans`/`staleMaterials` quedan correctos.
4. Con N = 1, la secuencia de lecturas, guardados, eventos y el documento final
   coinciden con el comportamiento anterior.
5. Fuentes documentales distintas por sesión: cada generación recibe solo las suyas
   y `run.snapshot.context.sources` no cambia.
6. Una unidad con entradas cambiadas, o un conflicto de persistencia, detiene el
   lote: las demás en curso reciben la cancelación, no se guardan, no consumen
   intento, y no se empieza ninguna más.
7. Un fallo recuperable de una unidad no cancela a las demás.
8. Presupuesto: una ranura no empieza una unidad si su presupuesto no cabe; el
   reencolado conserva las pendientes y funciona con unidades procesadas en
   paralelo.
9. `MATERIALS` con la cola de reintentos: dos ranuras no procesan la misma unidad y
   la unidad tomada de la cola se quita de `pending`.
10. La comprobación de revisión de una unidad que empieza mientras otra guarda no
    produce un falso conflicto.
11. Una edición externa entre guardados sigue deteniendo el lote sin sobrescribirla.

Compuertas: `test:course-delivery`, `test:coordinated-materials`,
`test:course-sources`, `test:delivery-sql`, `lint`, `typecheck`,
`architecture:cycles`, `openspec:validate`, `docs:check` y `git diff --check`.

Verificación en ambiente (fuera de la ejecución local, con autorización): generar
planes y materiales de un curso con varias sesiones y comparar el tiempo total,
los rechazos por cuota del proveedor y el número de invocaciones.

## Reversión

Poner `unitConcurrency` a 1 en las dos operaciones recupera el comportamiento en
serie sin revertir el código. También se puede revertir el commit. No hay datos ni
migraciones que deshacer.
