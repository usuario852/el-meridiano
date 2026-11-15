import 'server-only';
import type { DossierSemaform } from '@/types/meridiano';
import { rowToDossier, type DossierRow, type EditionRow } from '@/lib/edition-mapping';
import { createSupabaseReadClient, isSupabaseConfigured } from '@/lib/supabase-server';

export interface FrontPageData {
  edition: EditionRow;
  dossiers: DossierSemaform[];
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
    return { kind: 'READY', data: { edition: edition as EditionRow, dossiers: ((rows ?? []) as DossierRow[]).map(rowToDossier) } };
  } catch (err) {
    return { kind: 'ERROR', message: err instanceof Error ? err.message : String(err) };
  }
}
