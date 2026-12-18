-- v2.0 · Migración consolidada:
-- 1) Tablas faltantes de v1.5 (`reader_users`, `push_subscriptions`) y columna `dossiers.extras`
-- 2) Índices de búsqueda Full-Text en español (para `/buscar` en toda la Hemeroteca)
-- 3) Soporte de `pgvector` para deduplicación vectorial 72 h, `slug` y `reader_bookmarks`

-- ---------------------------------------------------------------------------
-- 1. Cuentas de lector (v1.5) y suscripciones Web Push (idempotente)
-- ---------------------------------------------------------------------------
create table if not exists public.reader_users (
  username      text primary key,
  identity_hash text unique not null,
  pin_hash      text not null,
  display_name  text,
  is_admin      boolean not null default false,
  prefs         jsonb not null default '{"topics": [], "team": null, "showMarkets": false}'::jsonb,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);
alter table public.reader_users enable row level security;

create table if not exists public.push_subscriptions (
  endpoint      text primary key,
  p256dh        text not null,
  auth          text not null,
  kinds         text[] not null default '{edicion,ultima_hora}',
  identity_hash text,
  created_at    timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

-- Columna `extras` en dossiers (usada desde v1.5 para topic, keyFactsEs, storyTier, slug, editorialScore)
alter table public.dossiers add column if not exists extras jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- 2. Búsqueda Full-Text en español sobre toda la Hemeroteca (`/buscar`)
-- ---------------------------------------------------------------------------
alter table public.dossiers
  add column if not exists search_tsv tsvector
  generated always as (
    setweight(to_tsvector('spanish', coalesce(headline_es, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(deck_summary_es, '')), 'B')
  ) stored;

create index if not exists idx_dossiers_search_tsv on public.dossiers using gin (search_tsv);
create index if not exists idx_dossiers_created_desc on public.dossiers (created_at desc);
create index if not exists idx_dossiers_category_date on public.dossiers (category, edition_date desc, objective_magnitude_score desc);
create index if not exists idx_dossiers_extras_topic on public.dossiers ((extras->>'topic'), edition_date desc);
create index if not exists idx_dossiers_extras_slug on public.dossiers ((extras->>'slug'));

-- ---------------------------------------------------------------------------
-- 3. Marcadores guardados por lector («Leer después»)
-- ---------------------------------------------------------------------------
create table if not exists public.reader_bookmarks (
  identity_hash text not null,
  dossier_id    uuid not null references public.dossiers(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (identity_hash, dossier_id)
);
alter table public.reader_bookmarks enable row level security;
create index if not exists idx_bookmarks_identity on public.reader_bookmarks (identity_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. pgvector para deduplicación vectorial persistente (opcional si el proyecto lo admite)
-- ---------------------------------------------------------------------------
create extension if not exists vector;
alter table public.dossiers add column if not exists title_embedding vector(1536);
create index if not exists idx_dossiers_embedding_hnsw
  on public.dossiers using hnsw (title_embedding vector_cosine_ops)
  where title_embedding is not null;

-- ---------------------------------------------------------------------------
-- 5. Actualizar vigilante pg_cron del pulso de cada 2 h → cada 1 h (08:00–22:00 Lima)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_proc where proname = 'meridiano_dispatch') then
    perform cron.unschedule('meridiano-pulso')
      where exists (select 1 from cron.job where jobname = 'meridiano-pulso');
    perform cron.schedule(
      'meridiano-pulso',
      '1 13,14,15,16,17,18,19,20,21,22,23,0,1,2,3 * * *',
      $job$select public.meridiano_dispatch('delta-pulse.yml', false)$job$
    );
  end if;
end $$;
