# Diseño

## Evidencia primaria

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`,
  `generateDeliveryUnit`: construye `payload` con `context.curriculum =
  run.snapshot.context.lessons`, `context.agenda = run.snapshot.document.agenda`,
  `context.session`, `context.plan` (solo `MATERIALS`), `context.sources` (filtradas
  por la cobertura de la sesión) y `outputContract: z.toJSONSchema(schema, { io:
  "input" })`. Llama a `generateObject({ schema, prompt, ... })` con el mismo `schema`.
  `PLAN` añade `system: requirements.rules`.
- `apps/web/src/shared/ai/openai-text-model.ts`: `resolveAiModel` devuelve
  `createOpenAI({ apiKey }).responses(...)`.
- `node_modules/@ai-sdk/openai` 3.0.115, modelo de Responses: envía el esquema como
  `text.format` `{ type: "json_schema", strict }`, con
  `strict = openaiOptions.strictJsonSchema ?? true`. El job pasa
  `providerOptions.openai = { store: false, reasoningEffort? }`, sin `strictJsonSchema`.
- `node_modules/@ai-sdk/provider-utils`: convierte esquemas de zod 4 con
  `z4.toJSONSchema(schema, { io: "input", ... })`, la misma opción que usa hoy
  `outputContract`.
- `lib/delivery-plan-generation.ts`, `planGenerationRequirements`: `allowedLinks` son
  las lecciones asíncronas de toda la ruta (híbrido) o las cubiertas por la sesión
  (síncrono); `requiredLessonIds` sale de la cobertura.
- `lib/delivery-policy.ts`, `curriculumLessons`: cada lección es `{ id, title,
  module, moduleIndex, objective }`.
- `types/delivery.schemas.ts`: `agendaSessionSchema` es `{ id, title, minutes,
  objectives, coverage, evidence }`; el plan tiene `nexusLinks[].lessonId` y
  `quizLessonId` opcional.
- `lib/delivery-prompt-budget.ts`: `measureDeliveryPrompt` desglosa cada clave de
  primer nivel y cada clave de `context`; `prompt_medido` registra ese desglose.

## Diseño

### 1. Sin contrato duplicado

Se elimina `outputContract` del payload en las tres operaciones. `schema` sigue
pasándose a `generateObject`, que lo entrega al proveedor en modo estricto.

Una prueba fija la premisa. Con un doble de `generateObject`, comprueba que:

- recibe `schema` (el mismo objeto que valida la salida);
- `providerOptions.openai` no contiene `strictJsonSchema: false`;
- el prompt serializado no contiene la clave `outputContract`.

Ninguna prueba intercepta hoy `generateObject`. Para probar el payload sin
proveedor, la construcción de `payload`, `schema` y `system` se extrae a una función
pura exportada del mismo archivo, `buildDeliveryUnitRequest(run, unit, correction)`,
que `generateDeliveryUnit` usa sin cambiar el orden de las claves ni la medición.
Para la aserción sobre `generateObject` se usa el cargador con módulos sustituidos
que ya emplea `delivery-generation.test.ts` (`load`); si no permite sustituir `ai`,
basta con comprobar que `generateDeliveryUnit` pasa a `generateObject` el `schema`
y el `prompt` que devuelve `buildDeliveryUnitRequest`, leyendo el código, y
registrarlo como limitación.

### 2. Contexto de la sesión

Nuevo helper puro en `lib/delivery-session-context.ts`:

```ts
function deliverySessionContext(
  operation: "PLAN" | "MATERIALS",
  document: DeliveryDocument,
  lessons: CurriculumLesson[],
  session: AgendaSession,
  allowedLessonIds: string[],
): {
  curriculum: CurriculumLesson[];
  agendaOutline: { id: string; title: string; minutes: number }[];
  adjacentSessions: { previous?: { title: string; objectives: string[] }; next?: { title: string; objectives: string[] } };
}
```

- **`curriculum`**: las lecciones de `lessons` cuyo `id` está en el conjunto
  relevante, en el orden original. El conjunto relevante es:
  - `PLAN`: `session.coverage[].lessonId` ∪ `allowedLessonIds` (los de
    `requirements.allowedLinks`).
  - `MATERIALS`: `session.coverage[].lessonId` ∪ `plan.nexusLinks[].lessonId` ∪
    `plan.quizLessonId`, con `plan = document.plans[session.id]`.
  - Un id del conjunto que no exista en `lessons` se ignora; la validación posterior
    ya rechaza referencias desconocidas.
- **`agendaOutline`**: todas las sesiones de `document.agenda`, en orden, con solo
  `id`, `title` y `minutes`.
- **`adjacentSessions`**: `title` y `objectives` de la sesión inmediatamente anterior
  y siguiente en `document.agenda`; se omite la que no existe.

En `generateDeliveryUnit`, para `PLAN` y `MATERIALS`, `context` pasa a ser:

```ts
{ course, config, curriculum, hybridRoute, agendaOutline, adjacentSessions, session, plan, sources }
```

`AGENDA` conserva `curriculum` y `agenda` completos: necesita todas las lecciones
para la cobertura y la agenda previa para respetar el recorrido.

`hybridRoute`, `session`, `plan`, `sources`, las reglas y `planRequirements` no
cambian. Ninguna validación posterior usa el payload: `validateGeneratedSessionPlan`,
`applyPlanUnit` y `applyMaterialsUnit` siguen recibiendo el documento y el contexto
completos.

### 3. Medición

`measureDeliveryPrompt` no cambia. El desglose de `prompt_medido` pierde
`outputContract` y `context.agenda` en planes y materiales, y gana
`context.agendaOutline` y `context.adjacentSessions`. La documentación de operación
lo indica.

## Alternativas descartadas

- **Recortar fuentes.** Es la palanca mayor, pero sin criterio explícito ni
  mediciones por campo puede quitar evidencia que el respaldo necesita. Se tratará en
  un cambio aparte.
- **Mantener `outputContract` solo con las descripciones.** Las descripciones ya
  viajan en `text.format`.
- **Enviar solo la sesión, sin esquema del curso.** Aumenta el riesgo de repetir
  contenido entre sesiones por poco ahorro: el esquema compacto cuesta unos 100
  caracteres por sesión.
- **Interruptor de configuración.** No evita un despliegue para revertir y añade una
  rama más que probar. La reversión es el revert del commit.

## Verificación

Pruebas del dominio, sin proveedor real:

1. El prompt de `AGENDA`, `PLAN` y `MATERIALS` no contiene `outputContract`;
   `generateObject` recibe `schema` y no recibe `strictJsonSchema: false`.
2. `PLAN` síncrono: `curriculum` contiene exactamente las lecciones cubiertas, en el
   orden del temario.
3. `PLAN` híbrido: `curriculum` contiene las cubiertas y todas las de `allowedLinks`;
   cada `lessonId` de `planRequirements.allowedLinks` tiene su lección en
   `curriculum`.
4. `MATERIALS`: `curriculum` contiene las cubiertas, las de `nexusLinks` y
   `quizLessonId`.
5. `agendaOutline` tiene una entrada por sesión, en orden, con solo `id`, `title` y
   `minutes`; `adjacentSessions` omite la anterior en la primera sesión y la
   siguiente en la última.
6. `AGENDA` conserva `curriculum` y `agenda` completos.
7. Las secciones no tocadas (`session`, `plan`, `sources`, `hybridRoute`, reglas y
   `planRequirements`) son idénticas antes y después.
8. Con la fixture grande de `delivery-prompt-budget.test.ts`, el prompt de `PLAN` y
   `MATERIALS` es menor que antes. Se registra en `reports/verification.md` el total
   y el desglose antes y después, como evidencia estructural.

Compuertas: `test:course-delivery`, `test:course-sources`,
`test:coordinated-materials`, `lint`, `typecheck`, `architecture:cycles`,
`openspec:validate`, `docs:check` y `git diff --check`.

Verificación en ambiente (fuera de la ejecución local, con autorización): generar
planes y materiales de un curso piloto y comparar con la versión anterior la
repetición de contenido entre sesiones, los vínculos y la tasa de rechazo de las
validaciones. Hasta entonces el cambio queda verificado solo localmente.

## Reversión

Revertir el commit. No hay datos ni migraciones que deshacer: las huellas no
cambian, así que los planes y materiales generados con cualquiera de las dos
versiones siguen vigentes.
