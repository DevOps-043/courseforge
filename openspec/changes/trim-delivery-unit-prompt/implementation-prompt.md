# Prompt de implementación: trim-delivery-unit-prompt

Instrucciones para el agente que implementa este cambio. Una persona y un agente
supervisor revisarán el diff y la evidencia antes de integrarlo.

---

## Rol y objetivo

Implementas el cambio OpenSpec `trim-delivery-unit-prompt` en el repositorio
Coursegen / Courseforge (SofLIA Engine). El objetivo es que el prompt de cada sesión
deje de repetir el contrato de salida y envíe solo el temario y la agenda que la
sesión usa.

Las restricciones son estrictas. Solo cambian tres secciones del prompt
(`outputContract`, `context.curriculum` y `context.agenda`). El esquema que recibe
el proveedor, las validaciones, las huellas y las fuentes no cambian.

## Lectura obligatoria, en este orden

1. `AGENTS.md` y lo que enlaza: `docs/standards/base.md`,
   `docs/standards/engineering-practices.md`, `docs/architecture/system-context.md`,
   `docs/standards/web-and-jobs.md` y `docs/standards/testing.md`.
2. El cambio completo: `openspec/changes/trim-delivery-unit-prompt/`
   (`proposal.md`, `design.md`, `tasks.md` y `specs/`). **El diseño es la fuente de
   verdad.** Si encuentras una contradicción con el código, detente y repórtala; no
   la resuelvas por tu cuenta.
3. La medición de referencia: TD-33 en `docs/technical-debt/findings.md` y
   `openspec/changes/audit-technical-debt-2026-11/reports/hybrid-prompt-environment-2026-12-21.md`.
4. El código afectado:
   - `apps/web/src/domains/course-delivery/services/delivery-generation.ts`
     (`generateDeliveryUnit`, construcción de `payload` y llamada a `generateObject`);
   - `apps/web/src/domains/course-delivery/lib/delivery-plan-generation.ts`
     (`planGenerationRequirements`);
   - `apps/web/src/domains/course-delivery/lib/delivery-policy.ts` (`curriculumLessons`);
   - `apps/web/src/domains/course-delivery/lib/delivery-prompt-budget.ts`;
   - `apps/web/src/domains/course-delivery/types/delivery.schemas.ts`
     (`agendaSessionSchema`, `coverageSchema`, `sessionPlanSchema`);
   - `apps/web/src/shared/ai/openai-text-model.ts` (`resolveAiModel`).
5. Para confirmar la premisa del contrato, sin modificarlos:
   `node_modules/@ai-sdk/openai/dist/index.js` (búsqueda de `strictJsonSchema` y
   `json_schema`) y `node_modules/@ai-sdk/provider-utils/dist/index.js` (búsqueda de
   `toJSONSchema`). Si no encuentras lo que dice el diseño, detente y repórtalo.
6. Las pruebas existentes, para copiar su estilo:
   `delivery-prompt-budget.test.ts`, `delivery-generation.test.ts` (incluido su
   cargador `load`), `delivery-plan-generation.test.ts` y
   `delivery-documents.fixture.ts`, en `apps/web/src/domains/course-delivery/__tests__/`.

## Alcance exacto

Sigue `tasks.md`.

- **1.1 Contrato.** Quita `outputContract` del payload en las tres operaciones. No
  cambies el `schema` que recibe `generateObject` ni sus `providerOptions`. Extrae la
  construcción de `payload`, `schema` y `system` a la función pura exportada
  `buildDeliveryUnitRequest(run, unit, correction)`, en el mismo archivo, según el
  diseño. `generateDeliveryUnit` la usa y conserva la medición, el log
  `prompt_medido`, el rechazo por presupuesto y el resto de su flujo sin cambios.
  Conserva el orden de las claves del payload.
- **1.2 Helper.** Crea `lib/delivery-session-context.ts` con
  `deliverySessionContext`, según la firma y las reglas del diseño:
  - `curriculum` filtra `lessons` por el conjunto relevante de la operación y
    conserva el orden del temario;
  - `agendaOutline` contiene solo `id`, `title` y `minutes` por sesión;
  - `adjacentSessions` contiene `title` y `objectives` de la anterior y la siguiente,
    y omite la que no existe.

  Debe ser una función pura: sin Supabase, sin logs y sin mutar sus argumentos.
- **1.3 Uso.** En `PLAN` y `MATERIALS`, `context` pasa a
  `{ course, config, curriculum, hybridRoute, agendaOutline, adjacentSessions, session, plan, sources }`.
  `AGENDA` conserva `curriculum` y `agenda` completos. En `PLAN`, el conjunto de
  lecciones vinculables sale de `requirements.allowedLinks`, ya calculado.
- **2.1–2.4 Pruebas.** Los escenarios 1–8 de la sección «Verificación» del diseño,
  la regresión de las suites indicadas y la regresión sembrada de 2.4.
  - Usa `buildDeliveryUnitRequest` para inspeccionar el payload sin proveedor.
  - Para el escenario 7, compara las secciones no tocadas con su valor antes del
    cambio. Una referencia construida en la prueba a partir de la fixture basta; no
    copies el código anterior a producción.
  - Para el escenario 8, mide el payload anterior y el nuevo con la misma fixture y
    `measureDeliveryPrompt`. Registra los números en la evidencia; no los conviertas
    en una aserción de porcentaje.
  - Si ajustas dobles o aserciones existentes, haz el ajuste mínimo y explícalo; no
    debilites aserciones.
- **3.1–3.3.** Evidencia, documentación operativa y la nota de TD-33. TD-33 **no**
  cambia de estado: el presupuesto sigue provisional y no hay medición en ambiente.
  Marca en `tasks.md` solo lo completado. La tarea 3.4, revisión adversarial, se hace
  después del punto de control final, cuando el supervisor la pida.

## Restricciones no negociables

- No cambies `context.sources`, la selección o agrupación de fuentes, ni los campos de
  cada fuente.
- No cambies `hybridRoute`, `session`, `plan`, `instruction`, las reglas,
  `planRequirements`, el `system` de `PLAN` ni la corrección.
- No cambies los esquemas, `providerOptions`, los modelos, los timeouts ni
  `DELIVERY_LIMITS`.
- No cambies las validaciones posteriores ni el contexto que reciben: siguen usando
  el temario y la agenda completos.
- No cambies las huellas de entrada, el job (`executeDeliveryRun`), la reparación de
  quizzes ni la revisión editorial.
- No crees migraciones ni modifiques SQL, permisos, contratos HTTP o la UI.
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
npm run test:course-sources
npm run test:coordinated-materials
npm run lint
npm run typecheck
npm run architecture:cycles
npm run openspec:validate
npm run docs:check
git diff --check
```

## Puntos de control con el supervisor

Detente y reporta, sin seguir adelante, en estos tres momentos:

1. **Después de 1.1, con el escenario 1 y el escenario 7 para el contrato:** el diff
   de `delivery-generation.ts`, la confirmación de la premisa del SDK (archivo y línea
   en `node_modules`) y la salida de `test:course-delivery`. Este punto es crítico:
   si el esquema dejara de llegar al proveedor, el modelo generaría sin contrato.
2. **Después de 1.2–1.3 y 2.1–2.4:** el diff del helper y del payload, las pruebas,
   la medición antes y después y el resultado de la regresión sembrada.
3. **Al final:** las compuertas completas, la documentación y
   `reports/verification.md` con la evidencia.

## Formato del informe en cada punto de control

1. Qué cambiaste, archivo por archivo, con su motivo.
2. Comandos ejecutados, códigos de salida y número de pruebas.
3. Desviaciones del diseño o contradicciones encontradas, con evidencia
   (archivo y línea).
4. Riesgos o dudas abiertas.
5. Qué queda pendiente de `tasks.md`.
