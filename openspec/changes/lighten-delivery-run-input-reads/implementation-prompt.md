# Prompt de implementación: lighten-delivery-run-input-reads

Instrucciones para el agente que implementa este cambio. Una persona y un agente
supervisor revisarán el diff y la evidencia antes de integrarlo.

---

## Rol y objetivo

Implementas el cambio OpenSpec `lighten-delivery-run-input-reads` en el repositorio
Coursegen / Courseforge (SofLIA Engine). El objetivo es que el job de impartición
compruebe las entradas de cada sesión leyendo solo lo que consume, y que lea el
documento completo del curso una vez por invocación.

Las restricciones son estrictas: el comportamiento no cambia, las huellas no cambian
y la detección de entradas cambiadas se mantiene.

## Lectura obligatoria, en este orden

1. `AGENTS.md` y lo que enlaza: `docs/standards/base.md`,
   `docs/standards/engineering-practices.md`, `docs/architecture/system-context.md`,
   `docs/standards/web-and-jobs.md`, `docs/standards/security-and-tenancy.md` y
   `docs/standards/testing.md`.
2. El cambio completo: `openspec/changes/lighten-delivery-run-input-reads/`
   (`proposal.md`, `design.md`, `tasks.md` y `specs/`). **El diseño es la fuente de
   verdad.** Si encuentras una contradicción con el código, detente y repórtala; no
   la resuelvas por tu cuenta.
3. El cambio anterior, ya archivado, que modificó el mismo bucle:
   `openspec/changes/archive/2026-12-26-continue-session-plan-runs/`.
4. El código afectado:
   - `apps/web/src/domains/course-delivery/services/delivery-repository.ts`
     (`readDeliveryContext`, `readDeliveryWorkspace` y `readDeliveryRevision`);
   - `apps/web/src/domains/course-delivery/services/delivery-generation.ts`
     (`executeDeliveryRun`, `UnitStep` y las funciones `apply*Unit`);
   - `apps/web/src/domains/course-delivery/services/delivery-readiness.ts`;
   - `apps/web/src/domains/course-delivery/services/delivery-live-payload.ts`
     (`SessionContext`);
   - `supabase/migrations/20261026160000_synchronous_course_delivery.sql` y
     `supabase/migrations/20261106040000_course_source_generation.sql`, solo para
     entender los commits. **No las modifiques.**
5. Las pruebas existentes, para copiar su estilo de dobles de Supabase y fixtures:
   - `delivery-generation.test.ts`, `delivery-plan-generation.test.ts`,
     `delivery-context-scope.test.ts` (aislamiento TD-32) y `delivery-documents.fixture.ts`,
     todos en `apps/web/src/domains/course-delivery/__tests__/`.

## Alcance exacto

Sigue `tasks.md`.

- **1.1 Extraer lectores.** Divide `readDeliveryContext` en `assertDeliveryArtifact`,
  `readDeliveryCurriculum`, `readDeliveryNexus` y `readDeliverySources`, según el
  diseño. Condiciones:
  - el resultado de `readDeliveryContext` debe ser idéntico, campo por campo, incluido
    el orden de `allSources` y `sources`;
  - la comprobación del artefacto en la organización debe ejecutarse **antes** de
    cualquier tabla sin `organization_id`. Hoy las demás lecturas van en paralelo
    después de esa comprobación; conserva ese orden;
  - copia la lógica de huellas y del filtro de fuentes sin reescribirla.
- **1.2 Lectura del job.** Añade `readDeliveryRunInputs(admin, artifactId, organizationId, operation)`
  y `DeliveryRunInputs`, con las lecturas por operación de la tabla del diseño. En
  `AGENDA` y `PLAN`, `nexusHash` y `sourcesHash` son `null` y `sources` es `[]`.
  Nunca lee `materials` ni el estado de curación. Por decisión del supervisor
  sobre RA-01, comparte las selecciones `id,organization_id,idea_central`,
  `modules,state` y (solo MATERIALS) `lesson_plans,state` con el lector completo.
- **1.3 Tipos.** Ajusta los tipos de `sessionPlanInputHash`, `sessionMaterialInputHash`
  y `UnitStep.context` a `Pick<DeliveryContext, …>` con los campos que usan. Los
  llamadores con `DeliveryContext` completo deben compilar sin cambios.
- **2.1 Bucle.** En `executeDeliveryRun`, sustituye la llamada a `readDeliveryContext`
  por `readDeliveryRunInputs`. Conserva las tres comparaciones exactas con
  `run.snapshot.context` y el mismo mensaje de error. Respeta las condiciones por
  operación: `nexusHash` y `sourcesHash` solo en `MATERIALS`.
- **2.2 Documento.** Primera unidad de la invocación: `readDeliveryWorkspace` completo,
  como hoy. Al confirmar una unidad:
  - guarda como documento vigente **el mismo objeto** que envías a la RPC
    (`deliveryDocumentSchema.parse(document)`), no `document` sin parsear;
  - guarda también la revisión devuelta.

  Unidades siguientes: `readDeliveryRevision`, compara con `run.expected_revision` con
  el mismo mensaje de error que hoy y clona el documento vigente. Una unidad fallida
  no modifica el documento vigente. No cambies la sobrescritura existente de
  `run.snapshot.context.sources` con las fuentes documentales; está fuera de alcance.
- **2.3 Evento.** Registra `entradas_leidas` con `unitId`, `operation`, `documento`
  (`completo` o `revision`) y `durationMs`, sin contenido del curso.
- **3.x Pruebas.** Los escenarios 1–7 de la sección «Verificación» del diseño, la
  regresión de las suites existentes y la regresión sembrada de 3.3.
  - Para el escenario 2, cuenta las consultas por tabla y por RPC en el doble de
    Supabase.
  - Si ajustas dobles existentes para admitir la nueva secuencia de lecturas, haz el
    ajuste mínimo y explícalo; no debilites aserciones.
- **4.1–4.3.** Evidencia estructural (consultas y bytes por unidad, antes y después,
  con la fixture), documentación operativa si corresponde y compuertas. Marca en
  `tasks.md` solo lo completado. La tarea 4.4, revisión adversarial, se hace después
  del punto de control final, cuando el supervisor la pida.

## Restricciones no negociables

- No cambies la definición ni el cálculo de ninguna huella, el filtro de fuentes ni
  los mensajes de error existentes.
- No cambies `readDeliveryContext` hacia fuera, el snapshot de la UI, la aprobación,
  `deliveryReadiness`, `prepareCourseGeneration`, la atestación ni las RPC.
- No reduzcas `curation_rows select("*")`.
- No toques la continuación de planes, la cola de reintentos de materiales ni la
  lógica de cierre del job.
- No crees migraciones ni modifiques SQL, permisos o contratos HTTP.
- No ejecutes generación con proveedores reales, SQL remoto, despliegues ni publicaciones.
- No leas ni modifiques `.env*`, secretos ni configuración local.
- No crees worktrees ni ramas. No hagas commit ni push.
- No debilites reglas de lint, no omitas suites y no amplíes excepciones.
- Escribe en español el código nuevo, los comentarios, los logs y la documentación.
- Haz el diff mínimo, sin reformatear código ajeno.
- No inventes resultados: si un comando falla o no se puede ejecutar, dilo con su salida.

## Verificación

Desde la raíz del repositorio:

```powershell
npm run test:course-delivery
npm run test:delivery-sql
npm run test:security-boundaries
npm run lint
npm run typecheck
npm run architecture:cycles
npm run openspec:validate
npm run docs:check
git diff --check
```

## Puntos de control con el supervisor

Detente y reporta, sin seguir adelante, en estos tres momentos:

1. **Después de 1.1–1.3, con la prueba de equivalencia (escenario 1) y el escenario 7:**
   el diff del repositorio y la salida de `test:course-delivery`. Este punto es
   crítico, porque la extracción de lectores toca la lectura que usan la aprobación
   y la UI.
2. **Después de 2.1–2.3 y 3.1–3.3:** el diff del job, las pruebas y el resultado de la
   regresión sembrada.
3. **Al final:** las compuertas completas y `reports/verification.md` con la evidencia
   estructural.

## Formato del informe en cada punto de control

1. Qué cambiaste, archivo por archivo, con su motivo.
2. Comandos ejecutados, códigos de salida y número de pruebas.
3. Desviaciones del diseño o contradicciones encontradas, con evidencia
   (archivo y línea).
4. Riesgos o dudas abiertas.
5. Qué queda pendiente de `tasks.md`.
