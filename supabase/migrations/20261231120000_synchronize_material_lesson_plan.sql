-- Architect. Aplicar antes del worker consumidor; no ejecuta generación ni elimina contenido.
-- Locks: plan -> paquete -> lección, compatibles con la invalidación desde Plan.
-- Reejecutable. La aplicación anterior puede
-- seguir leyendo las tablas; para revertir el comportamiento, revertir el consumidor.
begin;
alter table public.material_lessons add column if not exists plan_snapshot jsonb;

create or replace function public.synchronize_material_lesson_plan(
  p_materials_id uuid,p_version integer,p_lesson uuid,p_iteration integer,p_plan jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare parent public.materials; lesson public.material_lessons; current_plan jsonb; target_artifact uuid;
  types text[]; quiz jsonb; changed boolean; objective_changed boolean; component record;
  previous_component jsonb; next_component jsonb;
begin
  select artifact_id into target_artifact from public.materials where id=p_materials_id;
  if not found then raise exception 'MATERIAL_PLAN_CHANGED'; end if;
  perform 1 from public.instructional_plans where artifact_id=target_artifact and state='STEP_APPROVED' for share;
  if not found then raise exception 'MATERIAL_PLAN_CHANGED'; end if;
  select * into parent from public.materials where id=p_materials_id for update;
  if not found or parent.artifact_id is distinct from target_artifact or parent.version is distinct from p_version or parent.state<>'PHASE3_GENERATING' then
    raise exception 'MATERIAL_PLAN_CHANGED';
  end if;
  select * into lesson from public.material_lessons where id=p_lesson and materials_id=p_materials_id for update;
  if not found or (p_iteration is null and lesson.state='GENERATING')
    or (p_iteration is not null and (lesson.state<>'GENERATING' or lesson.iteration_count is distinct from p_iteration)) then
    raise exception 'MATERIAL_PLAN_CHANGED';
  end if;
  select p into current_plan from public.instructional_plans ip,
    lateral jsonb_array_elements(ip.lesson_plans) p
    where ip.artifact_id=parent.artifact_id and p->>'lesson_id'=regexp_replace(lesson.lesson_id,'-G[0-9]+$','','i');
  if current_plan is null or current_plan is distinct from p_plan then raise exception 'MATERIAL_PLAN_CHANGED'; end if;
  select array_agg(c->>'type' order by ordinal) into types
    from jsonb_array_elements(current_plan->'components') with ordinality items(c,ordinal);
  if coalesce(cardinality(types),0)=0 or current_plan->>'oa_text' is null then raise exception 'MATERIAL_PLAN_CHANGED'; end if;
  quiz:=coalesce(nullif(current_plan->'quiz_spec','null'::jsonb),'{"min_questions":3,"max_questions":5,"types":["MULTIPLE_CHOICE","TRUE_FALSE"]}'::jsonb);
  objective_changed:=lesson.oa_text is distinct from current_plan->>'oa_text'
    or lesson.lesson_title is distinct from current_plan->>'lesson_title';
  changed:=objective_changed or lesson.expected_components is distinct from types
    or lesson.quiz_spec is distinct from quiz
    or lesson.module_title is distinct from current_plan->>'module_title'
    or lesson.module_id is distinct from coalesce(nullif(current_plan->>'module_id',''),lesson.module_id)
    or lesson.requires_demo_guide is distinct from (coalesce((current_plan->>'requires_demo_guide')::boolean,false) or 'DEMO_GUIDE'=any(types))
    or (lesson.plan_snapshot is not null and lesson.plan_snapshot is distinct from current_plan);
  if changed then
    -- Sin borrar contenido ni MP4: lo afectado queda explícitamente pendiente.
    for component in select id,type from public.material_components where material_lesson_id=lesson.id loop
      select c into next_component from jsonb_array_elements(current_plan->'components') c where c->>'type'=component.type;
      select c into previous_component from jsonb_array_elements(coalesce(lesson.plan_snapshot->'components','[]')) c where c->>'type'=component.type;
      if component.type=any(types) and (objective_changed
        or (component.type='QUIZ' and lesson.quiz_spec is distinct from quiz)
        or (lesson.plan_snapshot is not null and previous_component is distinct from next_component)) then
        update public.material_components set assets=coalesce(assets,'{}')||'{"material_plan_requires_generation":true}'::jsonb
          where id=component.id;
      end if;
    end loop;
    update public.material_lessons set
      lesson_title=current_plan->>'lesson_title',module_title=current_plan->>'module_title',
      module_id=coalesce(nullif(current_plan->>'module_id',''),lesson.module_id),
      oa_text=current_plan->>'oa_text',expected_components=types,quiz_spec=quiz,
      requires_demo_guide=coalesce((current_plan->>'requires_demo_guide')::boolean,false) or 'DEMO_GUIDE'=any(types),
      state=case when p_iteration is null then 'PENDING' else state end,
      dod='{"control3_consistency":"PENDING","control4_sources":"PENDING","control5_quiz":"PENDING","errors":[]}'::jsonb,
      plan_snapshot=current_plan,updated_at=now() where id=lesson.id returning * into lesson;
    update public.materials set qa_decision=null,updated_at=now() where id=parent.id;
  elsif lesson.plan_snapshot is null then
    update public.material_lessons set plan_snapshot=current_plan where id=lesson.id returning * into lesson;
  end if;
  return to_jsonb(lesson);
end $$;

create or replace function public.commit_material_generation_for_plan(
  p_materials_id uuid,p_version integer,p_lesson_id uuid,p_iteration integer,
  p_rows jsonb,p_success boolean,p_error text,p_plan jsonb
) returns boolean language plpgsql security invoker set search_path='' as $$
declare parent public.materials; lesson public.material_lessons; current_plan jsonb; target_artifact uuid;
begin
  select artifact_id into target_artifact from public.materials where id=p_materials_id;
  if not found then return false; end if;
  perform 1 from public.instructional_plans where artifact_id=target_artifact and state='STEP_APPROVED' for share;
  if not found then raise exception 'MATERIAL_PLAN_CHANGED'; end if;
  select * into parent from public.materials where id=p_materials_id for update;
  if not found or parent.artifact_id is distinct from target_artifact or parent.version is distinct from p_version or parent.state<>'PHASE3_GENERATING' then return false; end if;
  select * into lesson from public.material_lessons where id=p_lesson_id and materials_id=p_materials_id for update;
  if not found or lesson.state<>'GENERATING' or lesson.iteration_count is distinct from p_iteration then return false; end if;
  select p into current_plan from public.instructional_plans ip,lateral jsonb_array_elements(ip.lesson_plans) p
    where ip.artifact_id=parent.artifact_id and p->>'lesson_id'=regexp_replace(lesson.lesson_id,'-G[0-9]+$','','i');
  if current_plan is null or current_plan is distinct from p_plan or lesson.plan_snapshot is distinct from p_plan then
    raise exception 'MATERIAL_PLAN_CHANGED';
  end if;
  return public.commit_material_generation(p_materials_id,p_version,p_lesson_id,p_iteration,p_rows,p_success,p_error);
end $$;

revoke all on function public.synchronize_material_lesson_plan(uuid,integer,uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.commit_material_generation_for_plan(uuid,integer,uuid,integer,jsonb,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.synchronize_material_lesson_plan(uuid,integer,uuid,integer,jsonb) to service_role;
grant execute on function public.commit_material_generation_for_plan(uuid,integer,uuid,integer,jsonb,boolean,text,jsonb) to service_role;

-- Los componentes retirados del plan conservan su contenido; no son publicables.
create or replace function public.assert_course_source_publication(p_artifact uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare mode text; org uuid;
begin
  if not exists(select 1 from public.course_source_settings where artifact_id=p_artifact and policy is distinct from 'WEB_ONLY') then return; end if;
  select organization_id into org from public.course_source_settings where artifact_id=p_artifact;
  perform public.course_source_all_material_context(p_artifact,org,null);
  if exists(select 1 from public.artifacts a where a.id=p_artifact and (coalesce((a.generation_metadata->>'source_configuration_dirty')::boolean,false)
    or not public.course_source_receipt_valid(a.source_evidence_id,a.id,'BASE',jsonb_build_object('nombres',to_jsonb(a)->'nombres','objetivos',to_jsonb(a)->'objetivos','descripcion',to_jsonb(a)->'descripcion'))))
    or exists(select 1 from public.syllabus s where s.artifact_id=p_artifact and (s.upstream_dirty or not public.course_source_receipt_valid(s.source_evidence_id,s.artifact_id,'SYLLABUS',s.modules))) then raise exception 'SOURCE_UPSTREAM_REVIEW_REQUIRED'; end if;
  if to_regclass('public.course_delivery_workspaces') is not null then
    execute 'select document#>>''{config,mode}'' from public.course_delivery_workspaces where artifact_id=$1' into mode using p_artifact;
  end if;
  if mode is distinct from 'SYNCHRONOUS' and exists(select 1 from public.instructional_plans p where p.artifact_id=p_artifact and jsonb_array_length(p.lesson_plans)>0
    and (p.upstream_dirty or not public.course_source_receipt_valid(p.source_evidence_id,p.artifact_id,'PLAN',p.lesson_plans))) then raise exception 'SOURCE_UPSTREAM_REVIEW_REQUIRED'; end if;
  if mode in ('SYNCHRONOUS','HYBRID') then
    perform public.assert_course_source_delivery(p_artifact,'MATERIALS');
    if mode='SYNCHRONOUS' then return; end if;
  end if;
  if not exists(select 1 from public.material_components c join public.material_lessons l on l.id=c.material_lesson_id join public.materials m on m.id=l.materials_id where m.artifact_id=p_artifact and c.type=any(l.expected_components))
    or exists(select 1 from public.material_components c join public.material_lessons l on l.id=c.material_lesson_id join public.materials m on m.id=l.materials_id
      where m.artifact_id=p_artifact and c.type=any(l.expected_components) and (c.assets->>'material_plan_requires_generation'='true'
        or not public.course_source_receipt_valid((c.assets->>'course_source_evidence_id')::uuid,p_artifact,'MATERIALS',c.content,l.lesson_id))) then raise exception 'SOURCE_GENERATION_STALE'; end if;
end $$;
commit;
