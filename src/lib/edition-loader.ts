import 'server-only';
import type { DossierSemaform } from '@/types/meridiano';
import { rowToDossier, type DossierRow, type EditionRow } from '@/lib/edition-mapping';
import { dossierSlug } from '@/lib/edition-rules';
import { isLatinAmerica } from '@/lib/front-sections';
import { daysAgoIsoLima } from '@/lib/lima-time';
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
    if (!edition) return { kind: 'EMPTY' };
    const { data: rows, error: dossierError } = await supabase
      .from('dossiers')
      .select('*')
      .eq('edition_id', (edition as EditionRow).id)
      .order('objective_magnitude_score', { ascending: false });
    if (dossierError) return { kind: 'ERROR', message: dossierError.message };
    const editionNumber = await countEditionsUpTo(supabase, (edition as EditionRow).edition_date);
    return {
      kind: 'READY',
      data: {
        edition: edition as EditionRow,
        dossiers: ((rows ?? []) as DossierRow[]).map(rowToDossier).map(withSlug),
        editionNumber,
      },
    };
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
    if (!edition) return { kind: 'EMPTY' };
    const { data: rows, error: dossierError } = await supabase
      .from('dossiers')
      .select('*')
      .eq('edition_id', (edition as EditionRow).id)
      .order('objective_magnitude_score', { ascending: false });
    if (dossierError) return { kind: 'ERROR', message: dossierError.message };
    const editionNumber = await countEditionsUpTo(supabase, (edition as EditionRow).edition_date);
    return {
      kind: 'READY',
      data: {
        edition: edition as EditionRow,
        dossiers: ((rows ?? []) as DossierRow[]).map(rowToDossier).map(withSlug),
        editionNumber,
      },
    };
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
  const { data, error } = await supabase.from('dossiers').select('*').in('id', clean);
  if (error || !data) return [];
  const map = new Map(((data as DossierRow[]).map(rowToDossier).map(withSlug)).map((d) => [d.id, d]));
  return clean.map((id) => map.get(id)).filter((d): d is DossierSemaform => Boolean(d));
}

// ---------------------------------------------------------------------------
// v2.0 · Cargadores de plataforma íntegra: secciones, /en-vivo, /noticia/[slug], /tema/[tag] y /buscar
// ---------------------------------------------------------------------------

export type PortalSectionSlug =
  | 'peru'
  | 'economia'
  | 'mercados'
  | 'politica'
  | 'latam'
  | 'mundo'
  | 'tecnologia'
  | 'ciencia'
  | 'deportes'
  | 'cultura';

export interface SectionDefinition {
  slug: PortalSectionSlug;
  title: string;
  subtitle: string;
  color: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
}

export const PORTAL_SECTIONS: Record<PortalSectionSlug, SectionDefinition> = {
  peru: { slug: 'peru', title: 'Perú', subtitle: 'Política nacional, Lima, regiones, leyes y servicios', color: 'POLITICA' },
  economia: { slug: 'economia', title: 'Economía y negocios', subtitle: 'Bolsillo, empleo, empresas, minería y finanzas en el Perú', color: 'ECONOMIA' },
  mercados: { slug: 'mercados', title: 'Mercados y banca', subtitle: 'Dólar BCRP, BVL, cuatro grandes bancos, materias primas y Wall Street', color: 'ECONOMIA' },
  politica: { slug: 'politica', title: 'Política y Congreso', subtitle: 'Ejecutivo, Congreso, justicia, elecciones y fiscalización', color: 'POLITICA' },
  latam: { slug: 'latam', title: 'América Latina', subtitle: 'Economía, elecciones y actualidad en la región', color: 'POLITICA' },
  mundo: { slug: 'mundo', title: 'Mundo', subtitle: 'Geopolítica, potencias, comercio global y diplomacia', color: 'POLITICA' },
  tecnologia: { slug: 'tecnologia', title: 'Tecnología e IA', subtitle: 'Inteligencia artificial, semiconductores, ciberseguridad e industria digital', color: 'ECONOMIA' },
  ciencia: { slug: 'ciencia', title: 'Ciencia y salud', subtitle: 'Medicina, clima, medioambiente e investigación científica', color: 'CULTURA' },
  deportes: { slug: 'deportes', title: 'Deportes', subtitle: 'Liga 1, Selección peruana, Europa, F1, NBA, tenis y esports', color: 'DEPORTES' },
  cultura: { slug: 'cultura', title: 'Cultura y vida', subtitle: 'Cine, música, libros, arte y espectáculos en Lima y el mundo', color: 'CULTURA' },
};

export function matchesPortalSection(d: DossierSemaform, section: PortalSectionSlug): boolean {
  switch (section) {
    case 'peru':
      return d.geography === 'PERU' || d.geography === 'AMBOS';
    case 'economia':
      return d.category === 'ECONOMIA' || d.topic === 'ECONOMIA' || d.topic === 'MERCADOS';
    case 'mercados':
      return (
        d.topic === 'MERCADOS' ||
        d.macroThreadSlug === 'banca-bcrp' ||
        d.inlineTickers.length > 0 ||
        /\b(bcrp|bvl|d[oó]lar|banco|banca|bolsa|cobre|oro|tasa|inflaci[oó]n|acciones|bonos|fed)\b/i.test(`${d.headlineEs} ${d.tags.join(' ')}`)
      );
    case 'politica':
      return (d.category === 'POLITICA' || d.topic === 'POLITICA' || d.topic === 'LIMA_REGIONES') && d.geography !== 'MUNDO';
    case 'latam':
      return d.geography === 'MUNDO' && isLatinAmerica(d);
    case 'mundo':
      return d.geography === 'MUNDO' && !isLatinAmerica(d);
    case 'tecnologia':
      return (
        d.topic === 'TECNOLOGIA' ||
        /\b(inteligencia artificial|\bia\b|openai|nvidia|google|apple|microsoft|meta|chips?|semiconduct|ciber|software|tecnolog)/i.test(
          `${d.headlineEs} ${d.tags.join(' ')}`,
        )
      );
    case 'ciencia':
      return (
        d.topic === 'CIENCIA_SALUD' ||
        d.topic === 'CLIMA_DESASTRES' ||
        /\b(salud|minsa|oms|ciencia|dengue|vacuna|c[aá]ncer|clima|sismo|senamhi|el ni[ñn]o|nasa|amazon[ií]a)\b/i.test(
          `${d.headlineEs} ${d.tags.join(' ')}`,
        )
      );
    case 'deportes':
      return d.category === 'DEPORTES' || d.topic === 'DEPORTES';
    case 'cultura':
      return d.category === 'CULTURA' || d.topic === 'ENTRETENIMIENTO';
  }
}

export interface DossierFeedResult {
  items: DossierSemaform[];
  hasMore: boolean;
}

/**
 * Carga dossiers paginados a través de múltiples días (Hemeroteca viva), con filtro opcional
 * por sección, búsqueda textual, etiqueta o modo cronológico (`live`).
 */
export async function loadDossiersFeed({
  section,
  query,
  tag,
  mode = 'recent',
  excludeEditionDate,
  offset = 0,
  limit = 24,
  daysBack = 21,
}: {
  section?: PortalSectionSlug;
  query?: string;
  tag?: string;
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

  const qText = query?.trim() ?? '';
  const tagText = tag?.trim() ?? '';
  const needsMemoryFilter =
    mode === 'live' ||
    Boolean(section && ['mercados', 'latam', 'mundo', 'tecnologia', 'ciencia', 'politica'].includes(section)) ||
    Boolean(tagText) ||
    Boolean(qText);
  const fetchWindow = needsMemoryFilter
    ? Math.min(500, Math.max(mode === 'live' ? 240 : 250, (safeOffset + safeLimit) * 4 + 120))
    : safeLimit + 1;

  let q = supabase.from('dossiers').select('*').gte('edition_date', daysAgoIsoLima(qText || tagText ? 90 : mode === 'live' ? 7 : daysBack));
  if (excludeEditionDate) q = q.neq('edition_date', excludeEditionDate);

  // Filtros SQL directos que reducen el conjunto sin perder cobertura.
  if (section === 'deportes') q = q.eq('category', 'DEPORTES');
  else if (section === 'economia') q = q.eq('category', 'ECONOMIA');
  else if (section === 'peru') q = q.in('geography', ['PERU', 'AMBOS']);
  else if (section === 'latam' || section === 'mundo') q = q.eq('geography', 'MUNDO');

  if (mode === 'live') {
    q = q.order('edition_date', { ascending: false }).order('created_at', { ascending: false });
  } else {
    q = q.order('edition_date', { ascending: false }).order('objective_magnitude_score', { ascending: false });
  }

  q = needsMemoryFilter ? q.range(0, fetchWindow - 1) : q.range(safeOffset, safeOffset + safeLimit);

  const { data, error } = await q;
  if (error || !data) return { items: [], hasMore: false };

  let dossiers = (data as DossierRow[]).map(rowToDossier).map(withSlug);

  if (section) dossiers = dossiers.filter((d) => matchesPortalSection(d, section));
  if (qText) {
    const tokens = qText
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length) {
      dossiers = dossiers.filter((d) => {
        const hay = [d.headlineEs, d.deckSummaryEs, ...d.tags, d.team ?? '', ...d.verifiedFactsParagraphsEs.slice(0, 2)]
          .join(' ')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return tokens.every((t) => hay.includes(t));
      });
    }
  }
  if (tagText) {
    const needle = tagText.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    dossiers = dossiers.filter((d) => {
      const hay = [...d.tags, d.headlineEs, d.deckSummaryEs, d.team ?? '']
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return hay.includes(needle);
    });
  }

  // En modo live, orden cronológico estricto por la marca real más reciente de publicación o actualización intradía.
  if (mode === 'live') {
    const liveTs = (d: DossierSemaform): number => {
      const first = d.firstReportedAt ? Date.parse(d.firstReportedAt) : 0;
      const last = d.lastSourceAt ? Date.parse(d.lastSourceAt) : 0;
      const fallback = Date.parse(`${d.editionDate}T11:45:00Z`) || 0;
      return Math.max(Number.isFinite(first) ? first : 0, Number.isFinite(last) ? last : 0) || fallback;
    };
    dossiers.sort((a, b) => liveTs(b) - liveTs(a));
  }

  // Deduplica por semanticHash entre ediciones consecutivas si apareciera el mismo hilo.
  const seen = new Set<string>();
  const unique: DossierSemaform[] = [];
  for (const d of dossiers) {
    const key = `${d.editionDate}:${d.semanticHash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(d);
  }

  if (needsMemoryFilter) {
    const slice = unique.slice(safeOffset, safeOffset + safeLimit);
    return { items: slice, hasMore: unique.length > safeOffset + safeLimit };
  }
  const hasMore = unique.length > safeLimit;
  return { items: unique.slice(0, safeLimit), hasMore };
}

/** Busca un dossier individual por UUID completo o por su slug `/noticia/[slug]`. */
export async function loadDossierBySlugOrId(slugOrId: string): Promise<{ dossier: DossierSemaform; related: DossierSemaform[] } | null> {
  if (!isSupabaseConfigured()) return null;
  const clean = decodeURIComponent(slugOrId).trim();
  if (!clean) return null;
  const supabase = createSupabaseReadClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

  let row: DossierRow | null = null;
  if (isUuid) {
    const { data } = await supabase.from('dossiers').select('*').eq('id', clean).maybeSingle();
    row = (data as DossierRow | null) ?? null;
  } else {
    // Intenta coincidencia directa por `extras->>slug`, luego por los 8 hex finales del UUID.
    const { data: bySlug } = await supabase.from('dossiers').select('*').eq('extras->>slug', clean).limit(1).maybeSingle();
    row = (bySlug as DossierRow | null) ?? null;
    if (!row) {
      const hex = clean.split('-').at(-1) ?? '';
      if (/^[0-9a-f]{8}$/i.test(hex)) {
        const { data: recent } = await supabase
          .from('dossiers')
          .select('*')
          .order('edition_date', { ascending: false })
          .limit(600);
        row = ((recent ?? []) as DossierRow[]).find((r) => r.id.toLowerCase().startsWith(hex.toLowerCase())) ?? null;
      }
    }
  }
  if (!row) return null;
  const dossier = withSlug(rowToDossier(row));

  const { data: relRows } = await supabase
    .from('dossiers')
    .select('*')
    .eq('category', dossier.category)
    .neq('id', dossier.id)
    .order('edition_date', { ascending: false })
    .order('objective_magnitude_score', { ascending: false })
    .limit(6);

  const related = ((relRows ?? []) as DossierRow[]).map(rowToDossier).map(withSlug);
  return { dossier, related };
}
