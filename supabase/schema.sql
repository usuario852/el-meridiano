-- Habilitar extensión para UUIDs y búsqueda vectorial/texto
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. TABLA DE EDICIONES DIARIAS Y PULSOS CADA 2 HORAS
CREATE TABLE IF NOT EXISTS editions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_date DATE UNIQUE NOT NULL,
  last_pulse_hour_lima TEXT NOT NULL DEFAULT '06:45',
  lima_weather JSONB NOT NULL DEFAULT '{"tempC": 19, "conditionText": "Cielo cubierto", "uvIndex": 6}',
  is_weekend BOOLEAN NOT NULL DEFAULT FALSE,
  elasticity_mode TEXT NOT NULL DEFAULT 'STANDARD_WEEKDAY',
  markets_snapshot JSONB NOT NULL,
  kiosk_covers JSONB NOT NULL DEFAULT '[]',
  daily_agenda JSONB NOT NULL DEFAULT '[]',
  sports_hub JSONB NOT NULL DEFAULT '{}',
  culture_lima JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. TABLA DE DOSSIERS PERIODÍSTICOS (DEDUPLICADOS Y MULTI-FUENTE)
CREATE TABLE IF NOT EXISTS dossiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id UUID NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  edition_date DATE NOT NULL,
  pulse_hour TEXT NOT NULL DEFAULT '06:45',
  semantic_hash TEXT NOT NULL,
  is_intraday_update BOOLEAN NOT NULL DEFAULT FALSE,
  what_changed_today_banner TEXT,
  information_density_score INTEGER NOT NULL DEFAULT 8 CHECK (information_density_score BETWEEN 1 AND 10),
  category TEXT NOT NULL CHECK (category IN ('ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA')),
  geography TEXT NOT NULL CHECK (geography IN ('PERU', 'MUNDO', 'AMBOS')),
  objective_magnitude_score INTEGER NOT NULL CHECK (objective_magnitude_score BETWEEN 1 AND 100),
  is_lead_story BOOLEAN NOT NULL DEFAULT FALSE,
  is_mega_dossier_crisis BOOLEAN NOT NULL DEFAULT FALSE,
  macro_thread_slug TEXT,
  headline_es TEXT NOT NULL,
  headline_original_en TEXT,
  headline_format TEXT NOT NULL DEFAULT 'DATA_DRIVEN',
  deck_summary_es TEXT NOT NULL,
  verified_facts_paragraphs_es JSONB NOT NULL DEFAULT '[]',
  verified_facts_paragraphs_en JSONB,
  inline_tickers JSONB NOT NULL DEFAULT '[]',
  key_figures_grid JSONB NOT NULL DEFAULT '[]',
  quotes JSONB NOT NULL DEFAULT '[]',
  source_matrix JSONB NOT NULL DEFAULT '[]',
  counterweight_type TEXT NOT NULL DEFAULT 'STEELMAN_DEBATE',
  steelman_debate JSONB,
  historical_precedent JSONB,
  congressional_vote JSONB,
  media_asset JSONB NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TABLA DE EVENTOS CAUSA-EFECTO EN GRÁFICOS FINANCIEROS
CREATE TABLE IF NOT EXISTS market_price_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticker TEXT NOT NULL,
  event_date DATE NOT NULL,
  price NUMERIC NOT NULL,
  change_percent NUMERIC NOT NULL,
  caused_by_dossier_id UUID REFERENCES dossiers(id) ON DELETE SET NULL,
  headline_short TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. TABLA DE MACRO-HILOS VIVOS (HISTORIA ACUMULADA DE MESES)
CREATE TABLE IF NOT EXISTS macro_threads (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  accumulated_timeline JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO macro_threads (slug, title, description) VALUES
  ('banca-bcrp', 'Banca Peruana, BCRP y Tasas', 'Seguimiento permanente a BCP, BBVA, Interbank, Scotiabank, política monetaria, SBS, SMV y tipo de cambio.'),
  ('politica-congreso', 'Pulso Político y Congreso Perú', 'Leyes del Congreso, MEF, Ejecutivo, Poder Judicial y gobernabilidad nacional.'),
  ('geopolitica-ia-mercados', 'Geopolítica, IA y Mercados Globales', 'Reserva Federal, tensión EE. UU.-China, carrera de semiconductores/IA, Cobre y Oro.'),
  ('alianza-deportes-elite', 'Alianza Lima, Liga 1 y Élite Deportiva', 'Campaña anual de Alianza Lima, Champions League, Libertadores, F1, UFC, NBA, Tenis y Esports.')
ON CONFLICT (slug) DO NOTHING;

-- 5. TABLA DE HEMEROTECA DE VOCEROS (DETECTOR DE CONTRADICCIONES)
CREATE TABLE IF NOT EXISTS speaker_hemeroteca (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  speaker_name TEXT NOT NULL,
  speaker_role TEXT NOT NULL,
  quote_es TEXT NOT NULL,
  topic_tags TEXT[] NOT NULL DEFAULT '{}',
  quoted_date DATE NOT NULL,
  source_outlet TEXT NOT NULL,
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TABLA DE TELEMETRÍA Y ALGORITMO DE DOBLE EJE DEL LECTOR
CREATE TABLE IF NOT EXISTS user_telemetry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_pin_hash TEXT NOT NULL,
  -- [ERRATA v1.1] SET NULL (antes CASCADE): purgar dossiers antiguos NO debe borrar el historial del lector.
  dossier_id UUID REFERENCES dossiers(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL DEFAULT 'OPEN' CHECK (event_type IN ('OPEN', 'IMPRESSION_NO_CLICK', 'VOTE')),
  category TEXT NOT NULL,
  geography TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  headline_format TEXT NOT NULL,
  time_to_click_ms INTEGER,  -- NULL en IMPRESSION_NO_CLICK y VOTE
  active_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_dwell_seconds <= 180),
  -- [ERRATA v1.1] Reemplaza 'ideological_axis_read JSONB' (no estaba definido): señales explícitas del Eje 2.
  counterweight_type TEXT,                        -- 'STEELMAN_DEBATE' | 'OFFICIAL_FACT_CHECK_ONLY'
  ideological_axis_tag TEXT,                      -- copia de steelman_debate.ideologicalAxisTag
  thesis_a_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (thesis_a_dwell_seconds <= 180),
  thesis_b_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (thesis_b_dwell_seconds <= 180),
  distinct_outlets_opened INTEGER NOT NULL DEFAULT 0,
  temporal_horizon NUMERIC,                       -- copia de dossiers.temporalHorizon
  opened_both_perspectives BOOLEAN NOT NULL DEFAULT FALSE,
  toggled_translation BOOLEAN NOT NULL DEFAULT FALSE,
  explicit_vote INTEGER NOT NULL DEFAULT 0 CHECK (explicit_vote IN (-1, 0, 1)),
  device_type TEXT NOT NULL DEFAULT 'desktop',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. TABLA DE CALIBRACIÓN Y PERFIL CONSOLIDADO DEL LECTOR
CREATE TABLE IF NOT EXISTS user_cognitive_state (
  user_pin_hash TEXT PRIMARY KEY,
  is_day_one_calibrated BOOLEAN NOT NULL DEFAULT FALSE,
  topic_weights JSONB NOT NULL DEFAULT '{}',
  ideological_coordinates JSONB NOT NULL DEFAULT '{"marketVsState": 0, "institutionalVsDisruptive": 0, "atlanticVsMultipolar": 0, "shortTermVsStructural": 0}',
  epistemic_rigour_score NUMERIC,                 -- [ERRATA v1.1] NULL hasta 5 lecturas de debate (antes DEFAULT 100)
  format_weights JSONB NOT NULL DEFAULT '{"DATA_DRIVEN": 0.34, "CONFLICT_DRIVEN": 0.33, "STRATEGIC_ACTOR": 0.33}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ÍNDICES DE ALTO RENDIMIENTO (<5ms)
CREATE INDEX IF NOT EXISTS idx_dossiers_edition_score ON dossiers(edition_date DESC, objective_magnitude_score DESC);
CREATE INDEX IF NOT EXISTS idx_dossiers_semantic_hash ON dossiers(semantic_hash);
CREATE INDEX IF NOT EXISTS idx_dossiers_tags_gin ON dossiers USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_speaker_name ON speaker_hemeroteca(speaker_name);
CREATE INDEX IF NOT EXISTS idx_telemetry_user_date ON user_telemetry(user_pin_hash, created_at DESC);

-- [ERRATA v1.1] COLUMNA FALTANTE EN dossiers
ALTER TABLE dossiers ADD COLUMN IF NOT EXISTS temporal_horizon NUMERIC NOT NULL DEFAULT 0
  CHECK (temporal_horizon BETWEEN -1 AND 1);

-- [ERRATA v1.1] SEGURIDAD: ROW LEVEL SECURITY
-- La anon key viaja al navegador. Sin RLS, cualquiera podría leer o escribir la telemetría y el perfil.
-- Lectura pública solo del contenido editorial; telemetría y perfil únicamente vía service role
-- desde /api/telemetry y los scripts (el service role ignora RLS).
ALTER TABLE editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE dossiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_price_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE macro_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE speaker_hemeroteca ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_cognitive_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_editions ON editions;
CREATE POLICY public_read_editions ON editions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_dossiers ON dossiers;
CREATE POLICY public_read_dossiers ON dossiers FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_price_events ON market_price_events;
CREATE POLICY public_read_price_events ON market_price_events FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_threads ON macro_threads;
CREATE POLICY public_read_threads ON macro_threads FOR SELECT TO anon, authenticated USING (true);
-- speaker_hemeroteca, user_telemetry y user_cognitive_state: SIN políticas para anon (acceso denegado por defecto).
