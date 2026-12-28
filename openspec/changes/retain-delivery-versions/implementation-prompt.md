# Prompt de implementación: retain-delivery-versions

Instrucciones para el agente que implementa este cambio. Una persona y un agente
supervisor revisarán el diff y la evidencia antes de integrarlo.

---

## Rol y objetivo

Implementas el cambio OpenSpec `retain-delivery-versions` en el repositorio
Coursegen / Courseforge (SofLIA Engine). El objetivo es que el historial
`course_delivery_versions` conserve por curso las 20 versiones más recientes y todas
las aprobadas, y pode el resto en el trigger que crea las versiones.

Es un cambio de base de datos con un efecto irreversible: borra filas. Lo único que
se ejecuta en este trabajo son las pruebas locales con PGlite. **La migración no se
aplica en ningún entorno remoto**; eso lo hará una persona, con autorización.

## Lectura obligatoria, en este orden

1. `AGENTS.md` y lo que enlaza: `docs/standards/base.md`,
   `docs/standards/engineering-practices.md`, `docs/architecture/system-context.md`,
   `docs/standards/security-and-tenancy.md` y `docs/standards/testing.md`.
2. El cambio completo: `openspec/changes/retain-delivery-versions/`
   (`proposal.md`, `design.md`, `tasks.md` y `specs/`). **El diseño es la fuente de
   verdad.** Si encuentras una contradicción con el código, detente y repórtala; no
   la resuelvas por tu cuenta.
3. El precedente más cercano, completo:
   `openspec/changes/release-finished-delivery-snapshots/` (propuesta, tareas y
   evidencia), `supabase/migrations/20261219120000_release_finished_delivery_run_snapshots.sql`
   y `scripts/test-delivery-run-snapshot-release.mjs`.
4. El patrón de permisos:
   `supabase/migrations/20261119010000_course_source_structure_trigger_permissions.sql`.
5. El código afectado:
   - `supabase/migrations/20261026160000_synchronous_course_delivery.sql`
     (`course_delivery_versions`, `preserve_course_delivery_version`, su trigger,
     los permisos y las RPC que actualizan el agregado). **No lo modifiques:** el
     cambio va en una migración nueva;
   - `apps/web/src/domains/course-delivery/services/delivery-commands.ts`
     (`previewDeliveryRestore`);
   - `apps/web/src/domains/course-delivery/components/DeliveryRestorePanel.tsx`,
     solo para entender cómo se elige la revisión.
6. Las pruebas existentes: `scripts/test-course-delivery-sql.mjs` (en especial sus
   aserciones sobre `course_delivery_versions`), `scripts/test-course-source-migration.mjs`
   (línea con `course_delivery_versions`) y
   `apps/web/src/domains/course-delivery/__tests__/delivery-restore.test.ts`.

## Alcance exacto

Sigue `tasks.md`.

- **Migración nueva:** `supabase/migrations/20261228120000_retain_delivery_versions.sql`,
  con comentarios en español como el precedente: instancia, propietario esperado
  (`postgres`), efecto irreversible, idempotencia y reversión.
- **1.1 Columna.** `approved boolean NOT NULL DEFAULT false`, añadida de forma
  repetible (`ADD COLUMN IF NOT EXISTS`), y relleno con la expresión del diseño
  (sección 2).
- **1.2 Función.** `create or replace` de `preserve_course_delivery_version()` según
  el diseño (sección 3): inserta `OLD` con `approved` y `ON CONFLICT DO NOTHING`, poda
  las versiones del mismo curso con `revision <= OLD.revision - 20 AND NOT approved`,
  y devuelve `NEW`. `security definer`, `search_path = ''`, referencias calificadas
  con `public.` y `revoke all ... from public, anon, authenticated`. No recrees el
  trigger. No concedas `DELETE` sobre la tabla a ningún rol.
- **1.3 Poda inicial.** Repetible, por curso, según el diseño (sección 4). Calcula
  el umbral desde la revisión máxima conservada de cada curso.
- **2.1 Mensaje.** Sustituye en `previewDeliveryRestore` el texto de revisión no
  disponible por el del diseño (sección 5). No cambies ninguna comprobación ni el
  orden de las comprobaciones.
- **3.1 Suite SQL.** Crea `scripts/test-delivery-version-retention.mjs` con PGlite y
  `service_role`, siguiendo `test-delivery-run-snapshot-release.mjs`, y añádela al
  script `test:delivery-sql` de `package.json`. Cubre los escenarios 1–8 del diseño.
  - Para las mutaciones (escenario 8), aplica cada variante de la migración en
    memoria dentro de la prueba y comprueba que la aserción correspondiente falla.
    No dejes variantes en `supabase/migrations/`.
  - Comprueba que las suites SQL existentes que tocan `course_delivery_versions`
    siguen pasando. Si alguna debe cargar la migración nueva, añádela de forma
    explícita y explícalo.
- **3.2 Dominio.** Escenario 9 en `delivery-restore.test.ts`.
- **4.1–4.2.** Documentación y evidencia. La consulta de medición del diseño
  (sección 6) va en `docs/operations/synchronous-hybrid-courses.md` y debe ser de
  solo lectura. Ejecútala solo contra PGlite en las pruebas, nunca contra una base
  remota. Marca en `tasks.md` solo lo completado.
- **4.3** (revisión adversarial) se hace después del punto de control final, cuando
  el supervisor la pida. **4.4** (aplicación manual) y **4.5** (archivo) no son
  tuyas: déjalas sin marcar.

## Restricciones no negociables

- No apliques migraciones ni ejecutes SQL contra ninguna base remota, ni con la CLI
  de Supabase ni con ninguna otra herramienta.
- No modifiques migraciones existentes.
- No concedas `DELETE` sobre `course_delivery_versions` a ningún rol, ni cambies
  otros permisos de tablas o las políticas RLS.
- No cambies el agregado, las RPC de guardado, `course_delivery_runs`, las
  comprobaciones de la restauración ni la UI.
- No cambies la regla de retención (20 más recientes y aprobadas) ni la definición de
  «aprobada» sin consultar al supervisor.
- No ejecutes generación con proveedores reales, despliegues ni publicaciones.
- No leas ni modifiques `.env*`, secretos ni configuración local.
- No crees worktrees ni ramas. No hagas commit ni push.
- No debilites reglas de lint, no omitas suites y no amplíes excepciones.
- Escribe en español el SQL comentado, el código nuevo, los logs y la documentación.
- Haz el diff mínimo, sin reformatear código ajeno.
- No inventes resultados: si un comando falla o no se puede ejecutar, dilo con su salida.

## Verificación

Desde la raíz del repositorio:

```powershell
npm run test:delivery-sql
npm run test:course-delivery
npm run test:security-boundaries
npm run lint
npm run typecheck
npm run openspec:validate
npm run docs:check
git diff --check
```

## Puntos de control con el supervisor

Detente y reporta, sin seguir adelante, en estos dos momentos:

1. **Después de 1.1–1.3 y 3.1:** la migración completa, la suite SQL con los ocho
   escenarios, el resultado de cada mutación y la salida de `test:delivery-sql`.
   Este punto es crítico: es donde se decide qué filas se borran y con qué
   permisos.
2. **Al final:** 2.1, 3.2, las compuertas completas, la documentación y
   `reports/verification.md` con la evidencia.

## Formato del informe en cada punto de control

1. Qué cambiaste, archivo por archivo, con su motivo.
2. Comandos ejecutados, códigos de salida y número de pruebas. Indica de qué línea de
   resumen sale cada número.
3. Desviaciones del diseño o contradicciones encontradas, con evidencia
   (archivo y línea).
4. Riesgos o dudas abiertas.
5. Qué queda pendiente de `tasks.md`.
