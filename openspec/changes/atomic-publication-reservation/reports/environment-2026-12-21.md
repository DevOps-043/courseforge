# Preflight de ambiente y bloqueo de TD-28

**Continuación posterior:** el usuario aplicó ambas migraciones en el orden
requerido. El [postflight de catálogo y permisos](postflight-2026-12-21.md)
resultó Aceptado y resuelve AMB-HYB-01 en ese alcance. El corte inicial siguiente
se conserva como evidencia histórica; no representa el catálogo actual.

Fecha: 2026-12-21. Commit desplegado:
`5d3063334bd538cba56c9b388c1eb5c91169d5c1`.
[Deploy publicado de Courseforge](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).

## Pasos, expectativas y resultados

Se inspeccionó el panel autenticado de Netlify, proyecto `soflia-coursegen`,
repositorio `DevOps-043/courseforge`. Indicó `Published main@5d30633`.
Se contrastaron los commits mínimos contra el SHA publicado mediante Git local:

| Commit requerido | `git merge-base --is-ancestor <commit> 5d3063334bd538cba56c9b388c1eb5c91169d5c1` |
|---|---:|
| `fa05c77d` (TD-32) | 0 |
| `bd113499` (TD-33) | 0 |
| `74fb9d98` (TD-34) | 0 |
| `0d5fb688` (TD-28) | 0 |

**Veredicto del requisito de código:** Aceptado. Esto no prueba migraciones ni CI.

En el editor autenticado de Supabase «SofLIA - Engine», proyecto
`emsjctbdevufloxntjll`, rama `main` marcada `PRODUCTION`, se ejecutó:

```sql
select version, name from supabase_migrations.schema_migrations
where version in ('20261219120000', '20261221010000', '20261221020000')
order by version;
```

**Esperado:** tres versiones correspondientes a las migraciones del acta.
**Observado literal:** `0 rows`, `Success. No rows returned`.
La consulta no acredita un orden cronológico de aplicación ni descarta ejecución manual.

Para contrastar objetos de las migraciones locales sin ejecutar sus escritores:

```sql
select
  to_regprocedure('public.guard_publication_draft_revision()') as guardia_td28,
  to_regprocedure('public.save_publication_draft(uuid,uuid,jsonb)') as guardado_td28,
  (select count(*) from information_schema.columns
   where table_schema='public' and table_name='publication_requests'
     and column_name='draft_revision') as columnas_revision,
  (select count(*) from pg_policies
   where schemaname='public' and tablename='organization_user_roles'
     and policyname like 'organization_roles_server_only_%') as politicas_td26;
```

**Esperado:** ambas funciones presentes, una columna y tres políticas.
**Observado literal:** una fila:

| guardia_td28 | guardado_td28 | columnas_revision | politicas_td26 |
|---|---|---:|---:|
| `NULL` | `NULL` | 0 | 0 |

Un SELECT previo sobre los catálogos de funciones, columna y políticas devolvió
`0 rows`. Al preparar el siguiente SELECT, el reemplazo parcial del editor
produjo `ERROR: 42601: syntax error at or near "public"`. Se descartó ese intento,
se reemplazó el documento completo, se inspeccionó su texto visible y se repitió
la consulta; la tabla anterior es la ejecución corregida. Solo se ejecutaron SELECT.

H-09 sí cumple sus tres consultas; véase
[el postflight de retención](../../release-finished-delivery-snapshots/reports/verification.md).
No se contrastó la conexión de Netlify con este proyecto SQL mediante secretos
ni variables privadas. Las conclusiones SQL se limitan al proyecto identificado.

## Hallazgo AMB-HYB-01 — precondiciones SQL incompletas

- **Prioridad:** alta para habilitar las pruebas de publicación.
- **Reproducción:** abrir el proyecto y rama anteriores; ejecutar los dos SELECT
  de este informe. El historial devuelve cero filas y faltan los objetos indicados.
- **Impacto observado:** no se acredita la instalación de `20261221010000` ni
  `20261221020000`; faltan objetos que ambas deben crear. No se acredita su orden.
  El código publicado contiene TD-28, pero el proyecto SQL inspeccionado no tiene
  la columna y las funciones que espera. No se invocaron rutas para provocar fallos.
- **Siguiente paso:** el responsable del ambiente debe contrastar que este proyecto
  es el asociado al despliegue y coordinar la aplicación autorizada de las
  migraciones faltantes y su postflight. Esta sesión no aplica ni repara SQL.
- **Veredicto de precondiciones:** **Falla** en el proyecto SQL inspeccionado.

## Prueba TD-28

- **Pasos previstos:** dos guardados/reservas concurrentes del mismo borrador QA;
  inventario histórico de solicitudes incoherentes mediante SELECT.
- **Esperado:** HTTP 409 para revisión obsoleta y una única reserva despachada;
  listado histórico sin modificar filas.
- **Observado:** **no ejecutado**. La concurrencia de publicación está bloqueada
  por ausencia de los objetos de `20261221020000`. No hay códigos HTTP de
  concurrencia que informar. El inventario histórico sí se ejecutó después de
  identificar Pulsehub y Soflia como organizaciones QA autorizadas (véase abajo).
- **Veredicto:** **No ejecutado**.

## Inventario histórico QA (SELECT ejecutado)

El usuario indicó Pulsehub y Soflia. Primero se consultaron exclusivamente los
dos cursos autorizados; después se amplió el SELECT a sus dos organizaciones:

```sql
select p.id, p.artifact_id, p.status, p.publish_step
from public.publication_requests p
join public.artifacts a on a.id = p.artifact_id
where a.organization_id in (
  select organization_id from public.artifacts
  where id in ('8a400bd5-afda-4541-b742-0df2f5417823',
               '4047ad33-da73-445b-bdda-4f1aa69ac878')
)
and p.publish_step in ('QUEUED','RUNNING') and p.status <> 'READY'
order by p.artifact_id, p.id;
```

**Esperado:** listar solicitudes incoherentes sin modificarlas.
**Observado literal, en ambos alcances:** `0 rows`, `Success. No rows returned`.
El límite de la UI era 100 filas; al devolver cero no hay filas truncadas.
No se evalúan otras organizaciones ni otros criterios de incoherencia.

Para descartar que el subquery quedara vacío por IDs ausentes se ejecutó:

```sql
select id, organization_id from public.artifacts
where id in ('8a400bd5-afda-4541-b742-0df2f5417823',
             '4047ad33-da73-445b-bdda-4f1aa69ac878') order by id;
```

**Observado literal:** dos filas:

| id | organization_id |
|---|---|
| `4047ad33-da73-445b-bdda-4f1aa69ac878` | `d82656f8-f0d2-4ab2-bc5a-58930d387647` |
| `8a400bd5-afda-4541-b742-0df2f5417823` | `550e8400-e29b-41d4-a716-446655440000` |

**Veredicto del inventario:** Aceptado en el alcance QA indicado. No acredita
concurrencia ni reserva única, ni autoriza reconciliaciones o escrituras.

No se activó `HYBRID_PUBLICATION_ENABLED`; no hubo despliegues, push, escrituras
SQL de negocio ni correcciones en caliente.
