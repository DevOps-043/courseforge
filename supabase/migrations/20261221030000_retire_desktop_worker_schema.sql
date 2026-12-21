-- Retira el esquema del worker de escritorio de Remotion.
-- Las rutas se retiraron en d0b18ed4 y el código restante en b0b1b498; nada lee ni escribe estas tablas.
-- DESTRUCTIVA: aplicar solo después del respaldo verificable que exige docs/REMOTION_DECOMMISSION_PLAN.md.
-- Sin CASCADE: una dependencia fuera del repositorio detiene la migración en vez de borrarse en silencio.
-- No toca private.controlled_render_worker_jobs (worker controlado de HyperFrames, vigente).
begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'production_jobs' and column_name = 'worker_id'
  ) then
    if exists (
      select 1 from public.production_jobs
      where worker_id is not null and status in ('QUEUED', 'RUNNING', 'WAITING_PROVIDER')
    ) then
      raise exception 'DESKTOP_WORKER_JOBS_IN_FLIGHT: cierra o cancela los trabajos asignados a un worker antes de retirar su esquema';
    end if;
  end if;
end
$$;

drop function if exists public.claim_desktop_render_jobs(uuid, uuid, integer, integer);

-- Al quitar las columnas se eliminan también sus llaves foráneas e índices parciales.
alter table public.production_jobs
  drop column if exists worker_id,
  drop column if exists preferred_worker_id,
  drop column if exists render_batch_id;

-- Orden de dependencias: primero quien referencia, después lo referenciado.
drop table if exists public.render_worker_job_metric_samples;
drop table if exists public.render_worker_job_runs;
drop table if exists public.render_worker_job_recovery_states;
drop table if exists public.render_worker_link_codes;
drop table if exists public.production_render_batch_items;
drop table if exists public.production_render_batches;
drop table if exists public.remotion_template_previews;
drop table if exists public.remotion_template_builds;
drop table if exists public.render_workers;

commit;
