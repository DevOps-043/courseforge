-- Atomicidad del borrador y su reserva de publicación (TD-28).
begin;

alter table public.publication_requests
  add column if not exists draft_revision bigint not null default 0
  check (draft_revision between 0 and 9007199254740991);

-- Los escritores del formulario, producción y outbox usan servidor. Se conserva SELECT.
revoke insert, update, delete, truncate, trigger on table public.publication_requests from public, anon, authenticated;
grant select, insert, update on table public.publication_requests to service_role;
drop policy if exists org_insert_publication_requests on public.publication_requests;
drop policy if exists org_update_publication_requests on public.publication_requests;
drop policy if exists publication_server_only_insert on public.publication_requests;
create policy publication_server_only_insert on public.publication_requests
  as restrictive for insert to anon, authenticated with check (false);
drop policy if exists publication_server_only_update on public.publication_requests;
create policy publication_server_only_update on public.publication_requests
  as restrictive for update to anon, authenticated using (false) with check (false);
drop policy if exists publication_server_only_delete on public.publication_requests;
create policy publication_server_only_delete on public.publication_requests
  as restrictive for delete to anon, authenticated using (false);

create or replace function public.guard_publication_draft_revision()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_draft_changed boolean;
  v_released boolean;
begin
  if tg_op = 'INSERT' then
    new.draft_revision := 0;
    return new;
  end if;

  v_draft_changed := row(new.category, new.level, new.instructor_email, new.slug, new.price,
    new.thumbnail_url, new.lesson_videos, new.selected_lessons)
    is distinct from row(old.category, old.level, old.instructor_email, old.slug, old.price,
    old.thumbnail_url, old.lesson_videos, old.selected_lessons);

  v_released := old.status = 'READY' and old.publish_step = 'RUNNING' and new.status = 'DRAFT'
    and new.publish_step is null and new.publish_lease_expires_at is null and new.publish_heartbeat_at is null;

  if old.publish_step in ('QUEUED', 'RUNNING') and (
    v_draft_changed
    or (new.status is distinct from old.status and new.status in ('DRAFT', 'READY') and not v_released)
    or (new.publish_step is null and not v_released)
    or (new.status in ('SENT', 'APPROVED', 'REJECTED') and new.publish_step is distinct from 'SENT')
    or (new.publish_step = 'SENT' and new.status not in ('SENT', 'APPROVED', 'REJECTED'))
    or new.outbox_payload is distinct from old.outbox_payload
    or new.outbox_payload_hash is distinct from old.outbox_payload_hash
    or new.idempotency_key is distinct from old.idempotency_key
    or new.hybrid_publication_revision is distinct from old.hybrid_publication_revision
  ) then
    raise exception using errcode = '55000', message = 'PUBLICATION_IN_PROGRESS';
  end if;

  if old.status = 'SENT' and old.soflia_response->>'status' = 'RECEIVED' and (
    v_draft_changed or new.status in ('DRAFT', 'READY')
  ) then
    raise exception using errcode = '55000', message = 'PUBLICATION_RECEIVED';
  end if;

  -- Los marcados de vigencia siguen permitidos, pero invalidan una preparación anterior.
  new.draft_revision := old.draft_revision + case when v_draft_changed
    or (new.status is distinct from old.status and new.status in ('DRAFT', 'READY'))
    or new.upstream_dirty is distinct from old.upstream_dirty
    or new.upstream_dirty_source is distinct from old.upstream_dirty_source
    or new.syllabus_content_version is distinct from old.syllabus_content_version
    then 1 else 0 end;
  return new;
end;
$$;
revoke all on function public.guard_publication_draft_revision() from public, anon, authenticated;
drop trigger if exists zz_publication_draft_revision on public.publication_requests;
create trigger zz_publication_draft_revision before insert or update on public.publication_requests
  for each row execute function public.guard_publication_draft_revision();

-- El guardado disputa la misma fila que la reserva, incluso cuando aún no existe.
create or replace function public.save_publication_draft(
  p_artifact_id uuid, p_organization_id uuid, p_draft jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_request public.publication_requests;
begin
  -- Mismo orden de bloqueo que la reserva: artefacto y luego solicitud.
  perform 1 from public.artifacts where id = p_artifact_id and organization_id = p_organization_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object'
    or coalesce(p_draft->>'status', '') not in ('DRAFT', 'READY') then
    raise exception using errcode = '22023', message = 'PUBLICATION_INVALID_DRAFT';
  end if;

  select * into v_request from public.publication_requests where artifact_id = p_artifact_id for update;
  if found then
    if v_request.status = 'SENT' and v_request.soflia_response->>'status' = 'RECEIVED' then return 'RECEIVED'; end if;
    if v_request.publish_step in ('QUEUED', 'RUNNING') then return 'IN_PROGRESS'; end if;
    update public.publication_requests set
      category = p_draft->>'category', level = p_draft->>'level', instructor_email = p_draft->>'instructor_email',
      slug = p_draft->>'slug', price = (p_draft->>'price')::numeric,
      thumbnail_url = nullif(p_draft->>'thumbnail_url', ''), lesson_videos = p_draft->'lesson_videos',
      selected_lessons = nullif(p_draft->'selected_lessons', 'null'::jsonb),
      status = p_draft->>'status', updated_at = clock_timestamp()
    where id = v_request.id;
    return 'SAVED';
  end if;

  insert into public.publication_requests (
    artifact_id, category, level, instructor_email, slug, price, thumbnail_url,
    lesson_videos, selected_lessons, status, updated_at
  ) values (
    p_artifact_id, p_draft->>'category', p_draft->>'level', p_draft->>'instructor_email',
    p_draft->>'slug', (p_draft->>'price')::numeric, nullif(p_draft->>'thumbnail_url', ''),
    p_draft->'lesson_videos', nullif(p_draft->'selected_lessons', 'null'::jsonb),
    p_draft->>'status', clock_timestamp()
  );
  return 'SAVED';
end;
$$;
revoke all on function public.save_publication_draft(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_publication_draft(uuid, uuid, jsonb) to service_role;

-- La preparación externa termina antes de adquirir la reserva. La revisión detecta
-- cambios del borrador ocurridos durante dicha preparación, en ambos recorridos.
create or replace function public.reserve_publication_outbox(
  p_artifact_id uuid, p_organization_id uuid, p_request_id uuid, p_draft_revision bigint,
  p_hybrid_revision bigint, p_observed_at timestamptz, p_payload jsonb,
  p_payload_hash text, p_idempotency_key text, p_correlation_id uuid
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_request public.publication_requests;
begin
  perform 1 from public.artifacts where id = p_artifact_id and organization_id = p_organization_id for update;
  if not found then return 'NOT_FOUND'; end if;
  select * into v_request from public.publication_requests
    where id = p_request_id and artifact_id = p_artifact_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if v_request.draft_revision is distinct from p_draft_revision or v_request.status <> 'READY' then
    return 'STALE';
  end if;
  if v_request.publish_step in ('QUEUED', 'RUNNING') then return 'ALREADY_QUEUED'; end if;
  if v_request.publish_step is not null and v_request.publish_step <> 'SENT' then return 'STALE'; end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
    or coalesce(p_payload_hash, '') = '' or coalesce(p_idempotency_key, '') = ''
    or p_correlation_id is null
    or (coalesce(p_payload->>'kind', '') = 'HYBRID_V2') is distinct from (p_hybrid_revision is not null) then
    raise exception using errcode = '22023', message = 'PUBLICATION_INVALID_RESERVATION';
  end if;
  if p_hybrid_revision is not null and (
    v_request.hybrid_publication_revision is distinct from p_hybrid_revision
    or v_request.updated_at is distinct from p_observed_at
  ) then return 'STALE'; end if;
  if p_hybrid_revision is not null and (
    p_hybrid_revision >= 9007199254740991
    or p_payload#>>'{publication,source,revision}' is distinct from (p_hybrid_revision + 1)::text
  ) then
    raise exception using errcode = '22023', message = 'PUBLICATION_INVALID_REVISION';
  end if;

  update public.publication_requests set
    idempotency_key = p_idempotency_key, correlation_id = p_correlation_id,
    outbox_payload = p_payload, outbox_payload_hash = p_payload_hash,
    hybrid_publication_revision = case when p_hybrid_revision is not null then p_hybrid_revision + 1 else v_request.hybrid_publication_revision end,
    publish_attempt = case when p_hybrid_revision is not null then 0 else v_request.publish_attempt end,
    soflia_response = case when p_hybrid_revision is not null then null else v_request.soflia_response end,
    response_at = case when p_hybrid_revision is not null then null else v_request.response_at end,
    publish_heartbeat_at = null, publish_last_error = null, publish_lease_expires_at = null,
    publish_step = 'QUEUED', updated_at = clock_timestamp()
  where id = v_request.id;
  return 'QUEUED';
end;
$$;
revoke all on function public.reserve_publication_outbox(uuid, uuid, uuid, bigint, bigint, timestamptz, jsonb, text, text, uuid) from public, anon, authenticated;
grant execute on function public.reserve_publication_outbox(uuid, uuid, uuid, bigint, bigint, timestamptz, jsonb, text, text, uuid) to service_role;

commit;
