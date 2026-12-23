-- Una copia por curso y alcance. Los clientes no tienen acceso directo.
create table if not exists public.course_review_links (
  artifact_id uuid not null references public.artifacts(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  scope text not null check (scope in ('syllabus','agenda','both')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (artifact_id, organization_id, scope),
  check (expires_at > created_at and expires_at <= created_at + interval '7 days')
);
alter table public.course_review_links enable row level security;
revoke all on public.course_review_links from public, anon, authenticated;
grant select, insert, update, delete on public.course_review_links to service_role;
create index if not exists course_review_links_org_idx on public.course_review_links(organization_id);
