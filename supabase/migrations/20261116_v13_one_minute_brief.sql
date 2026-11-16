-- v1.3 · «En 1 minuto»: los 5 hechos del día escritos por el modelo nano
alter table public.editions add column if not exists one_minute_brief jsonb not null default '[]'::jsonb;
