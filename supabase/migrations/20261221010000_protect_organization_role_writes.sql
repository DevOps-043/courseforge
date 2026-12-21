-- La autoridad local de roles solo se escribe desde los escritores de servidor.
begin;

revoke insert, update, delete, truncate, trigger
  on table public.organization_user_roles from public, anon, authenticated;
grant select, insert, update on table public.organization_user_roles to service_role;

drop policy if exists org_insert_organization_user_roles on public.organization_user_roles;
drop policy if exists org_update_organization_user_roles on public.organization_user_roles;

-- Defensa adicional ante grants o políticas permisivas incorporados posteriormente.
drop policy if exists organization_roles_server_only_insert on public.organization_user_roles;
create policy organization_roles_server_only_insert on public.organization_user_roles
  as restrictive for insert to anon, authenticated with check (false);

drop policy if exists organization_roles_server_only_update on public.organization_user_roles;
create policy organization_roles_server_only_update on public.organization_user_roles
  as restrictive for update to anon, authenticated using (false) with check (false);

drop policy if exists organization_roles_server_only_delete on public.organization_user_roles;
create policy organization_roles_server_only_delete on public.organization_user_roles
  as restrictive for delete to anon, authenticated using (false);

commit;
