-- Instancia: Supabase de Architect. Propietario esperado de migraciones y función: postgres.
-- Requiere 20261026160000_synchronous_course_delivery.sql. Aplicar solo con autorización:
-- la poda borra historial de forma irreversible; respaldar y medir antes de aplicarla.
-- Conserva las 20 revisiones recientes y todas las que tienen ambas aprobaciones como objetos.
-- No cambia RLS ni concede DELETE a roles de aplicación: la función del trigger usa al propietario.
begin;

alter table public.course_delivery_versions
  add column if not exists approved boolean not null default false;

-- Repetible. Las claves ausentes producen NULL SQL y deben marcarse como no aprobadas.
update public.course_delivery_versions
  set approved = coalesce((jsonb_typeof(document->'planApproval') = 'object'
    and jsonb_typeof(document->'materialsApproval') = 'object'), false);

create or replace function public.preserve_course_delivery_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- Ventana de revisiones recientes por curso; las aprobadas se conservan sin límite.
  versiones_recientes constant integer := 20;
begin
  insert into public.course_delivery_versions(artifact_id, organization_id, revision, document, approved)
    values (old.artifact_id, old.organization_id, old.revision, old.document,
      coalesce((jsonb_typeof(old.document->'planApproval') = 'object'
        and jsonb_typeof(old.document->'materialsApproval') = 'object'), false))
    on conflict do nothing;

  delete from public.course_delivery_versions
    where artifact_id = old.artifact_id
      and revision <= old.revision - versiones_recientes
      and not approved;
  return new;
end $$;

revoke all on function public.preserve_course_delivery_version() from public, anon, authenticated;

-- Poda inicial por curso, usando la máxima revisión conservada. La segunda aplicación
-- no elimina más filas. El trigger existente sigue enlazado a la misma función.
delete from public.course_delivery_versions as version
  using (select artifact_id, max(revision) as ultima_revision
    from public.course_delivery_versions group by artifact_id) as curso
  where version.artifact_id = curso.artifact_id
    and version.revision <= curso.ultima_revision - 20
    and not version.approved;

commit;
-- El espacio se reutiliza tras VACUUM; no se fuerza VACUUM FULL.
-- Reversión: otra migración restaura la función SECURITY INVOKER anterior, sin poda,
-- y puede eliminar approved. Eso no recupera las versiones borradas: requieren respaldo.
