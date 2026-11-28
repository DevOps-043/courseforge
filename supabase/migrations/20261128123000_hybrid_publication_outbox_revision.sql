-- Courseforge. Conserva la secuencia de publicación aunque se edite el borrador.
-- Aditiva y sin cambios a la cola v1. Conservar el contador durante un rollback.
begin;

alter table public.publication_requests
  add column if not exists hybrid_publication_revision bigint not null default 0
  check (hybrid_publication_revision between 0 and 9007199254740991);

create index if not exists publication_requests_hybrid_pending_idx
  on public.publication_requests(updated_at)
  where status = 'SENT' and soflia_response->>'status' = 'RECEIVED';

-- El snapshot v2 contiene documentos privados. Los lectores de servidor
-- conservan su autorización actual y proyectan únicamente el estado.
drop policy if exists hybrid_publication_outbox_server_only on public.publication_requests;
create policy hybrid_publication_outbox_server_only on public.publication_requests
  as restrictive for all to anon, authenticated
  using (hybrid_publication_revision = 0 and coalesce(outbox_payload->>'kind', '') <> 'HYBRID_V2')
  with check (hybrid_publication_revision = 0 and coalesce(outbox_payload->>'kind', '') <> 'HYBRID_V2');

create or replace function public.guard_pending_hybrid_publication()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.outbox_payload->>'kind' = 'HYBRID_V2' and (
    (old.status = 'SENT' and old.soflia_response->>'status' = 'RECEIVED' and new.status in ('DRAFT','READY'))
    or (old.status = 'READY' and old.publish_step in ('QUEUED','RUNNING') and (
      (new.status = 'DRAFT' and (new.publish_step is not null or new.publish_lease_expires_at is not null))
      or new.outbox_payload is distinct from old.outbox_payload
      or new.outbox_payload_hash is distinct from old.outbox_payload_hash
      or new.idempotency_key is distinct from old.idempotency_key
      or new.hybrid_publication_revision is distinct from old.hybrid_publication_revision
    ))
  ) then
    raise exception using errcode = '55000', message = 'HYBRID_PUBLICATION_IN_PROGRESS';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_pending_hybrid_publication() from public, anon, authenticated;
drop trigger if exists pending_hybrid_publication on public.publication_requests;
create trigger pending_hybrid_publication before update on public.publication_requests
  for each row execute function public.guard_pending_hybrid_publication();

commit;
