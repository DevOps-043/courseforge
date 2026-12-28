# Prompt por sesión sin contenido redundante

## Problema

`generateDeliveryUnit` serializa en cada sesión un objeto JSON con instrucción,
contexto, reglas y contrato de salida. Tres partes son redundantes o mayores de lo
que la sesión necesita:

1. **`outputContract` duplica el esquema.** El prompt incluye
   `z.toJSONSchema(schema, { io: "input" })`, y el mismo `schema` se pasa a
   `generateObject`. Con el modelo de Responses de `@ai-sdk/openai` 3.0.115, el SDK
   lo convierte con la misma opción `io: "input"` y lo envía como `text.format`
   `json_schema` con `strict: true` (valor por defecto; el job no lo desactiva). El
   modelo recibe el contrato dos veces.
2. **`context.curriculum` incluye todas las lecciones del curso** en planes y
   materiales, aunque la sesión solo cubre unas pocas y solo puede vincular las
   permitidas.
3. **`context.agenda` incluye todas las sesiones completas** (objetivos, cobertura y
   evidencia) en planes y materiales, aunque la sesión actual ya viaja completa en
   `context.session`.

Medición disponible (TD-33, un evento por operación, 2026-12-21):

| Sección | MATERIALS | PLAN |
| --- | ---: | ---: |
| Total | 149 078 | 93 109 |
| `context.sources` | 100 886 | 63 096 |
| `context.agenda` | 11 206 | 6 428 |
| `context.curriculum` | 6 383 | 8 173 |
| `outputContract` | 6 270 | 1 621 |

Las tres secciones de este cambio suman unos 24 000 caracteres en MATERIALS y 16 000
en PLAN. La reducción esperada es del 10–15 % del prompt; es una estimación sobre
una muestra de dos eventos, no una medición. Las fuentes dominan y quedan fuera de
este cambio.

Es el punto 3 del análisis del flujo síncrono.

## Alcance

- Quitar `outputContract` del prompt en las tres operaciones. El esquema sigue
  llegando al proveedor por `generateObject`.
- En `PLAN` y `MATERIALS`, limitar `context.curriculum` a las lecciones que la sesión
  usa: las cubiertas y las que puede o debe vincular.
- En `PLAN` y `MATERIALS`, sustituir la agenda completa por un esquema compacto del
  curso (`id`, `title` y `minutes` por sesión) y por los objetivos de la sesión
  anterior y la siguiente.
- Actualizar las pruebas de presupuesto y el desglose de `prompt_medido`, y dejar
  evidencia del tamaño antes y después con las fixtures del dominio.

## No objetivos

- No recortar, resumir ni filtrar `context.sources`, ni cambiar los campos de cada
  fuente. Requiere un criterio explícito de recorte (pendiente de TD-33) y afecta al
  respaldo. Se propondrá aparte con mediciones por campo.
- No cambiar el prompt de `AGENDA` salvo quitar `outputContract`: necesita el
  temario y la agenda previa completos.
- No cambiar `hybridRoute`, las reglas, `instruction` ni `planRequirements`.
- No cambiar los esquemas, las validaciones posteriores, las huellas de entrada ni
  `DELIVERY_LIMITS.promptCharacters`.
- No cambiar el prompt de reparación de quizzes ni el de revisión editorial.
- No crear migraciones ni cambiar contratos HTTP, permisos o la UI.
- No prometer una mejora de calidad ni de latencia del proveedor.

## Riesgos

- **Calidad pedagógica.** El modelo deja de ver objetivos y evidencias de sesiones no
  adyacentes, y lecciones no relacionadas con la sesión. Puede repetir contenido de
  otra sesión no adyacente. Mitigación: esquema compacto de todo el curso y
  objetivos de las sesiones adyacentes. Las validaciones locales siguen usando el
  contexto completo. Antes de cerrar TD-33 o de dar el cambio por verificado, debe
  compararse en un ambiente autorizado la salida de un curso piloto.
- **Contrato del proveedor.** Si una versión futura del proveedor desactivara el modo
  estricto por defecto, el modelo dejaría de recibir el esquema. Se fija con una
  prueba que comprueba que `generateObject` recibe el esquema y que el job no pasa
  `strictJsonSchema: false`.

## Dominios y efectos

- `course-delivery`: `delivery-generation.ts` (construcción del payload) y un helper
  puro nuevo para el contexto de la sesión. Pruebas del dominio.
- Documentación: `docs/operations/synchronous-hybrid-courses.md` y la nota de TD-33
  en `docs/technical-debt/findings.md`.
- Sin efectos externos nuevos: mismas llamadas al proveedor, con menos texto.
