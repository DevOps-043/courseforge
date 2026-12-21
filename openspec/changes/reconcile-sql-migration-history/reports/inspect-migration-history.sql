-- Exportar únicamente metadatos del historial en el ambiente autorizado.
begin read only;
set local statement_timeout = '10s';

select version, name
from supabase_migrations.schema_migrations
order by version, name;

rollback;
