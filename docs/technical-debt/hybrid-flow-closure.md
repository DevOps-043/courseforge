# Acta de cierre local: deuda técnica del flujo híbrido

Fecha: 2026-12-21. Alcance: impartición del flujo híbrido en Architect.

- **Incluye:**
  - `apps/web/src/domains/course-delivery/`;
  - `apps/web/netlify/functions/course-delivery-background.ts`;
  - las rutas `apps/web/src/app/api/artifacts/[artifactId]/delivery/`;
  - su acoplamiento con temario, plan, materiales, producción y publicación;
  - sus migraciones.
- **Excluye:** Academy, Hub y la deuda transversal de autorización (TD-26), que
  sigue su propio registro.

## Dictamen

La deuda técnica **local** del flujo híbrido queda cerrada. Todos los hallazgos
de la auditoría del 2026-12-19 (H-01 a H-17) y las deudas derivadas tienen
corrección en código, pruebas integradas en compuertas, mutaciones sembradas y
evidencia.

La deuda no queda **aceptada en ambiente**. Faltan:

- la verificación desplegada de la sección 3;
- la calibración del presupuesto de prompt (TD-33);
- los pendientes de integración con Academy y Hub de la sección 4, que no son
  deuda de este repositorio.

La verificación parcial del 2026-12-21 acredita H-09, TD-32 y H-04 en los escenarios
registrados. TD-32 pasa a «verificado en ambiente» en el [registro](findings.md).
TD-33 conserva presupuesto provisional y TD-34 sigue pendiente; no hay aceptación
global del flujo. Véase el
[corte de evidencia desplegada](../../openspec/changes/audit-technical-debt-2026-11/reports/hybrid-environment-2026-12-21.md).
La [continuación tras las migraciones manuales](../../openspec/changes/audit-technical-debt-2026-11/reports/hybrid-postflight-continuation-2026-12-21.md)
acepta catálogo/permisos y H-04, y registra el envío NEXUS QA autorizado sin
presentarlo como aceptación completa de TD-28.

## 1. Qué quedó corregido

| Ámbito | Corrección | Evidencia |
|---|---|---|
| Calidad de la compuerta | Suite y lint en verde (H-01, H-16, H-17) | commits `d9917215`, `c4e342c5`, `711b0faa` |
| Operación | Fallos del job y del despacho con logger operativo; errores SQL clasificados; 503 si la autorización no está disponible | `d1c404d2`, `9889012f` |
| Estados | CANCEL solo en ejecuciones activas | `3d4a0bc2` |
| Carga del sondeo | Vista ligera `?view=progress` (H-04) | `d0ba42db`, [OpenSpec](../../openspec/changes/lighten-delivery-progress-polling/proposal.md) |
| Aislamiento de la presentación | CSP `sandbox` en origen opaco (H-12) | `2db763f7` |
| Estructura | Generación separada por operación; modelo fuera de la capa Netlify | `a9227be2` |
| Retención | Snapshot de ejecuciones terminadas liberado (H-09), migración `20261219120000` | `147dd667`, [verificación](../../openspec/changes/release-finished-delivery-snapshots/reports/verification.md) |
| TD-32 | Contexto de impartición acotado a la organización antes de leer | `fa05c77d` |
| TD-33 | Prompt medido y acotado antes del proveedor (`CONTEXT_BUDGET`, 413) | `bd113499` |
| TD-34 | B-roll validado por streaming a disco, con límite y timeout | `74fb9d98` |
| TD-31 | Pruebas híbridas en `verify`; `test:delivery-sql` en CI; renderizado del hook | `438303b2`, `21fe2835`, `cdd0cdd4` |
| TD-12 | Aprobación de impartición desacoplada de las Server Actions de plan y materiales | `8b637742` |
| Publicación | Borrador y reserva atómicos (TD-28), migración `20261221020000` | `0d5fb688`, [verificación](../../openspec/changes/atomic-publication-reservation/reports/verification.md) |

Las compuertas locales sobre `5459965e` salieron con código 0:

| Compuerta | Resultado |
|---|---|
| `npm run verify` | 1.283/1.283 |
| `npm run test:coordinated-materials` | 259/259 |
| `npm run test:delivery-sql` | 33/33 |
| `npm run verify:harness` | Completada |
| `npm run docs:check` | Completada |

## 2. Riesgo aceptado: carrera de la huella del recorrido

**Hecho.** Planes y componentes de Academy guardan `delivery_route_hash`. La
generación captura la huella al empezar y la compara de nuevo antes de
confirmar, pero la comparación y la escritura no son una sola transacción.
Afecta a `commit_material_generation` y a la escritura del plan en
`instructional-plan-background.ts`. Si el recorrido cambia entre la comprobación
y el commit, puede quedar contenido con una huella anterior.

**Mitigación vigente.** La aprobación y la publicación rechazan cualquier plan o
componente con huella distinta de la vigente: `assertAcademyPlans` y
`assertAcademyMaterialsCurrent`, cubiertas por `academy-scope.test.ts`. La
consecuencia es contenido obsoleto que hay que regenerar, nunca contenido
obsoleto aprobado o publicado.

**Decisión (2026-12-21).** La persona responsable acepta el riesgo y no se
añade migración. Para cerrarlo del todo haría falta:

- persistir la huella vigente en base de datos;
- compararla dentro de las escrituras transaccionales;
- probarlo en PGlite y aplicarlo en ambiente.

**Reabrir si** el registro muestra regeneraciones frecuentes por cambio de
recorrido durante la generación, o si alguna aprobación deja de comprobar la
huella.

## 3. Guía de verificación en ambiente

Requiere autorización para desplegar y acceso de solo lectura al ambiente.
El [corte parcial del 2026-12-21](../../openspec/changes/audit-technical-debt-2026-11/reports/hybrid-environment-2026-12-21.md)
registra lo ejecutado y los bloqueos, sin aceptación global. Registra cada
resultado en el informe OpenSpec correspondiente y actualiza el [registro](findings.md).

### 3.1 Antes de desplegar

1. **CI:** subir los commits y confirmar que `.github/workflows/quality.yml` pasa.
   Debe incluir `verify`, `test:delivery-sql`, `test:tenant-authority-sql` y
   `test:publication-sql`.
2. **Migraciones, por orden:**

   | Migración | Estado |
   |---|---|
   | `20261219120000_release_finished_delivery_run_snapshots.sql` | H-09 aceptado por SELECT de catálogo, conteo y privilegio el 2026-12-21 |
   | `20261221010000_protect_organization_role_writes.sql` | Aplicación manual confirmada por el usuario; catálogo y permisos aceptados el 2026-12-21 |
   | `20261221020000_guard_publication_draft_reservation.sql` | Aplicada después de la anterior según el usuario; catálogo y permisos aceptados el 2026-12-21; concurrencia obsoleta aún pendiente |

   [Postflight ejecutado con SELECT](../../openspec/changes/atomic-publication-reservation/reports/postflight-2026-12-21.md).
   El orden de aplicación es declarado por el usuario; no se infiere del catálogo.

   No despliegues el código de publicación sin la migración `20261221020000`.

### 3.2 Retención de snapshots (H-09), SQL de solo lectura

~~~sql
select count(*) as terminadas_con_snapshot from public.course_delivery_runs
  where status in ('COMPLETED','CANCELLED') and snapshot is distinct from '{}'::jsonb;  -- esperado: 0
select tgname, tgenabled from pg_trigger
  where tgrelid = 'public.course_delivery_runs'::regclass
    and tgname = 'release_finished_delivery_run_snapshot';                             -- esperado: 1 fila, habilitado
select has_function_privilege('authenticated','public.release_finished_delivery_run_snapshot()','EXECUTE'); -- esperado: false
~~~

### 3.3 Aislamiento por organización (TD-32)

Con un usuario de la organización A, pide la impartición de un curso de la
organización B:

- `GET /api/artifacts/{idB}/delivery`
- `GET /api/artifacts/{idB}/delivery?view=progress`

**Esperado:** 404 en las dos, y ningún dato de temario, plan, materiales ni
curación de B en la respuesta ni en los logs. Repite con un curso propio:
**esperado** 200.

### 3.4 B-roll (TD-34)

1. Sube un B-roll cercano al límite de 100 MiB (`SESSION_BROLL_MAX_BYTES`).
   **Esperado:** la validación termina sin agotar la memoria de la función, y
   sin `session-broll-*.mp4` residuales en el directorio temporal.
2. Simula una red lenta o un archivo que supere el límite. **Esperado:** error
   explícito por tamaño o por el timeout de 45 s, sin un éxito parcial.

### 3.5 Calibración del presupuesto de prompt (TD-33)

1. Durante una o dos semanas de uso real, recoge los eventos `prompt_medido`
   del componente `imparticion.generacion`. Cada evento incluye `operation`
   (`AGENDA`, `PLAN` o `MATERIALS`), `characters`, `sections` y `limit`; no
   incluye el texto del prompt.
2. Por operación, calcula p50, p95 y máximo de `characters`, y la sección
   dominante.
3. Fija `DELIVERY_LIMITS.promptCharacters` en
   `apps/web/src/domains/course-delivery/config/delivery.config.ts`. Valor
   provisional actual: 400.000. El nuevo valor debe:
   - estar por debajo del contexto admitido por el modelo configurado, con
     margen para la respuesta;
   - quedar por encima del p95 observado.

   Si una operación lo necesita, usa límites por operación.
4. **Aceptación:**
   - ningún curso legítimo falla con `CONTEXT_BUDGET`;
   - un fixture sintético por encima del límite sí falla antes de llamar al
     proveedor (ya cubierto por `delivery-prompt-budget.test.ts`).

### 3.6 Publicación atómica (TD-28)

Sigue la [verificación de TD-28](../../openspec/changes/atomic-publication-reservation/reports/verification.md).

- Dos guardados o reservas concurrentes sobre el mismo borrador: **esperado**
  409 en la solicitud con la revisión obsoleta, y una única reserva
  despachada.
- Reconcilia explícitamente las filas históricas incoherentes antes de cerrar.

### 3.7 Sondeo ligero (H-04)

Con una ejecución en curso, la pestaña de impartición debe pedir
`?view=progress`. **Esperado:** respuesta sin documento ni configuración, y una
recarga completa solo cuando cambian la revisión o la ejecución.

## 4. Fuera de esta deuda: integración con Academy y Hub

Estos pendientes impiden declarar la **integración** híbrida completa. No son
deuda de Architect ni se resuelven en este repositorio:

- **Contrato de publicación híbrida con Academy:** recepción versionada,
  identidad externa, recorrido y navegación. Tareas 4.6, 5.7 y 5.8 de
  [`unify-workshop-authoring-form`](../../openspec/changes/unify-workshop-authoring-form/tasks.md).
- **Puente de publicación:** habilitar el híbrido tras comprobar contratos y
  permisos de ambos extremos. Tareas 3.4 y 4.4 de
  [`implement-hybrid-publication-bridge`](../../openspec/changes/implement-hybrid-publication-bridge/tasks.md).
- **Pilotos con cuentas y proveedores reales:**
  - [`add-synchronous-session-quizzes`](../../openspec/changes/add-synchronous-session-quizzes/tasks.md), tareas 6.2–6.6;
  - [`coordinate-material-generation`](../../openspec/changes/coordinate-material-generation/tasks.md);
  - [`plan-complete-live-agenda`](../../openspec/changes/plan-complete-live-agenda/tasks.md).

La publicación híbrida responde con un diagnóstico de bloqueo mientras
`HYBRID_PUBLICATION_ENABLED` no valga `true` (`publicationModeBlock`). No la
actives hasta que exista recepción compatible en Academy.
