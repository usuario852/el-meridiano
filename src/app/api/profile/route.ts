import { NextResponse } from 'next/server';
import { buildCognitiveProfile, computeTagScores, computeTagWeights } from '@/lib/algorithm-engine';
import { rowToDossier, type DossierRow } from '@/lib/edition-mapping';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentUserPinHash } from '@/lib/session';
import { loadCognitiveState, loadTelemetryEvents } from '@/lib/telemetry-store';
import { daysAgoIsoLima, todayIsoLima, weekdayLima } from '@/lib/lima-time';

/**
 * Perfil del lector: afinidades por etiqueta (Eje 1, ordenan la portada en el cliente) y Espejo
 * Cognitivo (Eje 2). Los domingos incluye la Auditoría Dominical.
 */
export async function GET() {
  const userPinHash = await currentUserPinHash();
  if (!userPinHash) return NextResponse.json({ error: 'Sin sesión de PIN' }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Perfil no disponible: falta SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });
  }
  try {
    const supabase = createSupabaseServiceClient();
    const now = Date.now();
    const [events, state, todayRows, weekRows] = await Promise.all([
      loadTelemetryEvents(supabase, userPinHash, new Date(now - 31 * 86_400_000).toISOString()),
      loadCognitiveState(supabase, userPinHash),
      supabase.from('dossiers').select('*').eq('edition_date', todayIsoLima()),
      supabase.from('dossiers').select('id, headline_es, objective_magnitude_score').gte('edition_date', daysAgoIsoLima(7)),
    ]);
    const todayDossiers = ((todayRows.data ?? []) as DossierRow[]).map(rowToDossier);
    const weekDossiers = (weekRows.data ?? []).map((r: { id: string; headline_es: string; objective_magnitude_score: number }) => ({
      id: r.id,
      headlineEs: r.headline_es,
      objectiveMagnitudeScore: r.objective_magnitude_score,
    }));
    const profile = buildCognitiveProfile({
      events,
      formatWeights: state.formatWeights,
      todayDossiers,
      weekDossiers,
      now,
      isSunday: weekdayLima() === 0,
    });
    const tagScores = Object.fromEntries(computeTagScores(computeTagWeights(events, now)));
    return NextResponse.json({ profile, tagScores, calibrated: state.isDayOneCalibrated, formatWeights: state.formatWeights });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
