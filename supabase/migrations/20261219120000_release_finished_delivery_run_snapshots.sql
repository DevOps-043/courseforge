-- Architect. Libera la instantánea privada de las ejecuciones de impartición terminadas.
-- COMPLETED y CANCELLED son estados finales: ninguna RPC las reclama, reintenta ni reanuda,
-- y solo el worker lee snapshot después de reclamar una ejecución en cola. Se conservan
-- la fila, el estado, las unidades, el error y las revisiones del documento.
create or replace function public.release_finished_delivery_run_snapshot()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status in ('COMPLETED','CANCELLED') and new.snapshot is distinct from '{}'::jsonb then
    new.snapshot := '{}'::jsonb;
  end if;
  return new;
end $$;

revoke all on function public.release_finished_delivery_run_snapshot() from public, anon, authenticated;

-- Cubre el cierre del worker, finish_delivery_material_run, la cancelación de la API
-- y la cancelación implícita de save_course_delivery: todos actualizan status.
drop trigger if exists release_finished_delivery_run_snapshot on public.course_delivery_runs;
create trigger release_finished_delivery_run_snapshot
  before update of status on public.course_delivery_runs
  for each row execute function public.release_finished_delivery_run_snapshot();

-- Ejecuciones ya terminadas. El espacio liberado lo reutiliza PostgreSQL tras VACUUM;
-- no se devuelve al sistema operativo sin VACUUM FULL.
update public.course_delivery_runs set snapshot = '{}'::jsonb
  where status in ('COMPLETED','CANCELLED') and snapshot is distinct from '{}'::jsonb;
