import 'server-only';
import type { DossierSemaform } from '@/types/meridiano';
import { rowToDossier, type DossierRow, type EditionRow } from '@/lib/edition-mapping';
import { createSupabaseReadClient, isSupabaseConfigured } from '@/lib/supabase-server';

export interface FrontPageData {
  edition: EditionRow;
  dossiers: DossierSemaform[];
  /** Ediciones publicadas hasta esta fecha (la "Número N" de la línea de fecha). */
  editionNumber?: number;
}

async function countEditionsUpTo(supabase: ReturnType<typeof createSupabaseReadClient>, editionDate: string): Promise<number | undefined> {
  const { count, error } = await supabase.from('editions').select('id', { count: 'exact', head: true }).lte('edition_date', editionDate);
  return error || count == null ? undefined : count;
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
    return { kind: 'READY', data: { edition: edition as EditionRow, dossiers: ((rows ?? []) as DossierRow[]).map(rowToDossier), editionNumber } };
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
    return { kind: 'READY', data: { edition: edition as EditionRow, dossiers: ((rows ?? []) as DossierRow[]).map(rowToDossier), editionNumber } };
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

/** Índice de la Hemeroteca: ediciones publicadas (las más recientes primero) con su titular de portada. */
export async function loadEditionIndex(limit = 90): Promise<EditionIndexItem[] | { error: string }> {
  if (!isSupabaseConfigured()) return { error: 'Supabase no configurado' };
  const supabase = createSupabaseReadClient();
  const { data: editions, error } = await supabase
    .from('editions')
    .select('id, edition_date, elasticity_mode')
    .order('edition_date', { ascending: false })
    .limit(limit);
  if (error) return { error: error.message };
  const ids = (editions ?? []).map((e: { id: string }) => e.id);
  const { data: dossiers, error: dError } = ids.length
    ? await supabase.from('dossiers').select('edition_id, headline_es, is_lead_story').in('edition_id', ids)
    : { data: [], error: null };
  if (dError) return { error: dError.message };
  return (editions ?? []).map((e: { id: string; edition_date: string; elasticity_mode: string }) => {
    const own = (dossiers ?? []).filter((d: { edition_id: string }) => d.edition_id === e.id) as Array<{ headline_es: string; is_lead_story: boolean }>;
    return {
      editionDate: e.edition_date,
      elasticityMode: e.elasticity_mode,
      dossierCount: own.length,
      leadHeadline: own.find((d) => d.is_lead_story)?.headline_es ?? null,
    };
  });
}
