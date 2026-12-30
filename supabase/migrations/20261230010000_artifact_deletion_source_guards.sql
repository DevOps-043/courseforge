-- Permitir invalidaciones durante el borrado confirmado sin revalidar el temario eliminado.
-- Reversión: restaurar ambos cuerpos desde 20261120010000 en una nueva migración,
-- manteniendo SECURITY INVOKER, search_path vacío y REVOKE. Reintroduce el bloqueo
-- del borrado documental. No restaura cursos eliminados: requieren respaldo.
begin;

create or replace function public.guard_course_source_material_generation() returns trigger
language plpgsql security invoker set search_path='' as $$
declare settings public.course_source_settings;
begin
  -- La invalidación no genera ni aprueba contenido. Los cambios sustantivos
  -- y los reintentos que solo escriben updated_at conservan la validación.
  -- El no-op ya marcado solo se admite en invalidaciones desde otro trigger.
  if tg_op='UPDATE' then
    if (new.upstream_dirty is distinct from old.upstream_dirty
        or new.upstream_dirty_source is distinct from old.upstream_dirty_source
        or (new.upstream_dirty is true and pg_trigger_depth()>1
          and to_jsonb(new)=to_jsonb(old)))
      and (to_jsonb(new)-array['upstream_dirty','upstream_dirty_source','updated_at'])
        = (to_jsonb(old)-array['upstream_dirty','upstream_dirty_source','updated_at']) then
      return new;
    end if;
  end if;
  select * into settings from public.course_source_settings where artifact_id=new.artifact_id;
  if not found or settings.policy='WEB_ONLY' then return new; end if;
  if new.state in ('PHASE3_GENERATING','PHASE3_APPROVED') then perform public.course_source_all_material_context(new.artifact_id,settings.organization_id,null); end if;
  if new.state='PHASE3_APPROVED' then perform public.assert_course_source_publication(new.artifact_id); end if;
  return new;
end $$;

create or replace function public.guard_course_source_curation_approval() returns trigger
language plpgsql security invoker set search_path='' as $$
declare settings public.course_source_settings;
begin
  -- La invalidación no genera ni aprueba contenido. Los cambios sustantivos
  -- y los reintentos que solo escriben updated_at conservan la validación.
  -- El no-op ya marcado solo se admite en invalidaciones desde otro trigger.
  if tg_op='UPDATE' then
    if (new.upstream_dirty is distinct from old.upstream_dirty
        or new.upstream_dirty_source is distinct from old.upstream_dirty_source
        or (new.upstream_dirty is true and pg_trigger_depth()>1
          and to_jsonb(new)=to_jsonb(old)))
      and (to_jsonb(new)-array['upstream_dirty','upstream_dirty_source','updated_at'])
        = (to_jsonb(old)-array['upstream_dirty','upstream_dirty_source','updated_at']) then
      return new;
    end if;
  end if;
  select * into settings from public.course_source_settings where artifact_id=new.artifact_id;
  if new.state='PHASE2_APPROVED' and found and settings.policy is distinct from 'WEB_ONLY' then
    perform public.course_source_all_material_context(new.artifact_id,settings.organization_id,null);
    select coalesce((to_jsonb(s)->>'content_version')::integer,0) into new.syllabus_content_version from public.syllabus s where artifact_id=new.artifact_id;
    new.syllabus_content_version:=coalesce(new.syllabus_content_version,0);
  end if;
  return new;
end $$;

revoke all on function public.guard_course_source_material_generation(),
  public.guard_course_source_curation_approval() from public,anon,authenticated;

commit;
