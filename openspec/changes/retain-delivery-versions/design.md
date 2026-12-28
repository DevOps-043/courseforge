# Diseño

## Evidencia primaria

- `supabase/migrations/20261026160000_synchronous_course_delivery.sql`:
  - `course_delivery_versions(artifact_id, organization_id, revision, document,
    saved_at)` con clave primaria `(artifact_id, revision)`, RLS activo y solo
    `SELECT, INSERT` para `service_role`;
  - `preserve_course_delivery_version()` (`security invoker`, `search_path = ''`)
    inserta `OLD` con `ON CONFLICT DO NOTHING`. El trigger es
    `BEFORE UPDATE ON course_delivery_workspaces`;
  - `save_course_delivery`, `claim_course_delivery_run` y
    `commit_course_delivery_unit` son `security invoker`; las llama `service_role`.
- `apps/web/src/domains/course-delivery/services/delivery-commands.ts`,
  `previewDeliveryRestore`: es el único lector de la tabla. Exige una revisión menor
  que la actual, del mismo curso y organización, y después: documento y taller
  híbridos, temario aprobado igual, `planApproval` y `materialsApproval` no nulos y
  coherentes con el temario, el plan y los materiales.
- `DeliveryRestorePanel.tsx`: el usuario escribe el número de revisión (1 a la
  actual − 1); no hay lista de revisiones.
- Cada guardado incrementa la revisión en uno, así que las versiones de un curso
  tienen revisiones consecutivas.
- Precedentes:
  - `20261219120000_release_finished_delivery_run_snapshots.sql`: trigger,
    revocación de la función, backfill repetible y nota sobre `VACUUM`;
  - `20261119010000_course_source_structure_trigger_permissions.sql`: función de
    trigger `security definer` con `search_path = ''`, revocada para `public`,
    `anon` y `authenticated`;
  - `scripts/test-delivery-run-snapshot-release.mjs`: pruebas con PGlite como
    `service_role`, incluidas mutaciones.

## Diseño

### 1. Regla de retención

Para cada curso (`artifact_id`) se conserva una versión si cumple al menos una de
estas condiciones:

- es una de las 20 más recientes: `revision > revisión_insertada − 20`;
- es aprobada: `planApproval` y `materialsApproval` del documento son objetos JSON.

«Aprobada» es un superconjunto de lo restaurable: no comprueba coherencia ni
modalidad, para no tener que replicar en SQL la validación de la restauración.
Conservar de más es seguro; podar una versión restaurable no lo sería.

El valor 20 va como constante en la función, con un comentario. Cubre al menos la
última ejecución de un curso pequeño y las ediciones recientes.

### 2. Columna `approved`

`ALTER TABLE course_delivery_versions ADD COLUMN approved boolean NOT NULL DEFAULT false`.

- El trigger calcula `approved` al insertar, desde `OLD.document`:
  `COALESCE(jsonb_typeof(OLD.document->'planApproval') = 'object' AND
  jsonb_typeof(OLD.document->'materialsApproval') = 'object', false)`.
  `COALESCE` es necesario: si falta una de las claves, `jsonb_typeof` devuelve
  `NULL` y la conjunción puede ser `NULL`, que la columna `NOT NULL` rechaza. La
  migración base admite guardar `{}` como documento. Solo es `true` cuando ambas
  aprobaciones son objetos.
- La migración la rellena una vez para las filas existentes con la misma
  expresión.

Así la poda filtra por la clave primaria y una columna booleana, sin leer
documentos de varios MiB en cada guardado.

### 3. Trigger

`preserve_course_delivery_version()` se redefine con `create or replace`:

1. Inserta `OLD` como hoy, añadiendo `approved`, con `ON CONFLICT DO NOTHING`.
2. Borra las versiones del mismo curso con
   `revision <= OLD.revision − 20 AND NOT approved`.
3. `RETURN NEW`, como hoy.

La función pasa a `security definer`, conserva `search_path = ''` y se revoca para
`public`, `anon` y `authenticated`. Todas las referencias van calificadas con
`public.`. No se concede `DELETE` sobre la tabla a ningún rol.

El trigger existente no se recrea: sigue apuntando a la misma función.

### 4. Poda inicial

La migración borra, para cada curso, las versiones con `NOT approved` y una
revisión menor o igual que la máxima conservada del curso − 20. Es repetible: una
segunda ejecución no borra nada más.

### 5. Restauración

El mensaje de `previewDeliveryRestore` cuando no encuentra la revisión pasa a:
«La revisión no está disponible en este curso y organización. Solo se conservan las
20 revisiones más recientes y las que tienen plan y materiales aprobados.» No cambia
ninguna comprobación.

### 6. Medición

La documentación de operación incluye una consulta de solo lectura: número de
versiones, versiones aprobadas y suma de `pg_column_size(document)` por curso y en
total. Sirve para medir antes y después de aplicar la migración, con autorización.

## Alternativas descartadas

- **Conceder `DELETE` a `service_role`.** Permitiría a cualquier código de servidor
  borrar historial, no solo al trigger.
- **Trabajo programado de limpieza.** Añade infraestructura y deja crecer la tabla
  entre ejecuciones.
- **Retención por antigüedad.** Un curso editado con frecuencia acumularía cientos de
  versiones en pocos días; uno abandonado perdería sus versiones recientes.
- **Dejar de versionar los guardados del job.** Cambia el contrato del trigger y
  las RPC, y pierde la última versión anterior a cada guardado.
- **Calcular «aprobada» en cada poda leyendo el documento.** Leería documentos
  grandes en cada guardado.

## Verificación

Pruebas SQL con PGlite como `service_role`, con el estilo de
`scripts/test-delivery-run-snapshot-release.mjs`:

1. Con 30 guardados sin aprobación, quedan exactamente las 20 versiones más
   recientes.
2. Una versión aprobada antigua se conserva aunque quede fuera de las 20.
3. `approved` se calcula al insertar: verdadero solo con ambas aprobaciones como
   objetos; falso con aprobaciones `null`, con una sola aprobación y con documentos
   sin esas claves (incluido `{}`), tanto en el trigger como en el relleno.
4. La poda inicial deja las 20 más recientes y las aprobadas de cada curso, y una
   segunda ejecución no borra nada más.
5. La poda de un curso no afecta a las versiones de otro.
6. `service_role` sigue sin `DELETE` sobre la tabla, y `anon` y `authenticated` no
   pueden ejecutar la función.
7. `save_course_delivery` y `commit_course_delivery_unit` siguen funcionando como
   `service_role` con la función nueva.
8. Mutaciones: sin el filtro `NOT approved`, sin el filtro por curso, con
   `security invoker` y sin la revocación, la suite falla.

Pruebas del dominio:

9. `previewDeliveryRestore` devuelve el mensaje nuevo cuando la revisión no existe.

Compuertas: `test:delivery-sql`, `test:course-delivery`, `test:security-boundaries`,
`lint`, `typecheck`, `openspec:validate`, `docs:check` y `git diff --check`.

## Reversión

Una migración de reversión restaura la función anterior (`security invoker`, sin
poda ni `approved`) y puede eliminar la columna. Las versiones podadas **no** se
recuperan: la poda inicial es irreversible y debe aplicarse con autorización.
