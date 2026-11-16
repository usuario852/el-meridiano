-- v1.3.1 · Cuentas de lector por PIN de 6 dígitos. Solo el servidor (service role) lee y escribe.
-- La identidad es HMAC-SHA256(pin, PIN_HASH_SECRET); el PIN nunca se guarda.
create table if not exists public.reader_accounts (
  pin_hash      text primary key,
  display_name  text,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);
alter table public.reader_accounts enable row level security;
comment on table public.reader_accounts is 'Lectores registrados: HMAC-SHA256(pin) como identidad; sin políticas RLS, solo service role.';

-- Al pasar el PIN del editor de 4 a 6 dígitos se reasignó su historial (user_telemetry y
-- user_cognitive_state) del hash antiguo al nuevo; esa actualización de datos no se versiona.
