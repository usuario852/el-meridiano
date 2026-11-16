-- v1.4 · Vigilante de la edición (doc 08 §6.2)
-- El lunes 16 el cron de GitHub Actions no disparó la edición de las 06:02. Este vigilante corre
-- dentro de Supabase (pg_cron, puntual al minuto) y, si falta la edición de hoy, dispara el workflow
-- con la API de GitHub (workflow_dispatch). El token vive en Supabase Vault con el nombre
-- 'github_dispatch_token' (fine-grained PAT, permiso Actions: Read and write sobre el repo).
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.edition_watchdog_log (
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  workflow text not null,
  action text not null,
  detail text
);
alter table public.edition_watchdog_log enable row level security;

create or replace function public.meridiano_dispatch(workflow text, only_if_missing boolean default false)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  token text;
  today date := (now() at time zone 'America/Lima')::date;
  n int;
begin
  if only_if_missing then
    select count(*) into n from public.dossiers where edition_date = today;
    if n >= 15 then
      insert into public.edition_watchdog_log(workflow, action, detail) values (workflow, 'ok', today || ': ' || n || ' notas');
      return;
    end if;
  end if;

  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if token is null then
    insert into public.edition_watchdog_log(workflow, action, detail) values (workflow, 'sin_token', 'Falta github_dispatch_token en Vault');
    return;
  end if;

  perform net.http_post(
    url := 'https://api.github.com/repos/usuario852/el-meridiano/actions/workflows/' || workflow || '/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'el-meridiano-vigilante'
    ),
    body := jsonb_build_object('ref', 'main')
  );
  insert into public.edition_watchdog_log(workflow, action, detail) values (workflow, 'dispatch', today::text);
end;
$$;
revoke all on function public.meridiano_dispatch(text, boolean) from public, anon, authenticated;

-- Edición maestra: 06:08 y 06:45 Lima (11:08 y 11:45 UTC), solo si falta la de hoy.
select cron.schedule('meridiano-maestra-0608', '8 11 * * *', $$select public.meridiano_dispatch('master-edition.yml', true)$$);
select cron.schedule('meridiano-maestra-0645', '45 11 * * *', $$select public.meridiano_dispatch('master-edition.yml', true)$$);
-- Pulsos: 09, 11, 13, 15, 17, 19 y 21 h Lima, minuto 1.
select cron.schedule('meridiano-pulso', '1 14,16,18,20,22,0,2 * * *', $$select public.meridiano_dispatch('delta-pulse.yml', false)$$);
