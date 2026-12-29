-- Instancia: Supabase de Architect. Requiere 20261120010000_all_validated_material_sources.sql.
-- Sube el presupuesto de contexto de Materiales (conjunto ALL_VALIDATED) de 60000 a 300000
-- caracteres. Sigue sin selección ni truncamiento: el exceso produce SOURCE_CONTEXT_BUDGET.
-- create or replace conserva propietario y grants. Repetible. Reversión: reaplicar la
-- definición de 20261120010000 (los snapshots ya creados siguen siendo válidos).
-- Aplicar junto con SOURCE_GENERATION_LIMITS.lessonCharacters = 300_000 en el código.
begin;

create or replace function public.snapshot_all_course_source_materials(p_artifact uuid,p_organization uuid,p_execution uuid,p_lessons text[] default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare context jsonb; manifest jsonb; snapshot uuid; existing public.course_source_snapshots; chars bigint;
begin
  perform 1 from public.course_source_settings where artifact_id=p_artifact and organization_id=p_organization for update;
  if not found then raise exception 'SOURCE_NOT_FOUND'; end if;
  context:=public.course_source_all_material_context(p_artifact,p_organization,p_lessons);
  select sum(length(i->>'text')) into chars from jsonb_array_elements(context->'sources') i;
  if chars>300000 then raise exception 'SOURCE_CONTEXT_BUDGET'; end if;
  select jsonb_agg(case when i->>'kind'='DOCUMENT' then i-'text' else i end order by i->>'kind',i->>'id') into manifest from jsonb_array_elements(context->'sources') i;
  select * into existing from public.course_source_snapshots where artifact_id=p_artifact and execution_id=p_execution and stage='MATERIALS';
  if found then
    if existing.selection_mode<>'ALL_VALIDATED' or existing.source_revision<>(context->>'revision')::integer
      or existing.input_fingerprint is distinct from context->>'fingerprint' or existing.manifest is distinct from manifest
      or to_jsonb(existing.lesson_scope) is distinct from context->'scope' then raise exception 'SOURCE_CONFLICT'; end if;
    snapshot:=existing.id;
  else
    insert into public.course_source_snapshots(artifact_id,execution_id,stage,policy,source_revision,syllabus_content_version,context_sha256,input_fingerprint,lesson_id,manifest,selection_mode,lesson_scope)
      values(p_artifact,p_execution,'MATERIALS',context->>'policy',(context->>'revision')::integer,
        coalesce((public.course_source_curriculum(p_artifact)->>'syllabusVersion')::integer,0),encode(sha256(convert_to((context->'sources')::text,'UTF8')),'hex'),context->>'fingerprint',
        case when jsonb_array_length(context->'scope')=1 then context#>>'{scope,0}' else null end,manifest,'ALL_VALIDATED',array(select jsonb_array_elements_text(context->'scope')))
      returning id into snapshot;
    insert into public.course_source_snapshot_items(artifact_id,snapshot_id,document_id,fragment_id,ordinal)
      select p_artifact,snapshot,(i->>'documentId')::uuid,(i->>'id')::uuid,(ordinality-1)::integer
      from jsonb_array_elements(manifest) with ordinality items(i,ordinality) where i->>'kind'='DOCUMENT';
  end if;
  return context||jsonb_build_object('snapshotId',snapshot,'artifactId',p_artifact,'stage','MATERIALS','lessonId',case when jsonb_array_length(context->'scope')=1 then context#>>'{scope,0}' else null end);
end $$;

commit;
