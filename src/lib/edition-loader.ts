import 'server-only';
import type { DossierSemaform } from '@/types/meridiano';
import { DOSSIER_COLUMNS, rowToDossier, type DossierRow, type EditionRow } from '@/lib/edition-mapping';
import { dossierSlug } from '@/lib/dossier-basics';
import {
  isNormaLegalDossier,
  matchesPortalSection,
  PORTAL_SECTIONS,
  type PortalSectionSlug,
  type SectionDefinition,
} from '@/lib/portal-sections';
export { isNormaLegalDossier, matchesPortalSection, PORTAL_SECTIONS, type PortalSectionSlug, type SectionDefinition };
import { daysAgoIsoLima } from '@/lib/lima-time';
import { anyOfFilter, foldText, GENERIC_TAGS, NORMAS_FILTER, searchFilter } from '@/lib/archive-search';
import { createSupabaseReadClient, isSupabaseConfigured } from '@/lib/supabase-server';

export interface FrontPageData {
  edition: EditionRow;
  dossiers: DossierSemaform[];
  editionNumber?: number;
}

async function countEditionsUpTo(supabase: ReturnType<typeof createSupabaseReadClient>, editionDate: string): Promise<number | undefined> {
  const { count, error } = await supabase.from('editions').select('id', { count: 'exact', head: true }).lte('edition_date', editionDate);
  return error || count == null ? undefined : count;
}

function withSlug(d: DossierSemaform): DossierSemaform {
  return d.slug ? d : { ...d, slug: dossierSlug(d.headlineEs, d.id) };
}

export type FrontPageResult =
  | { kind: 'READY'; data: FrontPageData }
  | { kind: 'NOT_CONFIGURED' }
  | { kind: 'EMPTY' }
  | { kind: 'ERROR'; message: string };

type ReadClient = ReturnType<typeof createSupabaseReadClient>;

async function hydrateFrontPage(supabase: ReadClient, edition: EditionRow): Promise<FrontPageResult> {
  const [dossierRes, editionNumber] = await Promise.all([
    supabase.from('dossiers').select(DOSSIER_COLUMNS).eq('edition_id', edition.id).order('objective_magnitude_score', { ascending: false }).order('id'),
    countEditionsUpTo(supabase, edition.edition_date),
  ]);
  if (dossierRes.error) return { kind: 'ERROR', message: dossierRes.error.message };
  return {
    kind: 'READY',
    data: { edition, dossiers: ((dossierRes.data ?? []) as unknown as DossierRow[]).map(rowToDossier).map(withSlug), editionNumber },
  };
}

/** Última edición publicada + sus dossiers, leídos con la clave anon (RLS de solo lectura). */
export async function loadFrontPage(): Promise<FrontPageResult> {
  if (!isSupabaseConfigured()) return { kind: 'NOT_CONFIGURED' };
  try {
    const supabase = createSupabaseReadClient();
    const { data: edition, error } = await supabase
      .from('editions')
      .select('*')
      .order('edition_date', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { kind: 'ERROR', message: error.message };
    return edition ? await hydrateFrontPage(supabase, edition as EditionRow) : { kind: 'EMPTY' };
  } catch (err) {
    return { kind: 'ERROR', message: err instanceof Error ? err.message : String(err) };
  }
}

/** Edición de una fecha concreta (Hemeroteca). */
export async function loadFrontPageByDate(editionDate: string): Promise<FrontPageResult> {
  if (!isSupabaseConfigured()) return { kind: 'NOT_CONFIGURED' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(editionDate)) return { kind: 'EMPTY' };
  try {
    const supabase = createSupabaseReadClient();
    const { data: edition, error } = await supabase.from('editions').select('*').eq('edition_date', editionDate).maybeSingle();
    if (error) return { kind: 'ERROR', message: error.message };
    return edition ? await hydrateFrontPage(supabase, edition as EditionRow) : { kind: 'EMPTY' };
  } catch (err) {
    return { kind: 'ERROR', message: err instanceof Error ? err.message : String(err) };
  }
}

export interface EditionIndexItem {
  editionDate: string;
  elasticityMode: string;
  dossierCount: number;
  leadHeadline: string | null;
}

/** Índice de la Hemeroteca: ediciones publicadas (más recientes primero) con conteo exacto y titular de portada. */
export async function loadEditionIndex(limit = 90): Promise<EditionIndexItem[] | { error: string }> {
  if (!isSupabaseConfigured()) return { error: 'Supabase no configurado' };
  const supabase = createSupabaseReadClient();
  const { data: editions, error } = await supabase
    .from('editions')
    .select('id, edition_date, elasticity_mode')
    .order('edition_date', { ascending: false })
    .limit(limit);
  if (error) return { error: error.message };
  const rows = (editions ?? []) as Array<{ id: string; edition_date: string; elasticity_mode: string }>;
  const ids = rows.map((e) => e.id);
  if (!ids.length) return [];

  // Consulta 1: solo los titulares de Gran Portada (≤ 90 filas, nunca supera el tope de 1,000 de PostgREST).
  const leadPromise = supabase
    .from('dossiers')
    .select('edition_id, headline_es')
    .in('edition_id', ids)
    .eq('is_lead_story', true);

  // Consulta 2: conteo exacto por bloques de 8 ediciones para no tocar el límite de 1,000 filas por consulta.
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 8) chunks.push(ids.slice(i, i + 8));
  const [leadRes, ...countResponses] = await Promise.all([
    leadPromise,
    ...chunks.map((chunk) => supabase.from('dossiers').select('edition_id, headline_es').in('edition_id', chunk).limit(1000)),
  ]);

  if (leadRes.error) return { error: leadRes.error.message };
  const leadByEdition = new Map<string, string>();
  for (const r of (leadRes.data ?? []) as Array<{ edition_id: string; headline_es: string }>) {
    if (!leadByEdition.has(r.edition_id)) leadByEdition.set(r.edition_id, r.headline_es);
  }

  const countByEdition = new Map<string, number>();
  const fallbackHeadline = new Map<string, string>();
  for (const res of countResponses) {
    if (res.error) continue;
    for (const r of (res.data ?? []) as Array<{ edition_id: string; headline_es: string }>) {
      countByEdition.set(r.edition_id, (countByEdition.get(r.edition_id) ?? 0) + 1);
      if (!fallbackHeadline.has(r.edition_id) && r.headline_es) fallbackHeadline.set(r.edition_id, r.headline_es);
    }
  }

  return rows.map((e) => ({
    editionDate: e.edition_date,
    elasticityMode: e.elasticity_mode,
    dossierCount: countByEdition.get(e.id) ?? 0,
    leadHeadline: leadByEdition.get(e.id) ?? fallbackHeadline.get(e.id) ?? null,
  }));
}

/** Carga únicamente los metadatos de la última edición (mercados, deportes, clima) sin descargar 100 dossiers. */
export async function loadLatestEditionMeta(): Promise<EditionRow | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createSupabaseReadClient();
  const { data } = await supabase.from('editions').select('*').order('edition_date', { ascending: false }).limit(1).maybeSingle();
  return (data as EditionRow | null) ?? null;
}

/** Hidrata dossiers concretos por UUID (para `/guardados` y `/api/bookmarks`). */
export async function loadDossiersByIds(ids: string[]): Promise<DossierSemaform[]> {
  if (!isSupabaseConfigured() || !ids.length) return [];
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 60);
  if (!clean.length) return [];
  const supabase = createSupabaseReadClient();
  const { data, error } = await supabase.from('dossiers').select(DOSSIER_COLUMNS).in('id', clean);
  if (error || !data) return [];
  const map = new Map(((data as unknown as DossierRow[]).map(rowToDossier).map(withSlug)).map((d) => [d.id, d]));
  return clean.map((id) => map.get(id)).filter((d): d is DossierSemaform => Boolean(d));
}

// ---------------------------------------------------------------------------
// v3.0 · Cargadores de plataforma íntegra: secciones, /normas, /para-ti, /en-vivo, /noticia/[slug], /tema/[tag] y /buscar
// ---------------------------------------------------------------------------

export interface DossierFeedResult {
  items: DossierSemaform[];
  hasMore: boolean;
}

const SCAN_BATCH = 200;
const LIVE_DAYS = 7;
/** Tope de filas revisadas por página: ~10 días de notas para las secciones que se deciden por texto. */
const SCAN_MAX_ROWS = 2000;

const sameKey = (d: DossierSemaform) => `${d.editionDate}:${d.semanticHash}`;

/**
 * Notas paginadas de toda la Hemeroteca, con filtro por sección, búsqueda, etiqueta o modo cronológico.
 *
 * El texto lo filtra Postgres (`search_tsv`, índice GIN), así que buscar llega a la primera edición y no
 * solo a las últimas 600 notas. Lo que depende de reglas de `portal-sections` se revisa por bloques hasta
 * llenar la página.
 */
export async function loadDossiersFeed({
  section,
  query,
  tag,
  terms,
  normasOnly = false,
  mode = 'recent',
  excludeEditionDate,
  offset = 0,
  limit = 24,
  daysBack,
}: {
  section?: PortalSectionSlug;
  query?: string;
  tag?: string;
  terms?: string[];
  normasOnly?: boolean;
  mode?: 'recent' | 'live';
  excludeEditionDate?: string;
  offset?: number;
  limit?: number;
  daysBack?: number;
}): Promise<DossierFeedResult> {
  if (!isSupabaseConfigured()) return { items: [], hasMore: false };
  const supabase = createSupabaseReadClient();
  const safeLimit = Math.min(60, Math.max(1, limit));
  const safeOffset = Math.max(0, offset);
  const wanted = safeOffset + safeLimit + 1;

  const qText = query?.trim() ?? '';
  const tagText = tag?.trim() ?? '';
  const cleanTerms = (terms ?? []).map((t) => t.trim()).filter((t) => t.length >= 2).slice(0, 20);
  // Un término que nombra una sección del portal usa su regla dedicada en vez de la palabra suelta.
  const sectionTerms = cleanTerms.map((t) => foldText(t)).filter((t): t is PortalSectionSlug => t in PORTAL_SECTIONS);
  const textFilter = qText
    ? searchFilter(qText)
    : tagText
      ? anyOfFilter([tagText])
      : cleanTerms.length && !sectionTerms.length
        ? anyOfFilter(cleanTerms)
        : null;
  if (qText && !textFilter) return { items: [], hasMore: false };

  const accept = (d: DossierSemaform): boolean => {
    if (section && !matchesPortalSection(d, section)) return false;
    if (normasOnly && !isNormaLegalDossier(d)) return false;
    if (sectionTerms.length) {
      if (sectionTerms.some((t) => matchesPortalSection(d, t))) return true;
      const hay = foldText([d.headlineEs, d.deckSummaryEs, ...d.tags, d.team ?? ''].join(' '));
      return cleanTerms.some((t) => hay.includes(foldText(t)));
    }
    return true;
  };

  const page = (from: number, size: number) => {
    let q = supabase.from('dossiers').select(DOSSIER_COLUMNS);
    const since = daysBack ?? (mode === 'live' ? LIVE_DAYS : null);
    if (since) q = q.gte('edition_date', daysAgoIsoLima(since));
    if (excludeEditionDate) q = q.neq('edition_date', excludeEditionDate);
    if (textFilter) q = q.or(textFilter);
    if (normasOnly) q = q.in('category', ['ECONOMIA', 'POLITICA']).or(NORMAS_FILTER);
    if (section === 'peru' || section === 'regiones') q = q.in('geography', ['PERU', 'AMBOS']);
    else if (section === 'latam' || section === 'mundo') q = q.eq('geography', 'MUNDO');
    else if (section === 'politica') q = q.neq('geography', 'MUNDO');
    // En vivo: la marca real del último cambio, no la hora en que se creó la nota.
    q =
      mode === 'live'
        ? q.order('extras->>lastSourceAt', { ascending: false, nullsFirst: false })
        : q.order('edition_date', { ascending: false }).order('objective_magnitude_score', { ascending: false });
    return q.order('id').range(from, from + size - 1);
  };

  const seen = new Set<string>();
  const found: DossierSemaform[] = [];
  const batch = section || normasOnly || sectionTerms.length ? SCAN_BATCH : Math.min(SCAN_BATCH, wanted + 8);
  for (let from = 0; from < SCAN_MAX_ROWS + safeOffset && found.length < wanted; from += batch) {
    const { data, error } = await page(from, batch);
    if (error) throw new Error(`No se pudo leer el archivo: ${error.message}`);
    const rows = (data ?? []) as unknown as DossierRow[];
    for (const d of rows.map(rowToDossier).map(withSlug)) {
      if (seen.has(sameKey(d)) || !accept(d)) continue;
      seen.add(sameKey(d));
      found.push(d);
    }
    if (rows.length < batch) break;
  }
  return { items: found.slice(safeOffset, safeOffset + safeLimit), hasMore: found.length >= wanted };
}

/** Relacionadas: primero lo que comparte etiquetas concretas; si falta, el mismo hilo o la misma sección. */
async function loadRelated(supabase: ReadClient, d: DossierSemaform, max = 6): Promise<DossierSemaform[]> {
  const specific = d.tags.filter((t) => t.length >= 4 && !GENERIC_TAGS.has(foldText(t))).slice(0, 5);
  const [byTag, bySection] = await Promise.all([
    specific.length
      ? supabase
          .from('dossiers')
          .select(DOSSIER_COLUMNS)
          .or(anyOfFilter(specific) ?? '')
          .neq('id', d.id)
          .order('edition_date', { ascending: false })
          .order('objective_magnitude_score', { ascending: false })
          .limit(24)
      : null,
    supabase
      .from('dossiers')
      .select(DOSSIER_COLUMNS)
      .eq('category', d.category)
      .eq('geography', d.geography)
      .neq('id', d.id)
      .lte('edition_date', d.editionDate)
      .order('edition_date', { ascending: false })
      .order('objective_magnitude_score', { ascending: false })
      .limit(max),
  ]);
  const wantedTags = new Set(specific.map(foldText));
  const shared = (x: DossierSemaform) => x.tags.filter((t) => wantedTags.has(foldText(t))).length;
  const toDossiers = (rows: unknown) => ((rows ?? []) as DossierRow[]).map(rowToDossier).map(withSlug);
  const near = toDossiers(byTag?.data).sort((a, b) => shared(b) - shared(a) || b.editionDate.localeCompare(a.editionDate));
  const out = new Map<string, DossierSemaform>();
  for (const x of [...near, ...toDossiers(bySection.data)]) {
    if (out.size >= max) break;
    if (x.headlineEs !== d.headlineEs) out.set(x.id, x);
  }
  return [...out.values()];
}

/** Busca un dossier individual por UUID completo o por su slug `/noticia/[slug]`. */
export async function loadDossierBySlugOrId(slugOrId: string): Promise<{ dossier: DossierSemaform; related: DossierSemaform[] } | null> {
  if (!isSupabaseConfigured()) return null;
  let clean: string;
  try {
    clean = decodeURIComponent(slugOrId).trim();
  } catch {
    return null;
  }
  if (!clean) return null;
  const supabase = createSupabaseReadClient();
  const one = async (apply: (q: ReturnType<typeof base>) => ReturnType<typeof base>): Promise<DossierRow | null> => {
    const { data, error } = await apply(base()).limit(1).maybeSingle();
    if (error) throw new Error(`No se pudo leer la nota: ${error.message}`);
    return (data as unknown as DossierRow | null) ?? null;
  };
  const base = () => supabase.from('dossiers').select(DOSSIER_COLUMNS);

  let row: DossierRow | null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
    row = await one((q) => q.eq('id', clean));
  } else {
    // El titular puede cambiar durante el día y con él el slug; los 8 hex finales del UUID no cambian.
    const hex = clean.split('-').at(-1)?.toLowerCase() ?? '';
    row = await one((q) => q.eq('extras->>slug', clean));
    if (!row && /^[0-9a-f]{8}$/.test(hex)) {
      row = await one((q) => q.gte('id', `${hex}-0000-0000-0000-000000000000`).lte('id', `${hex}-ffff-ffff-ffff-ffffffffffff`));
    }
  }
  if (!row) return null;
  const dossier = withSlug(rowToDossier(row));
  return { dossier, related: await loadRelated(supabase, dossier) };
}
