import { NextResponse } from 'next/server';
import type { HeadlineCognitiveFormat } from '@/types/meridiano';
import { updateFormatWeights } from '@/lib/algorithm-engine';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentUserPinHash } from '@/lib/session';
import { loadCognitiveState, saveCognitiveState } from '@/lib/telemetry-store';
import { todayIsoLima } from '@/lib/lima-time';

/**
 * Registro de Doble Eje (MD #4 v1.1 §2). El cliente solo envía MEDIDAS; categoría, geografía, etiquetas,
 * formato, tipo de contrapeso, eje y horizonte se leen del dossier en Supabase (no se confía en el cliente).
 * Sin sesión de PIN la telemetría se descarta en silencio (204).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const int = (v: unknown, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;
  return Math.min(max, Math.max(min, n));
};

interface DossierFacts {
  id: string;
  category: string;
  geography: string;
  tags: string[];
  headline_format: string;
  counterweight_type: string;
  steelman_debate: { ideologicalAxisTag?: string } | null;
  temporal_horizon: number;
}

export async function POST(req: Request) {
  const userPinHash = await currentUserPinHash();
  if (!userPinHash) return new NextResponse(null, { status: 204 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Telemetría sin almacenamiento: falta SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    // sendBeacon envía text/plain: se parsea el texto como JSON.
    body = JSON.parse(await req.text()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const supabase = createSupabaseServiceClient();
  const eventType = body.eventType;
  const ids =
    eventType === 'IMPRESSION_NO_CLICK'
      ? (Array.isArray(body.dossierIds) ? body.dossierIds : []).filter((v): v is string => typeof v === 'string' && UUID.test(v)).slice(0, 100)
      : typeof body.dossierId === 'string' && UUID.test(body.dossierId)
        ? [body.dossierId]
        : [];
  if (!ids.length || !['OPEN', 'IMPRESSION_NO_CLICK', 'VOTE'].includes(String(eventType))) {
    return NextResponse.json({ error: 'Evento inválido' }, { status: 400 });
  }

  const { data: facts, error } = await supabase
    .from('dossiers')
    .select('id, category, geography, tags, headline_format, counterweight_type, steelman_debate, temporal_horizon')
    .in('id', ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const byId = new Map(((facts ?? []) as DossierFacts[]).map((d) => [d.id, d]));

  const base = (d: DossierFacts) => ({
    user_pin_hash: userPinHash,
    dossier_id: d.id,
    category: d.category,
    geography: d.geography,
    tags: d.tags,
    headline_format: d.headline_format,
    counterweight_type: d.counterweight_type,
    ideological_axis_tag: d.steelman_debate?.ideologicalAxisTag ?? null,
    temporal_horizon: d.temporal_horizon,
  });

  let rows: Record<string, unknown>[] = [];
  if (eventType === 'OPEN') {
    const d = byId.get(ids[0]!);
    if (!d) return NextResponse.json({ error: 'Dossier inexistente' }, { status: 404 });
    const ttc = body.timeToClickMs == null ? null : int(body.timeToClickMs, 300, 60_000);
    rows = [
      {
        ...base(d),
        event_type: 'OPEN',
        time_to_click_ms: ttc,
        active_dwell_seconds: int(body.activeDwellSeconds, 0, 180),
        thesis_a_dwell_seconds: int(body.thesisADwellSeconds, 0, 180),
        thesis_b_dwell_seconds: int(body.thesisBDwellSeconds, 0, 180),
        distinct_outlets_opened: int(body.distinctOutletsOpened, 0, 20),
        opened_both_perspectives: body.openedBothPerspectives === true,
        toggled_translation: body.toggledTranslation === true,
        device_type: body.deviceType === 'mobile' ? 'mobile' : 'desktop',
      },
    ];
    // Prominencia de formato (§3.4): solo tras un OPEN rápido.
    if (ttc != null && ttc < 3500) {
      const state = await loadCognitiveState(supabase, userPinHash);
      await saveCognitiveState(supabase, userPinHash, {
        format_weights: updateFormatWeights(state.formatWeights, d.headline_format as HeadlineCognitiveFormat, ttc),
      });
    }
  } else if (eventType === 'VOTE') {
    const d = byId.get(ids[0]!);
    const vote = body.explicitVote === 1 ? 1 : body.explicitVote === -1 ? -1 : 0;
    if (!d || !vote) return NextResponse.json({ error: 'Voto inválido' }, { status: 400 });
    rows = [{ ...base(d), event_type: 'VOTE', explicit_vote: vote, time_to_click_ms: null }];
  } else {
    // Si el dossier ya se abrió hoy, la impresión sin clic se descarta.
    const { data: opened } = await supabase
      .from('user_telemetry')
      .select('dossier_id')
      .eq('user_pin_hash', userPinHash)
      .eq('event_type', 'OPEN')
      .in('dossier_id', ids)
      .gte('created_at', `${todayIsoLima()}T05:00:00Z`);
    const openedIds = new Set((opened ?? []).map((r: { dossier_id: string }) => r.dossier_id));
    rows = ids
      .filter((id) => !openedIds.has(id) && byId.has(id))
      .map((id) => ({ ...base(byId.get(id)!), event_type: 'IMPRESSION_NO_CLICK', time_to_click_ms: null }));
  }

  if (rows.length) {
    const { error: insertError } = await supabase.from('user_telemetry').insert(rows);
    if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
