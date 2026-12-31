-- v3.1 · Migración idempotente (se puede ejecutar más de una vez):
-- 1) El vigilante cuenta solo las notas de la Edición Maestra.
-- 2) Cierra `meridiano_pulse_vercel` al público y fija su search_path.
-- 3) Límite de intentos de PIN compartido por todas las instancias de Vercel.
-- 4) Índices de las claves foráneas.
-- 5) Pulso cada hora (08:00–22:00 Lima); el cambio de la v2.0 nunca llegó a producción.
-- 6) Repara el euro y el dólar compra, guardados con los valores cruzados el 30 y 31 de diciembre.

-- ---------------------------------------------------------------------------
-- 1. Vigilante: un pulso de madrugada también crea notas de hoy, así que contarlas todas podía dar por
--    publicada una edición que no existía. La Maestra firma con pulse_hour '06:45'.
-- ---------------------------------------------------------------------------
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
    select count(*) into n from public.dossiers where edition_date = today and pulse_hour = '06:45';
    if n >= 15 then
      insert into public.edition_watchdog_log(workflow, action, detail) values (workflow, 'ok', today || ': ' || n || ' notas de la Maestra');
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

-- ---------------------------------------------------------------------------
-- 2. Cualquiera con la clave pública podía llamar esta función por la API y disparar pulsos (gasto de IA).
-- ---------------------------------------------------------------------------
alter function public.meridiano_pulse_vercel() set search_path = public, extensions;
revoke all on function public.meridiano_pulse_vercel() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Intentos de acceso. `key_hash` es un HMAC de la IP o del usuario: aquí no se guarda ninguno de los dos.
-- ---------------------------------------------------------------------------
create table if not exists public.login_attempts (
  key_hash     text not null,
  attempted_at timestamptz not null default now()
);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;
create index if not exists idx_login_attempts_key on public.login_attempts (key_hash, attempted_at desc);

-- Registra un intento y devuelve 0 si se permite, o los segundos que faltan para el siguiente.
create or replace function public.consume_login_attempt(p_key text, p_max int default 5, p_window_s int default 900, p_day_max int default 30)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  recent int;
  daily int;
  oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from public.login_attempts where attempted_at < now() - interval '1 day';

  select count(*), min(attempted_at) into recent, oldest
  from public.login_attempts where key_hash = p_key and attempted_at > now() - make_interval(secs => p_window_s);
  if recent >= p_max then
    return greatest(1, ceil(extract(epoch from oldest + make_interval(secs => p_window_s) - now())))::int;
  end if;

  select count(*), min(attempted_at) into daily, oldest from public.login_attempts where key_hash = p_key;
  if daily >= p_day_max then
    return greatest(1, ceil(extract(epoch from oldest + interval '1 day' - now())))::int;
  end if;

  insert into public.login_attempts (key_hash) values (p_key);
  return 0;
end;
$$;
revoke all on function public.consume_login_attempt(text, int, int, int) from public, anon, authenticated;
grant execute on function public.consume_login_attempt(text, int, int, int) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Índices de claves foráneas (avisos de rendimiento de Supabase)
-- ---------------------------------------------------------------------------
create index if not exists idx_dossiers_edition on public.dossiers (edition_id);
create index if not exists idx_price_events_dossier on public.market_price_events (caused_by_dossier_id);
create index if not exists idx_bookmarks_dossier on public.reader_bookmarks (dossier_id);
create index if not exists idx_telemetry_dossier on public.user_telemetry (dossier_id);

-- ---------------------------------------------------------------------------
-- 5. Pulso cada hora, de 08:01 a 22:01 Lima
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('meridiano-pulso', '1 13-23,0-3 * * *', $job$select public.meridiano_dispatch('delta-pulse.yml', false)$job$);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Euro y dólar compra cruzados: solo toca ediciones donde el «euro» vale lo mismo que el dólar venta y la
--    «compra» lo supera claramente. El historial del euro se retoma de la última edición sana.
-- ---------------------------------------------------------------------------
do $$
declare
  e record;
  sane jsonb;
  hist jsonb;
  euro numeric;
  prev_euro numeric;
  day text;
begin
  for e in
    select id, edition_date, markets_snapshot m from public.editions
    where (markets_snapshot #>> '{bcrpOfficialFx,buyPen}')::numeric > (markets_snapshot #>> '{bcrpOfficialFx,sellPen}')::numeric * 1.03
      and abs((markets_snapshot #>> '{bcrpOfficialFx,euroPen}')::numeric - (markets_snapshot #>> '{bcrpOfficialFx,sellPen}')::numeric) < 0.03
    order by edition_date
  loop
    euro := (e.m #>> '{bcrpOfficialFx,buyPen}')::numeric;
    select a.value into sane
    from public.editions s, jsonb_array_elements(s.markets_snapshot -> 'assets') a
    where s.edition_date < e.edition_date and a.value ->> 'symbol' = 'EUR/PEN'
    order by s.edition_date desc limit 1;
    if sane is null then continue; end if;

    prev_euro := (sane ->> 'price')::numeric;
    select a.value #>> '{history,1Y,-1,time}' into day
    from jsonb_array_elements(e.m -> 'assets') a where a.value ->> 'symbol' = 'EUR/PEN';
    hist := (sane #> '{history,1Y}') || jsonb_build_array(jsonb_build_object('time', day, 'value', euro));

    update public.editions set markets_snapshot = jsonb_set(
      jsonb_set(e.m, '{bcrpOfficialFx}', (e.m -> 'bcrpOfficialFx') || jsonb_build_object('buyPen', e.m #> '{bcrpOfficialFx,euroPen}', 'euroPen', euro)),
      '{assets}',
      (select jsonb_agg(
         case when a.value ->> 'symbol' = 'EUR/PEN' then
           a.value || jsonb_build_object(
             'price', euro,
             'changePercent', round((euro / prev_euro - 1) * 100, 2),
             'history', (a.value -> 'history') || jsonb_build_object(
               '1Y', hist,
               '1M', (select jsonb_agg(p.value order by p.ordinality) from jsonb_array_elements(hist) with ordinality p where p.ordinality > jsonb_array_length(hist) - 22),
               '1W', (select jsonb_agg(p.value order by p.ordinality) from jsonb_array_elements(hist) with ordinality p where p.ordinality > jsonb_array_length(hist) - 5)))
         else a.value end order by a.ordinality)
       from jsonb_array_elements(e.m -> 'assets') with ordinality a))
    where id = e.id;
  end loop;
end $$;
