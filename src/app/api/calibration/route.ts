import { NextResponse } from 'next/server';
import type { HeadlineCognitiveFormat, StoryTopic } from '@/types/meridiano';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentSession } from '@/lib/session';
import { saveCognitiveState } from '@/lib/telemetry-store';
import { normalizePrefs } from '@/lib/reader-prefs';

const FORMATS: HeadlineCognitiveFormat[] = ['DATA_DRIVEN', 'CONFLICT_DRIVEN', 'STRATEGIC_ACTOR'];

/** Etiquetas con que cada tema siembra el historial del lector (decaen con el tiempo como cualquier lectura). */
const TOPIC_SEED: Record<StoryTopic, { category: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA'; tags: string[] }> = {
  POLITICA: { category: 'POLITICA', tags: ['Congreso', 'Gobierno', 'Elecciones', 'Justicia'] },
  ECONOMIA: { category: 'ECONOMIA', tags: ['Economía', 'Empleo', 'Precios', 'Pensiones', 'Impuestos'] },
  MERCADOS: { category: 'ECONOMIA', tags: ['BCRP', 'Dólar', 'Bolsa', 'Banca', 'Cobre'] },
  DEPORTES: { category: 'DEPORTES', tags: ['Fútbol', 'Liga 1', 'Selección peruana'] },
  TECNOLOGIA: { category: 'ECONOMIA', tags: ['Tecnología', 'Inteligencia artificial'] },
  CIENCIA_SALUD: { category: 'CULTURA', tags: ['Salud', 'Ciencia'] },
  LIMA_REGIONES: { category: 'POLITICA', tags: ['Lima', 'Regiones', 'Seguridad ciudadana', 'Transporte'] },
  ENTRETENIMIENTO: { category: 'CULTURA', tags: ['Cine', 'Música', 'Series', 'Espectáculos'] },
  CLIMA_DESASTRES: { category: 'POLITICA', tags: ['Sismo', 'Clima', 'Fenómeno El Niño', 'Emergencia'] },
  EDUCACION_TRABAJO: { category: 'POLITICA', tags: ['Educación', 'Universidades', 'Becas', 'Empleo'] },
  MUNDO: { category: 'POLITICA', tags: ['Geopolítica', 'Estados Unidos', 'China', 'Latinoamérica'] },
};

/**
 * Elección de temas al crear la cuenta (v1.5; reemplaza la Calibración del Día 1 de MD #4 §5).
 * Guarda temas, equipo y mercados en `reader_users.prefs`, siembra un VOTE (+1) por tema y marca la
 * cuenta como calibrada. También sirve para cambiar las preferencias más tarde.
 */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: 'Entra con tu usuario para guardar tus temas.' }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: 'No disponible: falta SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { topics?: unknown; team?: unknown; showMarkets?: unknown; preferredFormat?: unknown; reseed?: unknown };
  const prefs = normalizePrefs({ topics: body.topics, team: body.team, showMarkets: body.showMarkets });
  const format = FORMATS.includes(body.preferredFormat as HeadlineCognitiveFormat) ? (body.preferredFormat as HeadlineCognitiveFormat) : null;
  const supabase = createSupabaseServiceClient();

  const { error: prefsError } = await supabase.from('reader_users').update({ prefs }).eq('username', session.username);
  if (prefsError) return NextResponse.json({ error: 'No se pudieron guardar tus temas.' }, { status: 500 });

  const seeds = [...prefs.topics.map((t) => TOPIC_SEED[t]), ...(prefs.team ? [{ category: 'DEPORTES' as const, tags: [prefs.team, 'Liga 1'] }] : [])];
  if (seeds.length && body.reseed !== false) {
    const { error } = await supabase.from('user_telemetry').insert(
      seeds.map((s) => ({
        user_pin_hash: session.identity,
        dossier_id: null,
        event_type: 'VOTE',
        category: s.category,
        geography: 'AMBOS',
        tags: s.tags,
        headline_format: format ?? 'DATA_DRIVEN',
        time_to_click_ms: null,
        explicit_vote: 1,
        device_type: 'mobile',
      })),
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await saveCognitiveState(supabase, session.identity, {
    is_day_one_calibrated: true,
    topic_weights: Object.fromEntries(prefs.topics.map((t) => [t, 'ALTA'])),
    format_weights: Object.fromEntries(FORMATS.map((f) => [f, format ? (f === format ? 0.5 : 0.25) : 1 / 3])),
  });
  return NextResponse.json({ calibrated: true, prefs });
}
