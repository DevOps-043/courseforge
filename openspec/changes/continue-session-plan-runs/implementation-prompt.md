# Prompt de implementación: continue-session-plan-runs

Instrucciones para el agente que implementa este cambio. Una persona y un agente
supervisor revisarán el diff y la evidencia antes de integrarlo.

---

## Rol y objetivo

Implementas el cambio OpenSpec `continue-session-plan-runs` en el repositorio
Coursegen / Courseforge (SofLIA Engine). El objetivo tiene dos partes:

1. La generación de planes de sesión (`PLAN`) continúa sola cuando una invocación
   agota su presupuesto.
2. Un fallo recuperable de una sesión no aborta las demás.

Todo esto sin migraciones ni cambios de contrato HTTP.

## Lectura obligatoria, en este orden

1. `AGENTS.md` y lo que enlaza: `docs/standards/base.md`,
   `docs/standards/engineering-practices.md`, `docs/architecture/system-context.md`,
   `docs/standards/web-and-jobs.md` y `docs/standards/testing.md`.
2. El cambio completo: `openspec/changes/continue-session-plan-runs/` (`proposal.md`,
   `design.md`, `tasks.md` y `specs/synchronous-hybrid-authoring/spec.md`).
   **El diseño es la fuente de verdad.** Si encuentras una contradicción con el
   código, detente y repórtala; no la resuelvas por tu cuenta.
3. El código afectado:
   - `apps/web/src/domains/course-delivery/services/delivery-generation.ts`
     (`executeDeliveryRun`, sobre todo `pending`, el `catch` por unidad y el cierre);
   - `apps/web/netlify/functions/course-delivery-background.ts`;
   - `apps/web/src/domains/course-delivery/config/delivery.config.ts`;
   - `apps/web/src/domains/course-delivery/components/DeliveryStagePanel.tsx`;
   - `supabase/migrations/20261026160000_synchronous_course_delivery.sql` y
     `supabase/migrations/20261121010000_coordinated_material_retries.sql`, solo para
     entender las guardas de claim, commit y re-encolado. **No las modifiques.**
4. Las pruebas existentes, para copiar su estilo de dobles y fixtures:
   - `apps/web/src/domains/course-delivery/__tests__/delivery-generation.test.ts`;
   - `generation-failure.test.ts` (cubre el job);
   - `use-course-delivery.test.ts` (renderizado con jsdom);
   - `delivery-documents.fixture.ts`.

## Alcance exacto

Sigue `tasks.md`, de 1.1 a 3.4, y después 4.1 y 4.2.

- **1.1** En `executeDeliveryRun`, el filtro `remaining` del cálculo de `pending` se
  aplica a `PLAN` además de `MATERIALS`. El filtro `retryable` sigue siendo exclusivo
  de `MATERIALS`.
- **1.2** El bloque de re-encolado por presupuesto, que hoy está dentro de
  `if (run.operation === "MATERIALS")`, pasa a aplicarse también a `PLAN`:
  - mismas condiciones: `status === "PAUSED"`, `!halt`, `activeUnit` y `pending.length`;
  - mismas guardas del `update`: id, organización, artefacto, `status = 'RUNNING'`,
    `lease_token`, `expected_revision` y `lease_expires_at > now`;
  - mismo retorno: `QUEUED` con `remaining: pending`, o `NOT_CLAIMED`.

  `PLAN` sigue cerrando con su `update` directo, no con `finish_delivery_material_run`.
  Replica exactamente la regla actual de `MATERIALS`:
  - `PAUSED` sin `activeUnit` conserva `PAUSED`, se puede reanudar a mano y no se re-encola;
  - `PAUSED` con `activeUnit` pero sin pendientes pasa a `FAILED` (por ejemplo, cuando
    solo quedan sesiones fallidas).

  Registra `ejecucion_reencolada` con `operation` y la cantidad de
  pendientes, sin contenido del curso.
- **1.3** En el `catch` por unidad, sustituye `if (run.operation !== "MATERIALS") throw failure;`
  por `if (run.operation === "AGENDA") throw failure;`. Así `PLAN` usa la clasificación
  existente:
  - aborta el lote por acceso al proveedor en `GENERATION`, por `PREPARATION`,
    `PERSISTENCE` o por `INPUT_CHANGED`;
  - en los demás casos registra el error en la unidad, guarda las unidades y continúa.

  Comprueba que `persistUnits` funciona en `PLAN`: hoy solo se llama para
  `MATERIALS` al iniciar la unidad. No marques `retryable` en `PLAN`.
- **1.4** No cambies el comportamiento de `AGENDA`. Deja un comentario breve en
  español que explique por qué queda excluida.
- **2.1** En `DeliveryStagePanel.tsx`, muestra en la etapa 3 la lista de sesiones de la
  ejecución `PLAN` con su estado y su error:
  - estados: Guardado, Generando…, Pendiente, Requiere atención;
  - sin «Reintentar esta sesión» ni contador de intentos;
  - no cambies la lista de materiales de la etapa 5. Si extraes un componente
    compartido, mantén idéntico el render de materiales.
- **3.x** Pruebas: los 8 escenarios de la sección «Verificación» de `design.md`, el
  redespacho del job con un `QUEUED` de `PLAN` y el render del panel de Plan.
  - Para el escenario 1, controla el reloj o el plazo; no uses esperas reales.
  - La prueba existente «worker conserva unidades guardadas y reanuda solo
    pendientes…» usa `PLAN`. Si su expectativa cambia, ajústala y explica el motivo
    en el informe; no la borres.
  - **3.4:** siembra la regresión (vuelve a abortar el lote en `PLAN`), confirma que
    al menos una prueba falla, revierte y registra el resultado.
- **4.1** Actualiza `docs/operations/synchronous-hybrid-courses.md` con un párrafo
  breve sobre la continuación automática de planes, las sesiones fallidas y
  «Reanudar pendientes».
- **4.2** Crea `openspec/changes/continue-session-plan-runs/reports/verification.md`
  con cada comando, su código de salida y el número de pruebas aprobadas. Marca en
  `tasks.md` solo las tareas realmente completadas.

## Restricciones no negociables

- No crees migraciones, no modifiques SQL, RPC, permisos, el contrato HTTP ni
  `DELIVERY_LIMITS`.
- No toques `MATERIALS`, `retry_units`, `RETRY_UNIT` ni otros dominios.
- No ejecutes generación con proveedores reales, SQL remoto, despliegues ni publicaciones.
- No leas ni modifiques `.env*`, secretos ni configuración local.
- No crees worktrees ni ramas. No hagas commit ni push: deja el diff en el checkout
  para revisión.
- No debilites reglas de lint, no omitas suites y no amplíes excepciones para que las
  pruebas pasen.
- Escribe en español el código nuevo, los comentarios, los logs y la documentación.
- Haz el diff mínimo. No reformatees ni refactorices código ajeno al alcance.
- No inventes resultados. Si un comando falla o no puedes ejecutarlo, dilo con su
  salida.

## Verificación

Desde la raíz del repositorio:

```powershell
npm run test:course-delivery
npm run test:delivery-sql
npm run lint
npm run typecheck
npm run architecture:cycles
npm run openspec:validate
npm run docs:check
```

Si un script no existe con ese nombre, busca el equivalente en `package.json` y
`docs/standards/testing.md` e indica cuál usaste.

## Puntos de control con el supervisor

Detente y reporta, sin seguir adelante, en estos tres momentos:

1. **Después de 1.1–1.4 y 3.1–3.2:** el diff del job, las pruebas nuevas o
   modificadas y la salida de `test:course-delivery`.
2. **Después de 2.1 y 3.3–3.4:** el diff del panel y el resultado de la regresión
   sembrada.
3. **Al final:** las compuertas completas y `reports/verification.md`.

## Formato del informe en cada punto de control

1. Qué cambiaste, archivo por archivo, con su motivo.
2. Comandos ejecutados, códigos de salida y número de pruebas.
3. Desviaciones del diseño o contradicciones encontradas, con evidencia
   (archivo y línea).
4. Riesgos o dudas abiertas.
5. Qué queda pendiente de `tasks.md`.
