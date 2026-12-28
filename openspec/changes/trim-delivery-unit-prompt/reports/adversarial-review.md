# Revisión adversarial de trim-delivery-unit-prompt

Estado: revisión local completada tras las nueve compuertas finales, todas con
salida 0. **Sin hallazgos bloqueantes en el alcance revisado.**

La hizo el mismo agente que implementó el cambio, aplicando
`ai-specs/skills/adversarial-review/SKILL.md`; **no es una revisión independiente**.
Se contrastaron diseño, escenarios, diff, fuentes, pruebas y evidencia, sin
proveedores reales, SQL remoto, integración ni archivo del cambio.

## 1. Equivalencia de las secciones no tocadas

Se intentó detectar diferencias ocultas por la proyección de las huellas. Además
de reproducir las nueve referencias originales, se comparó el AST TypeScript del
servicio actual con `git show ec59c84d5632b0eb61fa884f479183455d8c4402:apps/web/src/domains/course-delivery/services/delivery-generation.ts`.
La comparación normaliza formato mediante el impresor de TypeScript y excluye
solo los cambios autorizados; no genera ni modifica referencias.

Resultado del comando local `node .tmp/trim-delivery-adversarial-check.cjs`, salida 0:

```text
Inicializadores conservados: settings, session, scoped, sources, hybrid, requirements, allowed, asyncQuiz y schema.
Payload fuera de context/outputContract: sintaxis, valores y orden idénticos.
context.course/config/hybridRoute/session/plan/sources: sintaxis y orden idénticos.
Esquema base, agrupación, validaciones, contextos posteriores y job: funciones idénticas.
providerOptions de generación y reparación: idénticas.
```

En concreto, `outputSchema`, `groupSessionEvidence`, `requireSession`,
`applyAgendaUnit`, `applyPlanUnit`, `applyMaterialsUnit` y `executeDeliveryRun`
coinciden. Los validadores posteriores reciben el documento y las lecciones
completos; no se les pasa el currículo compacto del prompt. Las reglas,
`instruction`, `correction` y `planRequirements` permanecen iguales. No cambian
fuentes, huellas de entrada, reparación, revisión editorial, modelos ni límites.

La utilidad persistente
[reference-hashes.cjs](reference-hashes.cjs) también terminó con salida 0 tras
las compuertas. Ninguna de las nueve huellas fijadas fue reemplazada.

## 2. Lecciones necesarias que pudieran faltar

Se contrastaron los conjuntos de `lib/delivery-session-context.ts:15–21` con
`planGenerationRequirements` y con las reglas del diseño:

- PLAN suma toda la cobertura y los IDs de `requirements.allowedLinks` ya
  calculados, incluidas lecciones asíncronas de fuera de la sesión actual.
- MATERIALS suma cobertura, todos los `nexusLinks` y `quizLessonId`, sin depender
  de la lista de vínculos permitidos para PLAN.
- El filtro conserva el orden del temario. Los IDs desconocidos se ignoran en
  el prompt, mientras las validaciones completas posteriores siguen vigentes.
- Los vecinos se obtienen por posición en la agenda, sin envolvimiento de la
  primera a la última. El esquema del curso conserva todas las sesiones y solo
  `id`, `title`, `minutes`; los vecinos conservan solo título y objetivos.

Las pruebas de contexto distinguen cobertura, permitidas, vinculadas, quiz y
ajenas, además de duplicados, IDs desconocidos, extremos, sesión única y ausencia
de plan. La semilla que omitió `allowedLinks` produjo dos fallos reales de
aserción y la validación final pasó tras restaurarla. No se observó una lección
requerida omitida en esos casos ni una mutación de los argumentos.

## 3. Premisa del modo estricto y contrato de salida

Se releyó el SDK instalado: `@ai-sdk/openai` 3.0.115, Responses, aplica modo
estricto por defecto en `dist/index.js:5945` y entrega el esquema mediante
`text.format` `json_schema` en 5984–5992. El resolver de la aplicación usa
`.responses(...)`. Las `providerOptions` conservan `store: false` y el esfuerzo
de razonamiento cuando corresponde; no introducen `strictJsonSchema: false`.

Las pruebas interceptan la llamada real del servicio a `generateObject`, con el
proveedor sustituido. Comprueban ausencia de `outputContract`, esquema por
identidad para los estáticos y restricciones de vínculos/quiz para el híbrido.
La comparación de AST confirmó que la expresión del esquema dinámico y las
opciones de generación y reparación no cambiaron.

`@ai-sdk/provider-utils/dist/index.js:2530–2533` usa `target: "draft-7"` e
`io: "input"`; el contrato textual anterior usaba el formato predeterminado.
La utilidad de referencias comprueba en los nueve esquemas que, quitando solo
la declaración `$schema`, ambas conversiones tienen las mismas restricciones.
No se encontró pérdida del contrato al retirar la copia textual.

## 4. Efecto en AGENDA

La condición del constructor en `services/delivery-generation.ts:67` no aplica
el helper a AGENDA. Esta operación conserva el temario, la agenda previa,
`agendaRequirements`, los IDs protegidos, la instrucción y las demás reglas;
solo desaparece `outputContract`. Las pruebas comparan ambas colecciones
completas con varias lecciones y sesiones, en modalidades síncrona e híbrida,
y exigen que no aparezcan `agendaOutline` ni `adjacentSessions`.

El esquema `generatedAgendaSchema` continúa llegando al SDK por identidad.
La validación y aplicación de agenda permanecen idénticas a la referencia.
No se observó una compactación accidental de AGENDA.

## Alcance, operación y límites

Se revisaron los archivos modificados y nuevos: el cambio permanece en el
constructor, helper puro, pruebas y documentación. No hay migraciones, SQL,
permisos, rutas HTTP, UI, secretos ni configuración local modificados. La
comparación de `executeDeliveryRun` mantiene las guardas de organización,
cancelación y persistencia del job sin cambios. No hay nuevas herramientas
runtime, dependencias ni efectos externos. La reversión no exige migración.

Los recuentos de las compuertas se verificaron por bloque de resumen; 162 y 420
son sumas, con últimos bloques de 35 y 12. El antes/después está etiquetado como
evidencia sintética de 120 lecciones y 24 sesiones, sin extrapolación a cursos
reales. TD-33 conserva estado y presupuesto provisional.

Las pruebas y el AST no certifican comportamiento pedagógico de un modelo real
ni todos los posibles estados de entrada. Sigue pendiente el piloto autorizado
para comparar repetición entre sesiones, vínculos y rechazos, y la ventana
representativa para calibrar TD-33. Una actualización del SDK requiere revisar
de nuevo su premisa de salida estricta. La revisión no sustituye una auditoría
independiente ni acredita un despliegue.

Compuertas y procedencia de cada recuento: [verification.md](verification.md).
