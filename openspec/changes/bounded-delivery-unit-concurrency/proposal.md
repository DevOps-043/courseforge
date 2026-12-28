# Concurrencia acotada de sesiones en el job de impartición

## Problema

`executeDeliveryRun` genera las sesiones de planes y materiales una tras otra.
Antes de empezar cada una, reserva su presupuesto completo
(`deliveryUnitBudget`): tiempo de generación (doble si hay modelo de respaldo),
respaldo documental (120 s) y persistencia (15 s). Con un presupuesto de
invocación de 540 s:

| Operación | Presupuesto por sesión | Sesiones por invocación |
| --- | ---: | ---: |
| PLAN sin respaldo | 225 s | 2 |
| PLAN con respaldo | 315 s | 1 |
| MATERIALS sin respaldo | 315 s | 1 |
| MATERIALS con respaldo | 495 s | 1 |

Un curso de 24 sesiones necesita hasta 24 invocaciones encadenadas por operación.
La continuación automática (`continue-session-plan-runs`) evita que el usuario
tenga que reanudar, pero el tiempo total sigue siendo la suma de todas las
sesiones. Es el punto 4 del análisis del flujo síncrono.

## Alcance

- Generar hasta N sesiones a la vez en `PLAN` y `MATERIALS`, con N configurado por
  operación en `DELIVERY_LIMITS`. `AGENDA` tiene una sola unidad y no cambia.
- Mantener los guardados en serie. Cada guardado aplica solo lo que escribe su
  sesión sobre el último documento confirmado, para que un guardado no borre otro.
- Aislar por sesión el estado que hoy es compartido: etapa, diagnóstico, fuentes
  documentales y la escritura de `units`.
- Cuando una sesión produce un fallo que detiene el lote, cancelar las sesiones en
  curso sin guardarlas y sin consumirles un intento.
- Con N = 1, el comportamiento observable es el actual.

## No objetivos

- No cambiar las RPC, las migraciones, el arrendamiento ni el presupuesto de
  invocación (`runBudgetMs`), ni los timeouts.
- No cambiar las huellas, las validaciones, el respaldo, la cola de reintentos de
  materiales ni la continuación automática.
- No paralelizar la revisión de respaldo dentro de una sesión ni las correcciones.
- No cambiar la UI: ya muestra el estado por sesión y admite varias sesiones
  «Generando…» a la vez.
- No prometer una reducción concreta del tiempo total: depende de los límites del
  proveedor y no hay medición en ambiente.

## Riesgos

- **Límites del proveedor.** Más llamadas simultáneas pueden provocar rechazos por
  cuota (429). Mitigación: N bajo y provisional (3 en planes, 2 en materiales),
  ajustable en `DELIVERY_LIMITS`. Con N = 1 se vuelve al comportamiento actual.
- **Coste desperdiciado al detener el lote.** Si una sesión falla de forma que
  detiene el lote, las que estaban en curso se cancelan y su generación parcial se
  pierde. Hoy no ocurre porque solo hay una en curso.
- **Falso conflicto de revisión.** Si la comprobación de revisión de una sesión
  coincide con el guardado de otra, podría leer la revisión nueva antes de que el
  job la registre. Se evita haciendo esa comprobación dentro de la misma sección
  serie que los guardados.
- **Memoria.** Cada sesión en curso trabaja sobre una copia del documento (hasta
  8 MiB). Con N ≤ 3 el pico es de unas tres copias.

## Dominios y efectos

- `course-delivery`: `delivery-generation.ts` (bucle del job, aplicación del
  resultado al documento y señal de cancelación en `generateDeliveryUnit`),
  `delivery.config.ts` (límite de concurrencia por operación).
- Documentación: `docs/operations/synchronous-hybrid-courses.md`.
- Sin efectos externos nuevos: las mismas llamadas al proveedor, ahora simultáneas.
