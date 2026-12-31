-- Architect. Alinea el emparejamiento lección-plan de los RPC de sincronización con
-- matchesLesson/findPlanDetails del worker (materials-generation-helpers.ts): ID normalizado
-- (sin espacios ni sufijo -G<n>, ignorando "undefined"/"null"); si falta en cualquiera de los
-- dos lados, título normalizado; gana el primer elemento del plan. Antes solo se comparaba el
-- lesson_id exacto y una lección emparejada por título fallaba siempre con MATERIAL_PLAN_CHANGED.
-- Reejecutable. No modifica datos. Para revertir, reaplicar 20261231120000.
begin;

create or replace function public.material_lesson_reference(p_value text) returns text
language sql immutable set search_path='' as $$
  select case when lower(coalesce(ref,'')) in ('','undefined','null') then null else ref end
  from (select regexp_replace(btrim(p_value),'-G[0-9]+$','','i') as ref) normalized
$$;

-- Equivale a NFD + quitar diacríticos + colapsar espacios + minúsculas para el alfabeto español.
create or replace function public.material_lesson_title_key(p_value text) returns text
language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(translate(coalesce(p_value,''),
    'ÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÄËÏÖáéíóúüñàèìòùâêîôûäëïö','AEIOUUNAEIOUAEIOUAEIOaeiouunaeiouaeiouaeio'),'\s+',' ','g')))
$$;

create or replace function public.material_lesson_plan_for(p_plans jsonb,p_lesson_id text,p_lesson_title text) returns jsonb
language sql immutable set search_path='' as $$
  select item.p from jsonb_array_elements(case when jsonb_typeof(p_plans)='array' then p_plans else '[]'::jsonb end)
    with ordinality item(p,ordinal)
  where case
    when public.material_lesson_reference(item.p->>'lesson_id') is not null and public.material_lesson_reference(p_lesson_id) is not null
      then public.material_lesson_reference(item.p->>'lesson_id')=public.material_lesson_reference(p_lesson_id)
    else public.material_lesson_title_key(item.p->>'lesson_title')<>''
      and public.material_lesson_title_key(item.p->>'lesson_title')=public.material_lesson_title_key(p_lesson_title)
  end
  order by item.ordinal limit 1
$$;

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
  select public.material_lesson_plan_for(ip.lesson_plans,lesson.lesson_id,lesson.lesson_title) into current_plan
    from public.instructional_plans ip where ip.artifact_id=parent.artifact_id;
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
  select public.material_lesson_plan_for(ip.lesson_plans,lesson.lesson_id,lesson.lesson_title) into current_plan
    from public.instructional_plans ip where ip.artifact_id=parent.artifact_id;
  if current_plan is null or current_plan is distinct from p_plan or lesson.plan_snapshot is distinct from p_plan then
    raise exception 'MATERIAL_PLAN_CHANGED';
  end if;
  return public.commit_material_generation(p_materials_id,p_version,p_lesson_id,p_iteration,p_rows,p_success,p_error);
end $$;

revoke all on function public.material_lesson_plan_for(jsonb,text,text) from public,anon,authenticated;
revoke all on function public.material_lesson_reference(text) from public,anon,authenticated;
revoke all on function public.material_lesson_title_key(text) from public,anon,authenticated;
grant execute on function public.material_lesson_plan_for(jsonb,text,text) to service_role;
grant execute on function public.material_lesson_reference(text) to service_role;
grant execute on function public.material_lesson_title_key(text) to service_role;
revoke all on function public.synchronize_material_lesson_plan(uuid,integer,uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.commit_material_generation_for_plan(uuid,integer,uuid,integer,jsonb,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.synchronize_material_lesson_plan(uuid,integer,uuid,integer,jsonb) to service_role;
grant execute on function public.commit_material_generation_for_plan(uuid,integer,uuid,integer,jsonb,boolean,text,jsonb) to service_role;
commit;
