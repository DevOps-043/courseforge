-- Architect: corregir una lección también invalida la aprobación de su paquete.
-- Conserva firmas, versión, contenido histórico y permisos de las operaciones previas.
begin;
create or replace function public.reserve_material_lesson_retry(
  p_materials_id uuid, p_version integer, p_lesson uuid, p_iteration integer
)
returns integer language plpgsql security invoker set search_path = '' as $$
declare parent public.materials; lesson public.material_lessons;
begin
  select * into parent from public.materials where id=p_materials_id for update;
  if parent.id is null or parent.version is distinct from p_version
    or parent.state not in ('PHASE3_GENERATING','PHASE3_NEEDS_FIX','PHASE3_REJECTED','PHASE3_READY_FOR_QA','PHASE3_APPROVED')
    then raise exception 'MATERIAL_RETRY_CONFLICT'; end if;
  select * into lesson from public.material_lessons where id=p_lesson and materials_id=p_materials_id for update;
  if lesson.id is null or lesson.state not in ('GENERATED','APPROVABLE','NEEDS_FIX','BLOCKED')
    or lesson.iteration_count is distinct from p_iteration
    or lesson.iteration_count>=lesson.max_iterations then raise exception 'MATERIAL_RETRY_CONFLICT'; end if;
  if (select count(*) from public.material_lessons where materials_id=p_materials_id and state='GENERATING')>=2
    then raise exception 'MATERIAL_RETRY_CAPACITY'; end if;

  update public.material_lessons set state='GENERATING',iteration_count=iteration_count+1,
    dod='{"control3_consistency":"PENDING","control4_sources":"PENDING","control5_quiz":"PENDING","errors":[]}'::jsonb,
    updated_at=now() where id=p_lesson;
  update public.materials set state='PHASE3_GENERATING',qa_decision=null,updated_at=now() where id=p_materials_id;
  return lesson.iteration_count+1;
end $$;

create or replace function public.mark_material_lesson_for_fix(
  p_materials_id uuid, p_version integer, p_lesson uuid, p_iteration integer
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare parent public.materials; lesson public.material_lessons;
begin
  -- Mismo orden de locks que reserva, cierre y commit de generación.
  select * into parent from public.materials where id=p_materials_id for update;
  if parent.id is null or parent.version is distinct from p_version
    or parent.state not in ('PHASE3_GENERATING','PHASE3_NEEDS_FIX','PHASE3_REJECTED','PHASE3_READY_FOR_QA','PHASE3_APPROVED')
    then raise exception 'MATERIAL_RETRY_CONFLICT'; end if;
  select * into lesson from public.material_lessons where id=p_lesson and materials_id=p_materials_id for update;
  if lesson.id is null or lesson.state not in ('GENERATED','APPROVABLE','NEEDS_FIX')
    or lesson.iteration_count is distinct from p_iteration then raise exception 'MATERIAL_RETRY_CONFLICT'; end if;

  update public.material_lessons set state='NEEDS_FIX',
    dod='{"control3_consistency":"PENDING","control4_sources":"PENDING","control5_quiz":"PENDING","errors":[]}'::jsonb,
    updated_at=now() where id=p_lesson;
  update public.materials set
    state=case when exists(select 1 from public.material_lessons where materials_id=p_materials_id and state='GENERATING')
      then 'PHASE3_GENERATING' else 'PHASE3_NEEDS_FIX' end,
    qa_decision=null,updated_at=now() where id=p_materials_id;
  return true;
end $$;

revoke all on function public.reserve_material_lesson_retry(uuid,integer,uuid,integer) from public,anon,authenticated;
revoke all on function public.mark_material_lesson_for_fix(uuid,integer,uuid,integer) from public,anon,authenticated;
grant execute on function public.reserve_material_lesson_retry(uuid,integer,uuid,integer) to service_role;
grant execute on function public.mark_material_lesson_for_fix(uuid,integer,uuid,integer) to service_role;
commit;
