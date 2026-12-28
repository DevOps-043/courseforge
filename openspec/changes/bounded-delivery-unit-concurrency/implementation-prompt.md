# Prompt de implementación: bounded-delivery-unit-concurrency

Instrucciones para el agente que implementa este cambio. Una persona y un agente
supervisor revisarán el diff y la evidencia antes de integrarlo.

---

## Rol y objetivo

Implementas el cambio OpenSpec `bounded-delivery-unit-concurrency` en el repositorio
Coursegen / Courseforge (SofLIA Engine). El objetivo es que el job de impartición
genere a la vez hasta N sesiones de planes o materiales, con los guardados en serie
y sin perder el resultado de ninguna sesión.

Es un cambio de concurrencia sobre un bucle con estado compartido. Los errores aquí
son silenciosos: un guardado que borra otro, un falso conflicto de revisión o una
sesión procesada dos veces. Prioriza la corrección sobre la brevedad del diff.

## Lectura obligatoria, en este orden

1. `AGENTS.md` y lo que enlaza: `docs/standards/base.md`,
   `docs/standards/engineering-practices.md`, `docs/architecture/system-context.md`,
   `docs/standards/web-and-jobs.md` y `docs/standards/testing.md`.
2. El cambio completo: `openspec/changes/bounded-delivery-unit-concurrency/`
   (`proposal.md`, `design.md`, `tasks.md` y `specs/`). **El diseño es la fuente de
   verdad.** Si encuentras una contradicción con el código, detente y repórtala; no
   la resuelvas por tu cuenta.
3. Los tres cambios archivados que modificaron el mismo bucle, para entender sus
   invariantes:
   - `openspec/changes/archive/2026-12-26-continue-session-plan-runs/`
     (continuación automática y reencolado);
   - `openspec/changes/archive/2026-12-26-lighten-delivery-run-input-reads/`
     (lectura de entradas y documento en memoria);
   - `openspec/changes/archive/2026-12-28-trim-delivery-unit-prompt/`
     (`buildDeliveryUnitRequest`).
4. El código afectado:
   - `apps/web/src/domains/course-delivery/services/delivery-generation.ts`
     (`executeDeliveryRun`, `generateDeliveryUnit`, `UnitStep`, `applyPlanUnit`,
     `applyMaterialsUnit` y `deliveryReadableNames`);
   - `apps/web/src/domains/course-delivery/config/delivery.config.ts`;
   - `apps/web/src/domains/course-delivery/lib/delivery-plan-generation.ts`,
     `lib/hybrid-route.ts` y las funciones de revisión de materiales que use
     `applyMaterialsUnit`, para la premisa 1.1;
   - `apps/web/src/domains/course-delivery/services/delivery-live-payload.ts`;
   - `supabase/migrations/20261121010000_coordinated_material_retries.sql` y
     `supabase/migrations/20261106040000_course_source_generation.sql`, solo para
     entender la cola de reintentos y los guardados. **No las modifiques.**
5. Las pruebas existentes, para copiar su estilo de dobles:
   `delivery-generation.test.ts` (en especial `prepararPlanes`),
   `delivery-run-cache.test.ts`, `delivery-run-job.fixture.ts`,
   `material-queue.test.ts` y `delivery-documents.fixture.ts`, en
   `apps/web/src/domains/course-delivery/__tests__/`.

## Alcance exacto

Sigue `tasks.md`.

- **1.1 Premisa.** Antes de escribir código, comprueba que ninguna validación de plan
  o de materiales (incluidas las que llaman `applyPlanUnit` y `applyMaterialsUnit`,
  directa o indirectamente) lee `document.plans` o `document.materials` de otra
  sesión. Registra en `reports/verification.md` las funciones revisadas con archivo
  y línea. **Si encuentras una lectura de otra sesión, detente y repórtala.**
- **1.2 Límite.** Añade `unitConcurrency: { PLAN: 3, MATERIALS: 2 }` a
  `DELIVERY_LIMITS`. `AGENDA` usa siempre 1.
- **1.3 `applyUnitWrites`.** Función pura que construye el documento a guardar desde
  la base confirmada, aplicando solo las escrituras de la unidad listadas en el
  diseño (sección 4). No muta sus argumentos. Si `applyPlanUnit` o
  `applyMaterialsUnit` escriben algo que no está en esa lista, detente y repórtalo.
- **1.4 Fuentes por unidad.** Sustituye la mutación de `run.snapshot.context.sources`
  por una vista de la ejecución por unidad, según el diseño (sección 3). Pásala a
  `generate`, a `UnitStep` y a `deliveryReadableNames`. `run.units` y
  `run.expected_revision` siguen siendo compartidos.
- **2.1 Sección serie.** Una cola de promesas mínima, sin dependencias nuevas, que
  serialice `persistUnits`, la comprobación de revisión al empezar una unidad y el
  guardado completo (construcción, parse, RPC, comprobación de la revisión devuelta
  y actualización de `workspaceVigente` y `run.expected_revision`). Un error dentro
  de una tarea no debe bloquear las siguientes.
- **2.2 Ranuras.** `min(N, pendientes)` ranuras con `Promise.all`, según el diseño
  (sección 2). El estado de cada unidad (`stage` y su diagnóstico) es local.
  Sustituye `activeUnit` por un contador de unidades procesadas en la invocación
  para la condición de reencolado. La primera lectura completa del documento se
  comparte entre ranuras como una sola promesa. **No cambies** la lógica de cierre
  (reencolado, `finish_delivery_material_run` y cierre de planes) salvo lo
  necesario para usar el contador y el diagnóstico del lote.
- **2.3 Detención.** Según el diseño (sección 5): `AbortController` compartido,
  parámetro opcional `signal` en `generateDeliveryUnit` combinado con su timeout
  mediante `AbortSignal.any`, y descarte de las unidades en curso: no se guardan,
  `generating = false`, sin error y con el incremento de `attempts` de esta
  invocación revertido. La unidad que provocó la detención conserva su error y su
  diagnóstico, como hoy.
- **3.1–3.3 Pruebas.** Los escenarios 1–11 de la sección «Verificación» del diseño,
  la regresión de las suites existentes y las dos regresiones sembradas de 3.3.
  - Usa dobles de `generate` con promesas que la prueba resuelve en el orden que
    quiere; no uses temporizadores reales ni `sleep`.
  - Para el escenario 4 (N = 1), fija el límite a 1 en la prueba y compara la
    secuencia de lecturas, guardados y eventos con la actual.
  - Las suites existentes deben pasar con los valores por defecto. Si alguna depende
    del orden en serie, fija el límite a 1 en esa prueba y explícalo; no debilites
    aserciones.
- **4.1–4.2.** Evidencia y documentación operativa. Marca en `tasks.md` solo lo
  completado. La tarea 4.3, revisión adversarial, se hace después del punto de
  control final, cuando el supervisor la pida.

## Restricciones no negociables

- No cambies las RPC, las migraciones, el arrendamiento, `runBudgetMs`, los timeouts
  ni `deliveryUnitBudget`.
- No cambies las huellas, la comparación de entradas, las validaciones, el respaldo,
  las correcciones dentro de una unidad ni `buildDeliveryUnitRequest`.
- No cambies la cola de reintentos de materiales ni la continuación automática más
  allá de lo indicado en 2.2.
- `AGENDA` debe comportarse exactamente como hoy.
- No cambies la UI ni los contratos HTTP.
- No añadas dependencias.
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
npm run test:coordinated-materials
npm run test:course-sources
npm run test:delivery-sql
npm run lint
npm run typecheck
npm run architecture:cycles
npm run openspec:validate
npm run docs:check
git diff --check
```

## Puntos de control con el supervisor

Detente y reporta, sin seguir adelante, en estos tres momentos:

1. **Después de 1.1–1.4, antes de tocar el bucle:** la evidencia de la premisa,
   `applyUnitWrites` con sus pruebas (escenario 3), la vista de fuentes por unidad
   con el escenario 5, y la salida de `test:course-delivery`. Con N todavía sin
   usar, el comportamiento debe ser idéntico.
2. **Después de 2.1–2.3 y 3.1–3.3:** el diff del bucle, las pruebas de los once
   escenarios y el resultado de las dos regresiones sembradas.
3. **Al final:** las compuertas completas, la documentación y
   `reports/verification.md` con la evidencia.

## Formato del informe en cada punto de control

1. Qué cambiaste, archivo por archivo, con su motivo.
2. Comandos ejecutados, códigos de salida y número de pruebas. Indica de qué línea de
   resumen sale cada número.
3. Desviaciones del diseño o contradicciones encontradas, con evidencia
   (archivo y línea).
4. Riesgos o dudas abiertas.
5. Qué queda pendiente de `tasks.md`.
