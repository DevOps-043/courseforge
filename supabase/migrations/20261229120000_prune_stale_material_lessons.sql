-- Instancia: Supabase de Architect. Requiere 20261121010000_coordinated_material_retries.sql.
-- Al iniciar o reiniciar Materiales, retira las lecciones que ya no pertenecen al plan vigente.
-- Sin esto, una regeneración del Plan dejaba lecciones del plan anterior que fallaban para siempre
-- y bloqueaban el envío a QA y la aprobación.
-- Resguardos: solo con el paquete en PHASE3_GENERATING y la versión esperada; todos los IDs
-- vigentes deben existir ya; ninguna lección retirada puede estar en GENERATING; si alguna
-- lección o componente retirado tiene trabajo de Producción vinculado no se borra nada
-- (MATERIAL_PRUNE_REFERENCED).
-- Repetible. Reversión: drop function public.prune_stale_material_lessons(uuid,integer,text[]);
-- las lecciones ya retiradas no se restauran.
begin;

create or replace function public.prune_stale_material_lessons(p_materials_id uuid,p_version integer,p_lesson_ids text[]) returns integer
language plpgsql security invoker set search_path='' as $$
declare current_materials public.materials; stale uuid[]; components uuid[]; reference record; referenced boolean; removed integer;
begin
  select * into current_materials from public.materials where id=p_materials_id for update;
  if not found or current_materials.version is distinct from p_version or current_materials.state<>'PHASE3_GENERATING' then
    raise exception 'MATERIAL_PRUNE_CONFLICT';
  end if;
  -- Nunca vaciar el paquete por una lista vacía o con IDs que no se acaban de crear.
  if coalesce(cardinality(p_lesson_ids),0)=0
    or (select count(distinct lesson_id) from public.material_lessons where materials_id=p_materials_id and lesson_id=any(p_lesson_ids))
      <> (select count(distinct id) from unnest(p_lesson_ids) id) then
    raise exception 'MATERIAL_PRUNE_CONFLICT';
  end if;
  select coalesce(array_agg(id),'{}') into stale from public.material_lessons
    where materials_id=p_materials_id and not (lesson_id=any(p_lesson_ids));
  if cardinality(stale)=0 then return 0; end if;
  if exists(select 1 from public.material_lessons where id=any(stale) and state='GENERATING') then
    raise exception 'MATERIAL_PRUNE_CONFLICT';
  end if;
  select coalesce(array_agg(id),'{}') into components from public.material_components where material_lesson_id=any(stale);
  for reference in select * from (values
    ('production_jobs','material_lesson_id',false),('production_jobs','material_component_id',true),
    ('production_assets','material_lesson_id',false),('production_assets','material_component_id',true),
    ('production_run_items','material_lesson_id',false),('production_run_items','material_component_id',true),
    ('production_render_batch_items','material_component_id',true),
    ('remotion_template_previews','material_component_id',true),
    ('render_worker_job_runs','material_component_id',true),
    ('standalone_assembly_projects','backing_lesson_id',false),('standalone_assembly_projects','backing_component_id',true),
    ('slide_documents','material_component_id',true),
    ('video_compositions','material_component_id',true),
    ('heygen_platform_operations','material_component_id',true)
  ) refs(table_name,column_name,is_component) loop
    if to_regclass('public.'||reference.table_name) is null then continue; end if;
    execute format('select exists(select 1 from public.%I where %I = any($1))',reference.table_name,reference.column_name)
      into referenced using case when reference.is_component then components else stale end;
    if referenced then raise exception 'MATERIAL_PRUNE_REFERENCED'; end if;
  end loop;
  delete from public.material_components where material_lesson_id=any(stale);
  delete from public.material_lessons where id=any(stale);
  get diagnostics removed = row_count;
  return removed;
end $$;

revoke all on function public.prune_stale_material_lessons(uuid,integer,text[]) from public,anon,authenticated;
grant execute on function public.prune_stale_material_lessons(uuid,integer,text[]) to service_role;

commit;
