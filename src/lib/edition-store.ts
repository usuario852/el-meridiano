/**
 * Persistencia de ediciones para los scripts de ingesta (Node puro, sin `server-only`).
 * Escritura: SUPABASE_SERVICE_ROLE_KEY (ignora RLS). Lectura sin service role: clave anon + RLS,
 * que permite leer el contenido editorial publicado (MD #1 §5, ERRATA v1.1).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DossierSemaform, PriceCauseEventMarker } from '@/types/meridiano';
import { dossierToRow, rowToDossier, type DossierRow, type EditionRow } from '@/lib/edition-mapping';
import type { HemerotecaSnippet } from '@/lib/llm-synthesizer';
import type { PriceEventDraft } from '@/lib/edition-rules';

export interface EditionStore {
  canWrite: boolean;
  client: SupabaseClient | null;
}

export function openEditionStore(): EditionStore {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && service) return { canWrite: true, client: createClient(url, service, { auth: { persistSession: false } }) };
  if (url && anon) return { canWrite: false, client: createClient(url, anon, { auth: { persistSession: false } }) };
  return { canWrite: false, client: null };
}

export async function loadLatestEdition(store: EditionStore, beforeOrOn?: string): Promise<EditionRow | null> {
  if (!store.client) return null;
  let query = store.client.from('editions').select('*').order('edition_date', { ascending: false }).limit(1);
  if (beforeOrOn) query = query.lte('edition_date', beforeOrOn);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`Supabase editions: ${error.message}`);
  return (data as EditionRow | null) ?? null;
}

export async function loadEditionDossiers(store: EditionStore, editionDate: string): Promise<DossierSemaform[]> {
  if (!store.client) return [];
  const { data, error } = await store.client.from('dossiers').select('*').eq('edition_date', editionDate);
  if (error) throw new Error(`Supabase dossiers: ${error.message}`);
  return ((data ?? []) as DossierRow[]).map(rowToDossier);
}

export async function loadRecentHashes(store: EditionStore, sinceDate: string, beforeDate: string): Promise<string[]> {
  if (!store.client) return [];
  const { data, error } = await store.client
    .from('dossiers')
    .select('semantic_hash')
    .gte('edition_date', sinceDate)
    .lt('edition_date', beforeDate);
  if (error) throw new Error(`Supabase hashes: ${error.message}`);
  return (data ?? []).map((r: { semantic_hash: string }) => r.semantic_hash);
}

const STUB_PAGE = 500;
const STUB_MAX_ROWS = 2500;

/** v2.0: carga titulares y bajadas recientes (últimas 48–72 h) para deduplicación semántica previa a la síntesis. */
export async function loadRecentDossierStubs(
  store: EditionStore,
  sinceDate: string,
  beforeDate: string,
): Promise<Array<{ id: string; headlineEs: string; deckSummaryEs: string; editionDate: string }>> {
  if (!store.client) return [];
  type Stub = { id: string; headline_es: string; deck_summary_es: string; edition_date: string };
  const rows: Stub[] = [];
  // Con ~280 notas al día, 48 h son ~560 filas: se pagina para no comparar solo contra la mitad.
  for (let from = 0; from < STUB_MAX_ROWS; from += STUB_PAGE) {
    const { data, error } = await store.client
      .from('dossiers')
      .select('id, headline_es, deck_summary_es, edition_date')
      .gte('edition_date', sinceDate)
      .lt('edition_date', beforeDate)
      .order('edition_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + STUB_PAGE - 1);
    if (error) throw new Error(`Supabase recent dossiers: ${error.message}`);
    const page = (data ?? []) as Stub[];
    rows.push(...page);
    if (page.length < STUB_PAGE) break;
  }
  return rows.map((r) => ({
    id: r.id,
    headlineEs: r.headline_es,
    deckSummaryEs: r.deck_summary_es,
    editionDate: r.edition_date,
  }));
}

/** Hora con la que la Edición Maestra firma sus notas; los pulsos firman con su hora real. */
export const MASTER_PULSE_HOUR = '06:45';
/** Un pulso escribe como máximo 12 notas: 15 con la firma de la Maestra solo pueden ser suyas. */
export const MASTER_MIN_DOSSIERS = 15;

/**
 * ¿Ya salió la Edición Maestra de esa fecha? Se cuentan solo sus notas: contar cualquiera hacía que los
 * pulsos de madrugada (que también crean notas de hoy) dieran por publicada una edición inexistente.
 */
export async function countMasterDossiers(store: EditionStore, editionDate: string): Promise<number> {
  if (!store.client) return 0;
  const { count, error } = await store.client
    .from('dossiers')
    .select('id', { count: 'exact', head: true })
    .eq('edition_date', editionDate)
    .eq('pulse_hour', MASTER_PULSE_HOUR);
  if (error) throw new Error(`Supabase dossiers: ${error.message}`);
  return count ?? 0;
}

export async function loadEventMarkers(store: EditionStore, sinceDate: string): Promise<PriceCauseEventMarker[]> {
  if (!store.client) return [];
  const { data, error } = await store.client
    .from('market_price_events')
    .select('id, ticker, event_date, price, change_percent, caused_by_dossier_id, headline_short')
    .gte('event_date', sinceDate);
  if (error) throw new Error(`Supabase market_price_events: ${error.message}`);
  return (data ?? [])
    .filter((r: { caused_by_dossier_id: string | null }) => r.caused_by_dossier_id)
    .map((r: { id: string; ticker: string; event_date: string; price: number; change_percent: number; caused_by_dossier_id: string; headline_short: string }) => ({
      id: r.id,
      ticker: r.ticker,
      date: r.event_date,
      price: Number(r.price),
      changePercent: Number(r.change_percent),
      dossierId: r.caused_by_dossier_id,
      headlineShort: r.headline_short,
    }));
}

/** Hemeroteca: solo con service role (sin política de lectura pública, ERRATA v1.1). */
export async function loadHemeroteca(store: EditionStore): Promise<HemerotecaSnippet[]> {
  if (!store.client || !store.canWrite) return [];
  const { data, error } = await store.client
    .from('speaker_hemeroteca')
    .select('speaker_name, speaker_role, quote_es, quoted_date, source_outlet, source_url')
    .order('quoted_date', { ascending: false })
    .limit(200);
  if (error) throw new Error(`Supabase hemeroteca: ${error.message}`);
  return (data ?? []).map((r) => ({
    speakerName: r.speaker_name,
    speakerRole: r.speaker_role,
    quoteEs: r.quote_es,
    quotedDate: r.quoted_date,
    sourceOutlet: r.source_outlet,
    sourceUrl: r.source_url,
  }));
}

function requireWriter(store: EditionStore): SupabaseClient {
  if (!store.client || !store.canWrite) throw new Error('Escritura en Supabase requiere SUPABASE_SERVICE_ROLE_KEY');
  return store.client;
}

/**
 * Elimina bytes NUL (`\u0000`), caracteres de control C0 inválidos y surrogates UTF-16
 * huérfanos (p. ej. al recortar emojis con `.slice()`), que provocan el error
 * `unsupported Unicode escape sequence` al insertar JSONB/text en PostgreSQL.
 */
export function sanitizePgString(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i]! + input[i + 1]!;
        i++;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) continue;
    out += input[i]!;
  }
  return out;
}

export function sanitizeForPostgres<T>(value: T): T {
  if (typeof value === 'string') return sanitizePgString(value) as T;
  if (Array.isArray(value)) return value.map((v) => sanitizeForPostgres(v)) as T;
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      clean[k] = sanitizeForPostgres(v);
    }
    return clean as T;
  }
  return value;
}

export async function upsertEdition(store: EditionStore, row: Omit<EditionRow, 'id'>): Promise<string> {
  const { data, error } = await requireWriter(store)
    .from('editions')
    .upsert(sanitizeForPostgres(row), { onConflict: 'edition_date' })
    .select('id')
    .single();
  if (error) throw new Error(`Supabase upsert editions: ${error.message}`);
  return (data as { id: string }).id;
}

export async function updateEditionFields(store: EditionStore, editionDate: string, fields: Partial<Omit<EditionRow, 'id' | 'edition_date'>>): Promise<void> {
  const { error } = await requireWriter(store).from('editions').update(sanitizeForPostgres(fields)).eq('edition_date', editionDate);
  if (error) throw new Error(`Supabase update editions: ${error.message}`);
}

/** Reemplaza los dossiers de la edición (corrida maestra). Inserta primero y borra después. */
export async function replaceEditionDossiers(store: EditionStore, editionId: string, editionDate: string, dossiers: DossierSemaform[]): Promise<void> {
  const client = requireWriter(store);
  const { data: existing, error: readError } = await client.from('dossiers').select('id').eq('edition_date', editionDate);
  if (readError) throw new Error(`Supabase dossiers: ${readError.message}`);
  const rows = dossiers.map((d) => sanitizeForPostgres(dossierToRow(d, editionId)));
  const { error: insertError } = await client.from('dossiers').insert(rows);
  if (insertError) throw new Error(`Supabase insert dossiers: ${insertError.message}`);
  const oldIds = (existing ?? []).map((r: { id: string }) => r.id);
  if (oldIds.length) {
    const { error } = await client.from('dossiers').delete().in('id', oldIds);
    if (error) throw new Error(`Supabase delete dossiers: ${error.message}`);
  }
}

export async function insertDossier(store: EditionStore, editionId: string, dossier: DossierSemaform): Promise<void> {
  const { error } = await requireWriter(store).from('dossiers').insert(sanitizeForPostgres(dossierToRow(dossier, editionId)));
  if (error) throw new Error(`Supabase insert dossier: ${error.message}`);
}

export async function updateDossier(store: EditionStore, dossier: DossierSemaform, editionId: string): Promise<void> {
  const { id, ...row } = sanitizeForPostgres(dossierToRow(dossier, editionId));
  const { error } = await requireWriter(store).from('dossiers').update(row).eq('id', id);
  if (error) throw new Error(`Supabase update dossier: ${error.message}`);
}

/**
 * Hemeroteca de voceros (MD #1 §5 tabla 5): cada cita verificada del día alimenta el detector de
 * contradicciones de ediciones futuras. Re-ejecutar la edición del mismo día reemplaza sus citas.
 */
export async function replaceHemerotecaQuotes(store: EditionStore, editionDate: string, dossiers: DossierSemaform[]): Promise<number> {
  const client = requireWriter(store);
  const rows = dossiers.flatMap((d) =>
    d.quotes.map((q) => ({
      speaker_name: q.speakerName,
      speaker_role: q.speakerRole,
      quote_es: q.quoteEs,
      topic_tags: d.tags,
      quoted_date: editionDate,
      source_outlet: q.sourceOutlet,
      source_url: d.sourceMatrix.find((s) => s.outletName === q.sourceOutlet)?.url ?? null,
    })),
  );
  const { error: deleteError } = await client.from('speaker_hemeroteca').delete().eq('quoted_date', editionDate);
  if (deleteError) throw new Error(`Supabase hemeroteca: ${deleteError.message}`);
  if (!rows.length) return 0;
  const { error } = await client.from('speaker_hemeroteca').insert(sanitizeForPostgres(rows));
  if (error) throw new Error(`Supabase hemeroteca: ${error.message}`);
  return rows.length;
}

/** Marcadores Causa-Efecto del día (se reemplazan por ticker y fecha al re-ejecutar). */
export async function replacePriceEvents(store: EditionStore, drafts: PriceEventDraft[]): Promise<number> {
  if (!drafts.length) return 0;
  const client = requireWriter(store);
  for (const date of new Set(drafts.map((d) => d.eventDate))) {
    const tickers = drafts.filter((d) => d.eventDate === date).map((d) => d.ticker);
    const { error } = await client.from('market_price_events').delete().eq('event_date', date).in('ticker', tickers);
    if (error) throw new Error(`Supabase market_price_events: ${error.message}`);
  }
  const { error } = await client.from('market_price_events').insert(
    sanitizeForPostgres(
      drafts.map((d) => ({
        ticker: d.ticker,
        event_date: d.eventDate,
        price: d.price,
        change_percent: d.changePercent,
        caused_by_dossier_id: d.dossierId,
        headline_short: d.headlineShort,
      })),
    ),
  );
  if (error) throw new Error(`Supabase market_price_events: ${error.message}`);
  return drafts.length;
}
