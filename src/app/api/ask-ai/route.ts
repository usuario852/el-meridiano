// src/app/api/ask-ai/route.ts — Analista IA en Vivo (MD #6 §5), con la seguridad de PIN de MD #1 v1.1.
import { NextResponse } from 'next/server';
import { samplingFor } from '@/lib/llm-synthesizer';
import OpenAI from 'openai';
import { createSupabaseReadClient, createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentUserPinHash, isAdminHash } from '@/lib/session';
import { buildCognitiveProfile } from '@/lib/algorithm-engine';
import { loadCognitiveState, loadTelemetryEvents } from '@/lib/telemetry-store';
import { LIMA_TIME_ZONE } from '@/lib/lima-time';

type Mode = 'DOSSIER_CONTEXT' | 'GLOBAL_HEMEROTECA' | 'MY_COGNITIVE_MEMORY';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tope de gasto por proceso: protege el presupuesto de < $3.00/mes aunque se filtre la cookie.
const DAILY_LIMIT = 80;
const usage = { day: '', count: 0 };

const SYSTEM_PROMPT = `Eres el Analista Jefe en Vivo de "El Meridiano".
          REGLAS DE RESPUESTA:
          1. Responde con precisión quirúrgica, datos numéricos exactos, fechas y fuentes verificadas.
          2. Cero introducciones de relleno ("¡Claro! Con gusto te ayudo"). Entra directo al análisis en el primer renglón.
          3. Si la pregunta toca un tema con debate político o económico, presenta ambas posturas técnicas con igual rigor (Protocolo Steelman) sin tomar partido ni complacer el sesgo del usuario.
          4. Usa formato Markdown limpio con viñetas densas y cifras en negrita.`;

async function liveSearch(question: string): Promise<string> {
  const [tavily, gnews] = await Promise.all([
    process.env.TAVILY_API_KEY
      ? fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: `${question} Perú mundo noticias`, search_depth: 'basic', max_results: 5 }),
          signal: AbortSignal.timeout(8000),
        })
          .then((r) => r.json() as Promise<{ results?: unknown[] }>)
          .catch(() => null)
      : Promise.resolve(null),
    // Respaldo gratuito: Google News RSS en español (Perú).
    fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(question)}&hl=es-419&gl=PE&ceid=PE:es-419`, { signal: AbortSignal.timeout(8000) })
      .then((r) => r.text())
      .then((xml) => xml.slice(0, 3500))
      .catch(() => ''),
  ]);
  return JSON.stringify({ tavily: tavily?.results ?? [], googleNewsRssSnippet: gnews ? gnews.slice(0, 1800) : '' });
}

export async function POST(req: Request) {
  const userPinHash = await currentUserPinHash();
  if (!userPinHash) {
    return NextResponse.json({ error: 'Entra con tu PIN para consultar al analista.' }, { status: 401 });
  }
  // v1.3.1: las preguntas directas al analista son solo del editor (cuestan y son su herramienta).
  if (!isAdminHash(userPinHash)) {
    return NextResponse.json({ error: 'El analista está disponible solo para el editor.' }, { status: 403 });
  }
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: 'El Analista IA no está configurado: falta OPENAI_API_KEY.' }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as { question?: unknown; mode?: unknown; dossierId?: unknown; forceLiveWebSearch?: unknown };
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 800) : '';
  const mode: Mode = body.mode === 'GLOBAL_HEMEROTECA' || body.mode === 'MY_COGNITIVE_MEMORY' ? body.mode : 'DOSSIER_CONTEXT';
  if (!question) return NextResponse.json({ error: 'Escribe una pregunta.' }, { status: 400 });

  const today = new Date().toISOString().slice(0, 10);
  if (usage.day !== today) Object.assign(usage, { day: today, count: 0 });
  if (usage.count >= DAILY_LIMIT) return NextResponse.json({ error: 'Se alcanzó el tope diario de consultas al Analista.' }, { status: 429 });
  usage.count += 1;

  try {
    const read = createSupabaseReadClient();
    const lower = question.toLowerCase();
    const wantsLive = body.forceLiveWebSearch === true || lower.includes('última hora') || lower.includes('hoy');

    const [dossierR, editionR, relatedR, liveR] = await Promise.all([
      typeof body.dossierId === 'string' && UUID.test(body.dossierId)
        ? read
            .from('dossiers')
            .select('headline_es, deck_summary_es, verified_facts_paragraphs_es, key_figures_grid, quotes, steelman_debate, source_matrix, tags, edition_date')
            .eq('id', body.dossierId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      read.from('editions').select('edition_date, markets_snapshot').order('edition_date', { ascending: false }).limit(1).maybeSingle(),
      read.from('dossiers').select('edition_date, headline_es, deck_summary_es, key_figures_grid, tags').order('edition_date', { ascending: false }).limit(12),
      wantsLive ? liveSearch(question) : Promise.resolve(''),
    ]);

    // Modo "Mi memoria": resumen del perfil de lectura (requiere service role para leer la telemetría).
    let memory = '';
    if (mode === 'MY_COGNITIVE_MEMORY' && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const service = createSupabaseServiceClient();
      const now = Date.now();
      const [events, state] = await Promise.all([
        loadTelemetryEvents(service, userPinHash, new Date(now - 30 * 86_400_000).toISOString()),
        loadCognitiveState(service, userPinHash),
      ]);
      const profile = buildCognitiveProfile({ events, formatWeights: state.formatWeights, todayDossiers: [], weekDossiers: [], now, isSunday: false });
      memory = JSON.stringify({ ...profile, nota: 'Coordenadas = dónde pone su atención el lector, no lo que cree.' });
    }

    const markets = (editionR.data as { markets_snapshot?: { bcrpOfficialFx?: unknown; peruvianBigFourBanks?: Array<Record<string, unknown>> } } | null)
      ?.markets_snapshot;
    const banks = (markets?.peruvianBigFourBanks ?? []).map((b) => ({
      banco: b.displayName,
      bvl: b.bvlPricePen,
      varBvl: b.bvlChangePercent,
      nyse: b.nysePriceUsd,
      sbs: b.sbsRates,
    }));

    const completion = await new OpenAI({ apiKey: process.env.OPENAI_API_KEY }).chat.completions.create({
      model: process.env.OPENAI_CHEAP_MODEL || 'gpt-6-luna',
      ...samplingFor(process.env.OPENAI_CHEAP_MODEL || 'gpt-6-luna', 0.15),
      max_completion_tokens: 2000,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `
          [MODO]: ${mode}
          [DOSSIER ABIERTO ACTUALMENTE]: ${JSON.stringify(dossierR.data ?? 'Consulta Global')}
          [SNAPSHOT FINANCIERO Y 4 BANCOS HOY]: ${JSON.stringify({ fx: markets?.bcrpOfficialFx ?? {}, banks })}
          [HEMEROTECA RECIENTE EN SUPABASE]: ${JSON.stringify(relatedR.data ?? [])}
          ${memory ? `[MI MEMORIA DE LECTURA (30 DÍAS)]: ${memory}` : ''}
          [RESULTADOS DE INTERNET EN TIEMPO REAL]: ${liveR}

          PREGUNTA DEL LECTOR: ${question}`,
        },
      ],
    });

    return NextResponse.json({
      answerMarkdown: completion.choices[0]?.message.content ?? '',
      timestampLima: new Date().toLocaleTimeString('es-PE', { timeZone: LIMA_TIME_ZONE, hour: '2-digit', minute: '2-digit' }),
      usedLiveSearch: wantsLive,
    });
  } catch (err) {
    return NextResponse.json({ error: `Error al procesar consulta: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }
}
