import { NextResponse } from 'next/server';
import { editionHealth } from '@/lib/edition-health';
import { MASTER_PULSE_HOUR } from '@/lib/edition-store';
import type { StoryTopic } from '@/types/meridiano';
import { sectionOf } from '@/lib/front-sections';
import { createSupabaseReadClient, isSupabaseConfigured } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/health (doc 08 §6.2.7): ¿la edición mostrada es la de hoy y los pulsos siguen llegando?
 * 200 si todo está al día, 503 si no, para que cualquier monitor externo avise sin leer el cuerpo.
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: false, reason: 'Supabase no configurado' }, { status: 503, headers });
  const supabase = createSupabaseReadClient();
  const { data, error } = await supabase
    .from('editions')
    .select('id, edition_date, last_pulse_hour_lima, updated_at')
    .order('edition_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return NextResponse.json({ ok: false, reason: error ? 'La base no responde' : 'Sin ediciones' }, { status: 503, headers });

  const { data: rows, error: rowsError } = await supabase
    .from('dossiers')
    .select('pulse_hour, category, geography, headline_es, deck_summary_es, tags, topic:extras->>topic')
    .eq('edition_id', data.id)
    .limit(1000);
  if (rowsError) return NextResponse.json({ ok: false, reason: 'La base no responde' }, { status: 503, headers });

  const sections = (rows ?? []).map((r) =>
    sectionOf({ category: r.category, geography: r.geography, topic: (r.topic as StoryTopic | null) ?? undefined, headlineEs: r.headline_es, deckSummaryEs: r.deck_summary_es ?? '', tags: r.tags ?? [] }),
  );
  const health = {
    ...editionHealth({
      lastEditionDate: data.edition_date as string,
      lastPulseHourLima: data.last_pulse_hour_lima as string,
      updatedAt: data.updated_at as string,
      noteCount: sections.length,
      masterNoteCount: (rows ?? []).filter((r) => r.pulse_hour === MASTER_PULSE_HOUR).length,
    }),
    negociosPeru: sections.filter((s) => s === 'ECON_PE').length,
    americaLatina: sections.filter((s) => s === 'LATAM').length,
  };
  return NextResponse.json(health, { status: health.ok ? 200 : 503, headers });
}
