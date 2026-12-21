# Traspaso: saneamiento de deuda técnica de courseforge (SofLIA Architect)

Corte: 2026-12-21. Rama `main`, **29 commits locales por delante de `origin/main` (`bf8569bc`). Nada se ha subido.**
Último commit: `8d14c3a6`. Índice vacío.

> **Objetivo del usuario: solo la deuda técnica del flujo híbrido.** Está **cerrada en código** (`8d14c3a6`).
> El acta y la guía de verificación en ambiente están en [docs/technical-debt/hybrid-flow-closure.md](docs/technical-debt/hybrid-flow-closure.md).
> El usuario aceptó el riesgo de la carrera de `delivery_route_hash`, así que no se añade migración.
> El trabajo de TD-26 hecho de paso se conserva, pero **no** es el objetivo: no abras más unidades de TD-26 salvo que el usuario lo pida.

En este trabajo se alternan dos agentes: Claude (`Co-Authored-By: Claude Opus 5.5`) y Codex (`Co-Authored-By: Codex`). Antes de empezar, revisa siempre `git status` y `git log`: puede haber trabajo del otro agente sin confirmar. Si encuentras cambios ajenos que se solapan con tu unidad, detente y avisa antes de editarlos.

## 1. Reglas vigentes (no negociables)

- Todo en **español**: código, logs, documentación, commits y respuestas.
- No inventar tablas, contratos, permisos, métricas ni resultados de pruebas. Si algo no se ejecutó, se dice.
- Checkout principal, rama `main`; sin worktrees.
- No leer ni modificar `.env`, secretos ni configuraciones locales ajenas.
- Sin SQL remoto, despliegues, publicaciones ni llamadas a proveedores reales (OpenAI, Academy, Hub…).
- No debilitar ESLint, no tocar `apps/web/eslint-warning-baseline.json` y no omitir pruebas.
- **Un commit local por unidad; nunca `git push`.** El patrón de petición es «Sigue con X, haz commit local sin subir».
- `git add` solo con rutas explícitas. **Nunca añadir al índice** estos archivos del usuario:
  - `openspec/changes/fix-hybrid-authoring-review/reports/h10-verification.md`
  - `openspec/changes/fix-hybrid-authoring-review/reports/verification.md`
  - `openspec/changes/recover-documentary-base-grounding/reports/verificacion.md`
  - `openspec/changes/recover-syllabus-iteration/reports/verification.md`
  - `openspec/changes/recover-syllabus-iteration/tasks.md`
- Conservar este archivo (`HANDOFF-auditoria-imparticion.md`) sin seguimiento: no se confirma.
- Reglas del proyecto ([AGENTS.md](AGENTS.md) → [system-context.md](docs/architecture/system-context.md)):
  - UI, rutas, servicios y datos separados;
  - identidad, rol y organización validados en servidor;
  - spec, documentación y evidencia actualizadas junto con el código.
- Por unidad:
  - pruebas nuevas integradas en una compuerta;
  - **una mutación sembrada que falle por aserción con exit 1** (un exit 2 es un error de compilación y no cuenta), restaurada después;
  - todas las compuertas en verde;
  - informe en `openspec/changes/<cambio>/reports/`;
  - entrada actualizada en `docs/technical-debt/findings.md`.

## 2. Historial de commits locales (antiguo → reciente)

### Auditoría del flujo de impartición (Claude)

| Commit | Contenido |
|---|---|
| `d9917215`, `c4e342c5` | Arreglos de lint y prueba (H-01, H-16) |
| `d1c404d2` | El job y el despacho registran fallos con un logger operativo |
| `9889012f` | Errores SQL traducidos; 503 cuando la autorización no está disponible |
| `711b0faa` | Prueba de UI híbrida alineada con la API del editor |
| `3d4a0bc2` | CANCEL solo en ejecuciones activas |
| `c03afa4f` | Documentación sincronizada |
| `74a53686`, `d0ba42db` | Sondeo ligero de progreso `?view=progress` (OpenSpec `lighten-delivery-progress-polling`) |
| `2db763f7` | Presentación en origen opaco (CSP `sandbox`); B-roll validado como Blob |
| `a9227be2` | `resolveAiModel` sale de la capa Netlify; generación separada por operación |
| `147dd667` | Migración `20261219120000_release_finished_delivery_run_snapshots.sql`, que libera el snapshot de las ejecuciones terminadas. **El usuario la aplicó**; no indicó en qué entorno. |
| `daef67eb` | Registro de TD-32/33/34 |
| `fa05c77d` | TD-32: el contexto de impartición verifica la organización antes de leer |
| `bd113499` | TD-33: presupuesto de prompt (`DELIVERY_LIMITS.promptCharacters = 400_000`, **provisional**) y log `prompt_medido` |
| `74fb9d98` | TD-34: B-roll por streaming a disco, con límite de tamaño y timeout |
| `438303b2` | TD-31 (impartición): `test:delivery-sql` en CI e `interpretDeliveryRead` extraída del hook |
| `8b637742` | TD-12: `approveDelivery` usa los casos de uso `plan/services/plan-status.service.ts` y `materials/services/materials-qa.service.ts`, no Server Actions |

### Unidades posteriores

| Commit | Autor | Contenido |
|---|---|---|
| `21fe2835` | Codex | Prueba de renderizado de `useCourseDelivery` con React y jsdom (dependencia de prueba añadida) |
| `cdd0cdd4` | Codex | TD-31: `verify` integra `test:auth-bridge`, `test:curation`, `test:materials-generation` y `test:publication` |
| `d184ae03` | Codex | TD-26: autoridad de lectura y escritura en publicación; lector de servidor `publication-data.server.ts` |
| `bee8c027` | Codex | TD-26: el navegador no puede escribir en `organization_user_roles`; `test:tenant-authority-sql` añadido a CI |
| `0d5fb688` | Codex | TD-28: borrador y reserva de publicación atómicos; `test:publication-sql` |
| `abae6318` | Codex | TD-06: integridad del historial de migraciones fijada por huella (OpenSpec `reconcile-sql-migration-history`) |
| `3a69d7e2` | Codex | TD-26: crear, regenerar y marcar activos exigen organización y rol del mismo actor, sin fallback |
| `f70cb9db` | Claude | TD-26: el detalle de artefactos (6 páginas, cargador `apps/web/src/lib/artifact-detail.ts`) resuelve membresía y rol antes del cliente privilegiado y filtra por organización |
| `f2c28182` | Claude | TD-26: el listado de artefactos usa la organización verificada y el actor del contexto; nunca consulta sin organización |
| `5459965e` | Claude | TD-26: el panel `/admin` y el perfil se acotan a la organización vigente; se retiran los últimos usos de `getActiveOrganizationId()`. Pendiente: el layout de `/admin` valida el rol global y no la membresía |
| `8d14c3a6` | Claude | Acta de cierre local del flujo híbrido y guía de verificación en ambiente |

## 3. Estado de la deuda (fuente canónica: [docs/technical-debt/findings.md](docs/technical-debt/findings.md))

| TD | Estado |
|---|---|
| TD-26 (P1, autoridad multi-tenant) | En curso. Corregidos localmente: resolver, publicación, escritura de roles, edición y detalle de artefactos. Pendientes: inventario de consumidores restantes, permisos efectivos (artefactos, Storage, roles, RLS) por ambiente y aceptación desplegada. Tareas en `openspec/changes/tenant-authorization-authority/tasks.md`. |
| TD-28 (P1, concurrencia en publicación) | Corrección local; aceptación desplegada pendiente |
| TD-06 (P1, historial de migraciones) | Colisiones fijadas por huella; conciliación y reconstrucción pendientes |
| TD-08 (P1, compuerta de QA) | El registro dice que `verify` falla en ESLint local, pero hoy `verify` pasa en local (exit 0). Falta comprobar CI y actualizar la entrada. |
| TD-31 (P2, pruebas) | Suites críticas integradas en `verify`; aceptación en CI y SQL completo pendientes |
| TD-12 (P2, acoplamiento) | Seguimiento de impartición resuelto; el resto según el registro |
| TD-32, TD-33, TD-34 (P3) | Corregidos localmente; pendiente la verificación desplegada. TD-33 necesita calibrar el presupuesto con logs reales de `prompt_medido`. |
| TD-27, TD-29, TD-30, TD-10, TD-15, TD-20 | Abiertos, sin trabajo en esta serie |

Auditoría de impartición H-01..H-17: todos cerrados localmente. H-06, H-10 y H-15 corresponden a TD-34, TD-32 y TD-33, que siguen pendientes de verificación desplegada o calibración.

## 4. Roadmap del flujo híbrido (lo que queda depende del usuario o de un ambiente)

Sigue la [guía de verificación](docs/technical-debt/hybrid-flow-closure.md) cuando el usuario autorice push y despliegue:

1. **CI** verde tras el push.
2. **Migraciones**, en orden: `20261219120000` (ya aplicada según el usuario, en un ambiente sin especificar), `20261221010000` y `20261221020000`. El código de publicación no puede desplegarse sin `20261221020000`.
3. **Verificaciones:** postflight de H-09, 404 entre organizaciones (TD-32), B-roll de 100 MiB (TD-34), concurrencia de publicación (TD-28) y sondeo ligero.
4. **TD-33:** calibrar `DELIVERY_LIMITS.promptCharacters` con los logs `prompt_medido` (p95 por operación).
5. **Integración Academy/Hub:** no es deuda de este repo; está listada en la sección 4 del acta.

Deuda transversal fuera del objetivo, solo si el usuario la pide: el layout de `/admin` (TD-26), las rutas independientes de HyperFrames y Storage/RLS (TD-26), y TD-27, TD-29 y TD-30.

## 5. Compuertas (desde la raíz) y últimos resultados (2026-12-21; código sobre `5459965e`)

| Comando | Exit | Resultado |
|---|---|---|
| `npm run verify` | 0 | 1.283/1.283; lint con 555 warnings y 0 diferencias con la línea base; 0 ciclos. Incluye lint, typecheck, `architecture:cycles`, migraciones, seguridad, `auth-bridge`, `curation`, `materials-generation`, `publication`, … y `test:hybrid-production` |
| `npm run test:coordinated-materials` | 0 | 259/259 |
| `npm run test:delivery-sql` | 0 | 33/33 |
| `npm run docs:check` | 0 | sobre `8d14c3a6` |
| `npm run verify:harness` | 0 | arnés y OpenSpec |
| `npm run test:auth-bridge -w apps/web` | 0 | 702/702 |

Notas de ejecución:
- `verify` completo tarda más de 10 minutos; lánzalo en segundo plano.
- Las suites SQL (`test:delivery-sql`, `test:tenant-authority-sql`, `test:publication-sql`, `test:composition-nested-groups:sql`) usan PGlite en `.tmp/sql-verification`, la ruta de CI, o en `apps/web/.tmp/syllabus-sql-runtime`, la local.
- `test:materials-generation` se ejecuta desde `apps/web` o con `-w apps/web`.

## 6. Detalles técnicos que ahorran tiempo

- **Cargador de pruebas:** `apps/web/src/app/login/__tests__/source-test-loader.ts` (`load(ruta, stubs, globals)`).
  - Transpila la fuente real y la ejecuta en `vm`.
  - **Todo import sin stub se resuelve de verdad**: los alias `@/…` fallan.
  - Si añades un import a un archivo que otras pruebas cargan, añade el stub en todas ellas; búscalas con `git grep "ruta/archivo.ts"`.
  - Los objetos creados en el vm necesitan `JSON.parse(JSON.stringify(x))` antes de `deepStrictEqual`.
- Las suites compilan con `tsc`; un error de tipos da exit 2.
  - `assert.deepEqual(arr, [])` estrecha el tipo a `never[]`; usa `assert.equal(arr.length, 0)`.
- **Mutaciones:**
  - Neutraliza con condiciones que compilen, por ejemplo `&& x === "__nunca__"`; `&& false` no compila.
  - Haz una copia en el scratchpad antes de mutar, restaura y verifica con `cmp`.
- **Saltos de línea:** muchos archivos usan CRLF. Al editar por script, normaliza y vuelve a escribir con el salto original.
- **Autoridad:**
  - `resolveActiveTenantContext()` y `resolveTenantContextByOrganizationId()` en `apps/web/src/lib/server/tenant-context.ts` devuelven `userId`, `userEmail`, `organizationId` y `platformRole`.
  - `normalizePlatformRole` en `@/utils/auth/platform-role`; `CANONICAL_PLATFORM_ROLES`; `REVIEWER_ROLE_SET` en `lib/pipeline-constants.ts`.
  - `getServiceRoleClient` y `getAuthorizedArtifactAdminForTenant` en `lib/server/artifact-action-auth.ts`.
  - Impartición: `requireDeliveryAccess(artifactId, review)`.
- **Fichero temporal:** si mutas la validación de B-roll, borra después los `session-broll-*.mp4` que queden en el directorio temporal del sistema.
