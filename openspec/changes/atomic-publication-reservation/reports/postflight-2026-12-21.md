# Postflight de migraciones manuales — TD-26 / TD-28

- **Fecha:** 2026-12-21, continuación posterior a la aplicación manual.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`;
  Netlify sigue indicando `Published main@5d30633` en `soflia-coursegen`.
- **Ambiente:** Supabase «SofLIA - Engine», proyecto `emsjctbdevufloxntjll`,
  rama `main`, `PRODUCTION`.
- **Precedencia:** el usuario confirma que aplicó `20261221010000` y después
  `20261221020000`, ambas correctamente. La secuencia es evidencia declarada;
  el catálogo no acredita por sí mismo fecha ni orden de ejecución.
- **Pasos:** ejecutar únicamente los SELECT siguientes en el editor SQL;
  leer los resultados antes de pasar al siguiente. No se invocaron escritores RPC.
- **Esperado:** funciones y columna presentes, trigger habilitado, políticas
  restrictivas, RLS activo, escrituras reservadas al servidor y EXECUTE de las
  dos RPC concedido a `service_role`, retirado a `anon`/`authenticated`.

## 1. Funciones

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as argumentos,
  p.prosecdef as security_definer, p.proconfig,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'guard_publication_draft_revision','save_publication_draft',
  'reserve_publication_outbox','release_finished_delivery_run_snapshot')
order by p.proname;
```

**Observado:** 4 filas. Para las cuatro funciones: `security_definer = false`,
`proconfig = ["search_path=\"\""]`, `anon_execute = false`,
`authenticated_execute = false`.

Firmas presentes:

- `guard_publication_draft_revision()`.
- `release_finished_delivery_run_snapshot()`.
- `save_publication_draft(uuid, uuid, jsonb)`.
- `reserve_publication_outbox(uuid, uuid, uuid, bigint, bigint, timestamp with time zone, jsonb, text, text, uuid)`.

La columna `service_execute` del primer resultado quedó fuera del área visible;
se comprobó separadamente para ambas RPC en el SELECT 4, sin inferir su valor.

## 2. Permisos de tabla y columna

```sql
select t.tabla, r.rol,
  has_table_privilege(r.rol,'public.'||t.tabla,'SELECT') as lectura,
  (has_table_privilege(r.rol,'public.'||t.tabla,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
    or has_any_column_privilege(r.rol,'public.'||t.tabla,'INSERT,UPDATE')) as alguna_escritura,
  (has_table_privilege(r.rol,'public.'||t.tabla,'INSERT')
    and has_table_privilege(r.rol,'public.'||t.tabla,'UPDATE')) as insert_y_update
from (values ('organization_user_roles'),('publication_requests')) t(tabla)
cross join (values ('anon'),('authenticated'),('service_role')) r(rol)
order by t.tabla,r.rol;
```

**Observado literal:** 6 filas:

| tabla | rol | lectura | alguna_escritura | insert_y_update |
|---|---|---|---|---|
| organization_user_roles | anon | true | false | false |
| organization_user_roles | authenticated | true | false | false |
| organization_user_roles | service_role | true | true | true |
| publication_requests | anon | true | false | false |
| publication_requests | authenticated | true | false | false |
| publication_requests | service_role | true | true | true |

Los valores de lectura son grants; no prueban acceso a filas bajo RLS.
Los permisos de escritura consultados incluyen grants de columna e implícitos
heredados de PUBLIC para los roles comprobados.

## 3. Políticas

```sql
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname='public' and (
  (tablename='organization_user_roles' and policyname like 'organization_roles_server_only_%')
  or (tablename='publication_requests' and policyname like 'publication_server_only_%')
) order by tablename,cmd;
```

**Observado:** 6 filas, todas `RESTRICTIVE` y `{anon,authenticated}`:

| Prefijo de política | Sufijo / cmd | qual | with_check |
|---|---|---|---|
| organization_roles_server_only_ | delete / DELETE | false | NULL |
| organization_roles_server_only_ | insert / INSERT | NULL | false |
| organization_roles_server_only_ | update / UPDATE | false | false |
| publication_server_only_ | delete / DELETE | false | NULL |
| publication_server_only_ | insert / INSERT | NULL | false |
| publication_server_only_ | update / UPDATE | false | false |

## 4. Columna, trigger, RLS y RPC del servidor

```sql
select 'trigger' as objeto,tgname as nombre,tgenabled::text as estado
from pg_trigger where tgrelid='public.publication_requests'::regclass
  and tgname='zz_publication_draft_revision'
union all
select 'columna',column_name,data_type||' / nullable='||is_nullable||' / default='||column_default
from information_schema.columns where table_schema='public'
  and table_name='publication_requests' and column_name='draft_revision'
union all
select 'RLS',relname,relrowsecurity::text from pg_class
where oid in ('public.publication_requests'::regclass,'public.organization_user_roles'::regclass)
union all
select 'EXECUTE service_role',proname,has_function_privilege('service_role',oid,'EXECUTE')::text
from pg_proc where oid in (
  to_regprocedure('public.save_publication_draft(uuid,uuid,jsonb)'),
  to_regprocedure('public.reserve_publication_outbox(uuid,uuid,uuid,bigint,bigint,timestamptz,jsonb,text,text,uuid)'));
```

**Observado literal:** 6 filas:

| objeto | nombre | estado |
|---|---|---|
| trigger | zz_publication_draft_revision | O |
| columna | draft_revision | bigint / nullable=NO / default=0 |
| RLS | publication_requests | true |
| RLS | organization_user_roles | true |
| EXECUTE service_role | save_publication_draft | true |
| EXECUTE service_role | reserve_publication_outbox | true |

## 5. Definición del trigger, CHECK y políticas retiradas

```sql
select 'trigger' as objeto,pg_get_triggerdef(oid) as detalle
from pg_trigger where tgrelid='public.publication_requests'::regclass
  and tgname='zz_publication_draft_revision'
union all
select 'check',pg_get_constraintdef(oid) from pg_constraint
where conrelid='public.publication_requests'::regclass and contype='c'
  and pg_get_constraintdef(oid) like '%draft_revision%'
union all
select 'politicas_anteriores',count(*)::text from pg_policies
where schemaname='public' and policyname in (
  'org_insert_organization_user_roles','org_update_organization_user_roles',
  'org_insert_publication_requests','org_update_publication_requests');
```

**Observado literal:** 3 filas:

- `CREATE TRIGGER zz_publication_draft_revision BEFORE INSERT OR UPDATE ON public.publication_requests FOR EACH ROW EXECUTE FUNCTION guard_publication_draft_revision()`.
- `CHECK (((draft_revision >= 0) AND (draft_revision <= '9007199254740991'::bigint)))`.
- `politicas_anteriores = 0`.

**Veredicto: Aceptado** para catálogo y permisos efectivos inspeccionados de ambas
migraciones. **AMB-HYB-01 queda resuelto en ese alcance.** La concurrencia TD-28
requiere una prueba aparte: este postflight no demuestra HTTP 409 ni reserva única.
No cierra TD-26 ni acredita el cuerpo completo de todas las funciones, el historial
de migraciones o efectos de producción no observados. No hubo SQL de escritura.

Validación local antes del commit: `npm run docs:check` salida 0 (634 documentos),
`npm run openspec:validate` salida 0 (94/94), `npm run verify:harness` salida 0
(44 aprobadas, 0 fallas, 1 omitida porque el entorno no permite enlaces).
El arnés usó TEMP/TMP de proceso en `.tmp/qa-hybrid-temp`, sin cambios persistentes.
