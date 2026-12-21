-- Completa el retiro del worker de escritorio (después de 20261221030000).
-- Quita de production_jobs las columnas y los índices que solo usaba el worker.
-- Conserva output_checksum: complete_audio_processing_job la escribe para el worker de audio vigente.
-- Sin CASCADE: una vista o función fuera del repositorio que use estas columnas detiene la migración.
begin;

drop index if exists public.idx_production_jobs_desktop_worker_claim;
drop index if exists public.idx_production_jobs_desktop_worker_lease;

-- assigned_strategy arrastra su CHECK production_jobs_assigned_strategy_check.
alter table public.production_jobs
  drop column if exists claimed_at,
  drop column if exists worker_heartbeat_at,
  drop column if exists logs_ref,
  drop column if exists lease_expires_at,
  drop column if exists assigned_strategy;

commit;
