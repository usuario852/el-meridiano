import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { collectPress, validateRealPressPhoto } from '@/lib/collectors/press';
import { collectLimaWeather } from '@/lib/collectors/weather';
import { clusterRawArticles, distinctMediaGroups, distinctOutlets } from '@/lib/news-clusterer';
import { findDuplicateDossier, matchClustersAgainstPublished, mergeClustersSemantically } from '@/lib/semantic-merge';
import { authorityScore } from '@/lib/importance';
import { getLlmUsageStats, setPaidCallBudget } from '@/lib/llm-router';
import {
  isLlmConfigured,
  passesQualityGate,
  synthesizeDeltaUpdate,
  synthesizeFastCablesBatch,
  type SynthesisCluster,
} from '@/lib/llm-synthesizer';
import {
  insertDossier,
  loadEditionDossiers,
  loadLatestEdition,
  loadRecentDossierStubs,
  openEditionStore,
  updateDossier,
  updateEditionFields,
} from '@/lib/edition-store';
import { isPushConfigured, sendPush } from '@/lib/push-sender';
import { daysAgoIsoLima, hourMinuteLima, todayIsoLima } from '@/lib/lima-time';
import { RunLog, errorMessage, settleWithConcurrency } from '@/lib/net';
import type { DossierSemaform } from '@/types/meridiano';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function isAuthorized(req: Request, bodySecret?: unknown): boolean {
  const expected = process.env.REVALIDATION_SECRET || process.env.CRON_SECRET;
  if (!expected) return false;
  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const candidate = bearer || (typeof bodySecret === 'string' ? bodySecret.trim() : '');
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * v3.0 · Pulso rápido de 25–30 min en Vercel (0 min de GitHub Actions, $0 de infraestructura).
 * Recolecta cables nuevos de las últimas 2 h, deduplica en 4 capas contra hoy y ayer,
 * sintetiza hasta 12 cables rápidos en 1–2 mega-lotes (Gemini/Groq gratis primero; tope 2 pagas)
 * y revalida la caché de Vercel en la misma invocación.
 */
async function runFastPulse(req: Request) {
  const started = Date.now();
  const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as { secret?: unknown; sinceMinutes?: unknown }) : {};
  if (!isAuthorized(req, body.secret)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  const store = openEditionStore();
  if (!store.canWrite || !isLlmConfigured()) {
    return NextResponse.json({ error: 'Supabase o IA no configurados en Vercel' }, { status: 503 });
  }

  // Cortocircuito estricto (< $5/mes): máximo 2 llamadas pagas por pulso rápido.
  setPaidCallBudget(Number(process.env.MAX_PAID_LLM_CALLS_PULSE || 2));

  const log = new RunLog();
  const editionDate = todayIsoLima();
  const pulseHour = hourMinuteLima();
  const sinceMinutes = typeof body.sinceMinutes === 'number' && body.sinceMinutes >= 30 && body.sinceMinutes <= 360 ? body.sinceMinutes : 120;

  const [latestEdition, todays, recentStubs, pressR, weatherR] = await Promise.all([
    loadLatestEdition(store, editionDate).catch((e) => (log.warn('Edición previa', e), null)),
    loadEditionDossiers(store, editionDate).catch((e) => (log.warn('Dossiers hoy', e), [])),
    loadRecentDossierStubs(store, daysAgoIsoLima(2), editionDate).catch((e) => (log.warn('Dossiers ayer', e), [])),
    collectPress({ sinceMinutes, log }).catch((e) => (log.warn('Prensa', e), { articles: [], feedStats: [] })),
    collectLimaWeather().catch((e) => (log.warn('Clima', e), null)),
  ]);

  if (!latestEdition || latestEdition.edition_date !== editionDate) {
    return NextResponse.json({
      ok: true,
      skipped: 'sin_edicion_maestra_hoy',
      editionDate,
      pulseHour,
      ms: Date.now() - started,
    });
  }

  const lexical = clusterRawArticles(pressR.articles);
  const semantic = await mergeClustersSemantically(lexical).catch(() => ({ clusters: lexical, merges: 0 }));

  const todayStubs = todays.map((d) => ({ id: d.id, headlineEs: d.headlineEs, deckSummaryEs: d.deckSummaryEs, editionDate: d.editionDate }));
  const [todayMatches, yesterdayMatches] = await Promise.all([
    matchClustersAgainstPublished(semantic.clusters, todayStubs).catch(() => new Map<number, { dossierIndex: number; score: number }>()),
    matchClustersAgainstPublished(semantic.clusters, recentStubs).catch(() => new Map<number, { dossierIndex: number; score: number }>()),
  ]);

  const toUpdate: Array<{ cluster: (typeof semantic.clusters)[number]; dossier: DossierSemaform }> = [];
  const toCreateRaw: Array<(typeof semantic.clusters)[number]> = [];

  semantic.clusters.forEach((cluster, idx) => {
    const m = todayMatches.get(idx);
    if (m && todays[m.dossierIndex]) {
      const host = todays[m.dossierIndex]!;
      const known = new Set(host.sourceMatrix.map((s) => s.url));
      const hasNew = cluster.articles.some((a) => !known.has(a.url));
      if (hasNew && distinctOutlets(cluster) >= 2 && toUpdate.length < 2) {
        toUpdate.push({ cluster, dossier: host });
      }
      return;
    }
    if (yesterdayMatches.has(idx) && distinctMediaGroups(cluster) < 2) return;
    if (distinctOutlets(cluster) >= 2 || authorityScore(cluster) >= 88) {
      toCreateRaw.push(cluster);
    }
  });

  // Prioriza por corroboración + autoridad; máximo 12 cables nuevos por pulso de 30 min (1–2 mega-lotes).
  const candidateNew = toCreateRaw
    .sort((a, b) => distinctMediaGroups(b) - distinctMediaGroups(a) || authorityScore(b) - authorityScore(a))
    .slice(0, 12);

  // Valida foto real en paralelo para los candidatos seleccionados.
  const preparedNew: SynthesisCluster[] = await settleWithConcurrency(candidateNew, 8, async (cluster): Promise<SynthesisCluster> => {
    for (const a of [...cluster.articles].sort((x, y) => (y.authority ?? 70) - (x.authority ?? 70))) {
      if (await validateRealPressPhoto(a.imageUrl)) {
        return { ...cluster, storyTier: 'C', photo: { url: a.imageUrl!, outletName: a.outletName } };
      }
    }
    return { ...cluster, storyTier: 'C' };
  }).then((res) => res.map((r, i) => (r.status === 'fulfilled' ? r.value : { ...candidateNew[i]!, storyTier: 'C' })));

  const created: DossierSemaform[] = [];
  const updated: DossierSemaform[] = [];

  // 1. Mega-lotes rápidos de cables nuevos (hasta 8 por llamada IA).
  for (let i = 0; i < preparedNew.length; i += 8) {
    const batch = preparedNew.slice(i, i + 8);
    if (!batch.length) continue;
    try {
      const cables = await synthesizeFastCablesBatch(batch, {
        editionDate,
        pulseHour,
        markets: latestEdition.markets_snapshot,
        marketContextSummary: '',
        hemerotecaSnippets: [],
        yesterdayHashes: [],
      });
      for (const cable of cables) {
        if (!passesQualityGate(cable)) continue;
        const dup = await findDuplicateDossier(cable, [...todays, ...created]).catch(() => -1);
        if (dup < 0) {
          created.push({ ...cable, isIntradayUpdate: true, whatChangedTodayBanner: `[ÚLTIMA HORA — ${pulseHour}]` });
        }
      }
    } catch (err) {
      log.warn('Pulso cables batch', err);
    }
  }

  // 2. Hasta 2 actualizaciones incrementales de notas de hoy.
  for (const item of toUpdate) {
    try {
      const delta = await synthesizeDeltaUpdate(item.dossier, item.cluster, pulseHour);
      if (!delta.hasRealChange) continue;
      const known = new Set(item.dossier.sourceMatrix.map((s) => s.url));
      const extra = item.cluster.articles
        .filter((a) => !known.has(a.url))
        .slice(0, 2)
        .map((a) => ({
          outletName: a.outletName,
          logoSlug: a.logoSlug,
          originalHeadline: a.title,
          originalLeadParagraph: a.leadParagraphs.slice(0, 280),
          url: a.url,
          publishedAtLima: pulseHour,
          angleSummaryEs: `Actualización de ${a.outletName} a las ${pulseHour}.`,
          emotionalLoadScore: 'CLÍNICO_TÉCNICO' as const,
          detectedLoadedWords: [],
          isPaywall: a.isPaywall,
          originalLanguage: a.lang,
        }));
      updated.push({
        ...item.dossier,
        headlineEs: delta.updatedHeadlineEs ?? item.dossier.headlineEs,
        whatChangedTodayBanner: delta.whatChangedTodayBanner ?? undefined,
        verifiedFactsParagraphsEs: delta.appendedVerifiedParagraphEs
          ? [...item.dossier.verifiedFactsParagraphsEs, delta.appendedVerifiedParagraphEs]
          : item.dossier.verifiedFactsParagraphsEs,
        sourceMatrix: [...item.dossier.sourceMatrix, ...extra],
        lastSourceAt: new Date().toISOString(),
        isIntradayUpdate: true,
        pulseHour,
      });
    } catch (err) {
      log.warn('Pulso delta update', err);
    }
  }

  // Persistencia en Supabase
  await updateEditionFields(store, editionDate, {
    ...(weatherR ? { lima_weather: weatherR } : {}),
    last_pulse_hour_lima: pulseHour,
    updated_at: new Date().toISOString(),
  });
  for (const d of updated) await updateDossier(store, d, latestEdition.id);
  for (const d of created) await insertDossier(store, latestEdition.id, d);

  // Push de última hora si surge un hecho muy grande confirmado por 2+ medios.
  const breaking = created
    .filter((d) => d.objectiveMagnitudeScore >= 86 && new Set(d.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size >= 2)
    .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)[0];
  let pushSent = 0;
  if (breaking && store.client && isPushConfigured()) {
    const r = await sendPush(store.client, 'ultima_hora', {
      title: `Última hora · ${pulseHour}`,
      body: breaking.headlineEs,
      url: breaking.slug ? `/noticia/${breaking.slug}` : '/en-vivo',
      tag: `ultima-${breaking.semanticHash}`,
    }).catch(() => ({ sent: 0 }));
    pushSent = r.sent;
  }

  if (created.length || updated.length) {
    revalidatePath('/', 'layout');
    revalidatePath('/en-vivo');
    revalidatePath('/normas');
    revalidatePath('/hemeroteca');
  }

  const usage = getLlmUsageStats();
  return NextResponse.json({
    ok: true,
    editionDate,
    pulseHour,
    rawArticles: pressR.articles.length,
    created: created.length,
    updated: updated.length,
    pushSent,
    llm: usage,
    warnings: log.warnings.length,
    ms: Date.now() - started,
  });
}

export async function POST(req: Request) {
  try {
    return await runFastPulse(req);
  } catch (err) {
    return NextResponse.json({ ok: false, error: errorMessage(err) }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    return await runFastPulse(req);
  } catch (err) {
    return NextResponse.json({ ok: false, error: errorMessage(err) }, { status: 500 });
  }
}
