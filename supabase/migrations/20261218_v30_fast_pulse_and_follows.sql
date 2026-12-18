-- v3.0 · Migración idempotente:
-- 1) Tabla `reader_follows` para «Seguir temas, regiones y equipos» + feed «Para ti»
-- 2) Pulso rápido cada 30 min (06:00–23:00 Lima) + 2 pulsos de madrugada (01:30 y 04:00 Lima)
--    ejecutado directo en Vercel (`/api/cron/pulse`, 0 minutos de GitHub Actions) vía `pg_cron` + `pg_net`.

-- ---------------------------------------------------------------------------
-- 1. Seguimiento de temas, regiones, secciones y equipos («Para ti»)
-- ---------------------------------------------------------------------------
create table if not exists public.reader_follows (
  identity_hash text not null,
  kind          text not null check (kind in ('tag', 'region', 'section', 'team')),
  slug          text not null,
  label         text not null,
  created_at    timestamptz not null default now(),
  primary key (identity_hash, kind, slug)
);
alter table public.reader_follows enable row level security;
create index if not exists idx_follows_identity on public.reader_follows (identity_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Función que llama al pulso rápido en Vercel usando el secreto en Vault
--    Guarda tu REVALIDATION_SECRET en Supabase Vault una sola vez:
--    select vault.create_secret('<TU_REVALIDATION_SECRET>', 'revalidation_secret');
-- ---------------------------------------------------------------------------
create or replace function public.meridiano_pulse_vercel()
returns void
language plpgsql
security definer
as $$
declare
  secret_val text;
begin
  select decrypted_secret into secret_val
  from vault.decrypted_secrets
  where name = 'revalidation_secret'
  limit 1;

  if secret_val is null or length(secret_val) = 0 then
    if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'edition_watchdog_log') then
      insert into public.edition_watchdog_log (workflow, action, detail)
      values ('vercel-pulse', 'sin_token', 'Falta revalidation_secret en Vault');
    end if;
    return;
  end if;

  perform net.http_post(
    url := 'https://el-meridiano.vercel.app/api/cron/pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret_val
    ),
    body := jsonb_build_object('sinceMinutes', 120)
  );

  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'edition_watchdog_log') then
    insert into public.edition_watchdog_log (workflow, action, detail)
    values ('vercel-pulse', 'dispatch', to_char(now() at time zone 'America/Lima', 'YYYY-MM-DD HH24:MI'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Programación pg_cron cada 30 min (06:00–23:00 Lima) + 2 pulsos de madrugada (01:30 y 04:00 Lima)
--    Lima = UTC-5:
--    - 06:00–23:30 Lima = 11:00–23:30 UTC y 00:00–04:30 UTC
--    - 01:30 Lima = 06:30 UTC · 04:00 Lima = 09:00 UTC
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname)
    from cron.job
    where jobname in ('meridiano-pulso-30m', 'meridiano-pulso-madrugada');

    perform cron.schedule(
      'meridiano-pulso-30m',
      '5,35 11,12,13,14,15,16,17,18,19,20,21,22,23,0,1,2,3,4 * * *',
      $job$select public.meridiano_pulse_vercel()$job$
    );

    perform cron.schedule(
      'meridiano-pulso-madrugada',
      '30 6,9 * * *',
      $job$select public.meridiano_pulse_vercel()$job$
    );
  end if;
end $$;
