/**
 * scripts/ingest-master.ts — Gran Edición Maestra 06:15 → 06:45 AM Lima (MD #5, MD #6, MD #7 §2.1).
 *
 * Uso:
 *   npx tsx scripts/ingest-master.ts            → publica en Supabase (requiere SUPABASE_SERVICE_ROLE_KEY)
 *   npx tsx scripts/ingest-master.ts --dry-run  → recolecta datos reales y escribe .cache/edition-<fecha>.json
 *
 * Sin SUPABASE_SERVICE_ROLE_KEY el script entra solo en modo --dry-run. Sin OPENAI_API_KEY recolecta
 * y agrupa todo, pero no sintetiza dossiers (no se inventa contenido).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { EditionMasterPayload, MarketsSnapshot } from '@/types/meridiano';
import { collectMarkets } from '@/lib/collectors/markets';
import { collectPress, extractVerifiedArticleData, validateRealPressPhoto } from '@/lib/collectors/press';
import { collectKioskCovers } from '@/lib/collectors/kiosk';
import { collectSports } from '@/lib/collectors/sports';
import { collectCulture } from '@/lib/collectors/culture';
import { collectLimaWeather } from '@/lib/collectors/weather';
import { clusterRawArticles, distinctOutlets } from '@/lib/news-clusterer';
import { dedupeDossiers, mergeClustersSemantically } from '@/lib/semantic-merge';
import { isPushConfigured, sendPush } from '@/lib/push-sender';
import { rankByImportance, readFrontPages } from '@/lib/importance';
import { assignLeadStory, buildPriceEventDrafts, computeElasticityMode, markMegaDossiers, rankClustersForSynthesis } from '@/lib/edition-rules';
import { isLlmConfigured, synthesizeAllClustersInBatches, synthesizeOneMinuteBrief, type OneMinuteItem, type SynthesisCluster } from '@/lib/llm-synthesizer';
import {
  loadEventMarkers,
  loadHemeroteca,
  loadLatestEdition,
  loadRecentHashes,
  openEditionStore,
  replaceEditionDossiers,
  replaceHemerotecaQuotes,
  replacePriceEvents,
  upsertEdition,
} from '@/lib/edition-store';
import { daysAgoIsoLima, isWeekendLima, todayIsoLima } from '@/lib/lima-time';
import { RunLog, errorMessage, settleWithConcurrency } from '@/lib/net';

loadEnvConfig(process.cwd());

const PULSE_HOUR = '06:45';

function summarizeMarkets(m: MarketsSnapshot): string {
  const fx = m.bcrpOfficialFx;
  const asset = (s: string) => m.assets.find((a) => a.symbol === s);
  const parts = [
    `USD/PEN BCRP compra ${fx.buyPen} / venta ${fx.sellPen}`,
    `EUR/PEN ${fx.euroPen}`,
    `Tasa BCRP ${fx.bcrpReferenceRatePercent}%`,
    `Fed Funds ${fx.fedFundsRatePercent}%`,
    `EMBIG Perú ${fx.peruEmbiSpreadBps} pbs`,
    `UST 10A ${fx.us10YBondYieldPercent}%`,
    ...m.peruvianBigFourBanks.map((b) => `${b.displayName}: BVL ${b.bvlTicker.replace('.LM', '')} S/ ${b.bvlPricePen} (${b.bvlChangePercent}%)`),
    ...['HG=F', 'GC=F', 'CL=F', '^GSPC', 'BTC-USD'].flatMap((s) => {
      const a = asset(s);
      return a ? [`${a.name} ${a.price} ${a.unit} (${a.changePercent}%)`] : [];
    }),
  ];
  return parts.join(' · ');
}

/** Agenda del día en Lima a partir de datos reales: partidos programados y carreras de hoy. */
function buildDailyAgenda(sports: EditionMasterPayload['sportsHub']): EditionMasterPayload['dailyAgendaLima'] {
  const today = sports.matches
    .filter((m) => m.status === 'PROGRAMADO_HOY' && /^\d{2}:\d{2}$/.test(m.kickoffTimeLima))
    .map((m) => ({
      timeLima: m.kickoffTimeLima,
      category: 'DEPORTES' as const,
      eventTitle: `${m.homeTeam} vs. ${m.awayTeam}`,
      expectedImpactNote: m.isAlianzaLimaHighlight ? 'Partido de Alianza Lima' : m.competition.replace('_', ' '),
    }));
  return today.sort((a, b) => a.timeLima.localeCompare(b.timeLima)).slice(0, 8);
}

/** v1.4: cuánto texto íntegro de cada artículo llega al redactor y cuántos hechos se sintetizan. */
const FULL_TEXT_CHARS = 6000;
// v1.5: hasta 100 hechos (15 principales, 40 medios y el resto breves).
const MAX_CLUSTERS_TO_SYNTHESIS = 100;

async function prepareClusters(clusters: ReturnType<typeof rankClustersForSynthesis>, log: RunLog): Promise<SynthesisCluster[]> {
  // v1.4 (doc 08 §3): texto COMPLETO de los 3 mejores artículos de cada clúster, no solo el resumen del RSS.
  // Antes solo se extraía si el RSS traía < 250 caracteres y se cortaba en 1,600: por eso las notas salían cortas.
  const targets = clusters.flatMap((c) => [...c.articles].sort((a, b) => b.priorityWeight - a.priorityWeight).slice(0, 3));
  const enriched = await settleWithConcurrency(targets, 6, (a) => extractVerifiedArticleData(a.url));
  enriched.forEach((r, i) => {
    const article = targets[i]!;
    if (r.status === 'rejected') return log.warn(`Extractor ${article.outletName}`, r.reason);
    if (r.value.bodyText.length > article.leadParagraphs.length) article.leadParagraphs = r.value.bodyText.slice(0, FULL_TEXT_CHARS);
    article.imageUrl ??= r.value.imageUrl;
  });

  return settleWithConcurrency(clusters, 6, async (cluster): Promise<SynthesisCluster> => {
    for (const article of [...cluster.articles].sort((a, b) => b.priorityWeight - a.priorityWeight)) {
      if (await validateRealPressPhoto(article.imageUrl)) {
        return { ...cluster, photo: { url: article.imageUrl!, outletName: article.outletName } };
      }
    }
    return cluster;
  }).then((results) => results.map((r, i) => (r.status === 'fulfilled' ? r.value : clusters[i]!)));
}

async function main() {
  const started = Date.now();
  const log = new RunLog();
  const store = openEditionStore();
  if (process.env.GITHUB_ACTIONS && !store.canWrite) {
    // En CI un dry-run silencioso dejaría el workflow en verde sin publicar nada.
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en los secrets de GitHub');
  }
  const dryRun = process.argv.includes('--dry-run') || !store.canWrite;
  const editionDate = todayIsoLima();

  console.log(`El Meridiano · Edición Maestra ${editionDate} ${PULSE_HOUR}${dryRun ? ' · DRY-RUN (sin escribir en Supabase)' : ''}`);

  // v1.4 (doc 08 §6.2): el workflow tiene 3 disparos programados; si un disparo anterior ya publicó
  // la edición de hoy con contenido, los siguientes salen sin hacer nada (idempotencia).
  if (process.env.SKIP_IF_TODAY_EXISTS === '1' && store.canWrite) {
    const { count } = await store.client!.from('dossiers').select('id', { count: 'exact', head: true }).eq('edition_date', editionDate);
    if ((count ?? 0) >= 15) {
      console.log(`La edición ${editionDate} ya está publicada (${count} notas): nada que hacer.`);
      return;
    }
  }
  if (!store.canWrite) log.info('Sin SUPABASE_SERVICE_ROLE_KEY: modo dry-run');
  if (!isLlmConfigured()) log.info('Sin OPENAI_API_KEY: se recolecta y agrupa, pero no se sintetizan dossiers');

  const [previous, markers, yesterdayHashes, hemeroteca] = await Promise.all([
    loadLatestEdition(store, editionDate).catch((e) => (log.warn('Edición previa', e), null)),
    loadEventMarkers(store, daysAgoIsoLima(370)).catch((e) => (log.warn('Marcadores causa-efecto', e), [])),
    loadRecentHashes(store, daysAgoIsoLima(3), editionDate).catch((e) => (log.warn('Hashes recientes', e), [])),
    loadHemeroteca(store).catch((e) => (log.warn('Hemeroteca', e), [])),
  ]);

  console.log('1/5 Recolectando mercados, prensa, quiosco, deportes, cultura y clima…');
  const [marketsR, pressR, kioskR, sportsR, cultureR, weatherR] = await Promise.allSettled([
    collectMarkets({ previous: previous?.markets_snapshot, eventMarkers: markers, log }),
    collectPress({ sinceMinutes: 24 * 60 + 30, log }),
    collectKioskCovers(log),
    collectSports(log, previous?.sports_hub),
    collectCulture(log),
    collectLimaWeather(),
  ]);

  // Mercados es el único bloque sin el cual no se publica (la tabla de 4 bancos es obligatoria).
  if (marketsR.status === 'rejected') throw new Error(`Mercados: ${errorMessage(marketsR.reason)}`);
  const markets = marketsR.value.snapshot;
  const press = pressR.status === 'fulfilled' ? pressR.value : (log.warn('Prensa', pressR.reason), { articles: [], feedStats: [] });
  let kioskCovers = kioskR.status === 'fulfilled' ? kioskR.value : (log.warn('Quiosco', kioskR.reason), previous?.kiosk_covers ?? []);
  const sportsHub = sportsR.status === 'fulfilled' ? sportsR.value : (log.warn('Deportes', sportsR.reason), previous?.sports_hub ?? null);
  const cultureLima = cultureR.status === 'fulfilled' ? cultureR.value : (log.warn('Cultura', cultureR.reason), previous?.culture_lima ?? []);
  const limaWeather = weatherR.status === 'fulfilled' ? weatherR.value : (log.warn('Clima', weatherR.reason), previous?.lima_weather ?? null);
  if (!sportsHub) throw new Error('Deportes: sin datos ni edición previa');
  if (!limaWeather) throw new Error('Clima: sin datos ni edición previa');

  console.log(`2/5 Agrupando ${press.articles.length} artículos…`);
  const lexical = clusterRawArticles(press.articles);
  // v1.3: segunda pasada por significado (embeddings) para cruzar más medios por hecho.
  const semantic = await mergeClustersSemantically(lexical).catch((err: unknown) => {
    log.warn('Agrupación semántica', err);
    return { clusters: lexical, merges: 0 };
  });
  const allClusters = semantic.clusters;
  if (semantic.merges) console.log(`    agrupación semántica: ${semantic.merges} fusiones`);
  // v1.5: importancia = portadas impresas (Gemini lee las tapas) + impacto en el Perú (Groq) + medios.
  const front = await readFrontPages(kioskCovers, log);
  kioskCovers = front.covers;
  const ranked = await rankByImportance(allClusters, front.headlines, log);
  const selected = ranked.slice(0, MAX_CLUSTERS_TO_SYNTHESIS);
  console.log(`    ${allClusters.length} clústeres · ${allClusters.filter((c) => distinctOutlets(c) >= 2).length} con 2+ medios · ${front.headlines.length} titulares de portada leídos · ${selected.length} a síntesis`);

  console.log('3/5 Extracción profunda y validación de fotografías…');
  const prepared = await prepareClusters(selected, log);

  let dossiers: EditionMasterPayload['dossiers'] = [];
  if (isLlmConfigured()) {
    console.log(`4/5 Síntesis: ${Math.min(prepared.length, 15)} notas principales (Luna) y ${Math.max(0, prepared.length - 15)} medias y breves (Gemini/Groq)…`);
    dossiers = await synthesizeAllClustersInBatches(
      prepared,
      { editionDate, pulseHour: PULSE_HOUR, markets, marketContextSummary: summarizeMarkets(markets), hemerotecaSnippets: hemeroteca, yesterdayHashes },
      (i, err) => log.warn(`Síntesis lote ${i + 1}`, err),
      (msg) => console.log(`    · ${msg}`),
    );
    // Filtro de densidad (MD #1): se descarta humo/clickbait < 6.
    // v1.5: las breves (C) pasan con densidad ≥ 4; las notas A y B siguen exigiendo ≥ 6.
    const dense = dossiers.filter((d) => d.informationDensityScore >= (d.storyTier === 'C' ? 4 : 6));
    // v1.5: dos clústeres del mismo hecho no pueden salir como dos notas.
    const deduped = await dedupeDossiers(dense).catch((err: unknown) => (log.warn('Deduplicación', err), { dossiers: dense, removed: 0 }));
    if (deduped.removed) console.log(`    ${deduped.removed} notas repetidas fusionadas`);
    dossiers = markMegaDossiers(assignLeadStory(deduped.dossiers));
    const byModel = dossiers.reduce<Record<string, number>>((acc, d) => ((acc[d.writtenByModel ?? '?'] = (acc[d.writtenByModel ?? '?'] ?? 0) + 1), acc), {});
    console.log(`    redactadas por: ${Object.entries(byModel).map(([m, n]) => `${m} ${n}`).join(' · ')}`);
  } else {
    console.log('4/5 Síntesis omitida (no hay ningún proveedor de IA configurado)');
  }

  let oneMinuteBrief: OneMinuteItem[] = [];
  if (dossiers.length) {
    oneMinuteBrief = await synthesizeOneMinuteBrief(dossiers).catch((err: unknown) => {
      log.warn('En 1 minuto', err);
      return [];
    });
  }

  const elasticityMode = computeElasticityMode(dossiers);
  const priceEvents = buildPriceEventDrafts(markets, dossiers);
  const editionRow = {
    edition_date: editionDate,
    last_pulse_hour_lima: PULSE_HOUR,
    lima_weather: limaWeather,
    is_weekend: isWeekendLima(),
    elasticity_mode: elasticityMode,
    markets_snapshot: markets,
    kiosk_covers: kioskCovers,
    daily_agenda: buildDailyAgenda(sportsHub),
    sports_hub: sportsHub,
    culture_lima: cultureLima,
    one_minute_brief: oneMinuteBrief,
    updated_at: new Date().toISOString(),
  };

  const report = {
    editionDate,
    elapsedSeconds: Math.round((Date.now() - started) / 1000),
    elasticityMode,
    sbsAsOf: marketsR.value.sbsAsOf,
    counts: {
      articles: press.articles.length,
      clusters: allClusters.length,
      clustersToSynthesis: prepared.length,
      clustersWithPhoto: prepared.filter((c) => c.photo).length,
      dossiers: dossiers.length,
      quotes: dossiers.reduce((s, d) => s + d.quotes.length, 0),
      priceEvents: priceEvents.length,
      kioskCovers: kioskCovers.length,
      matches: sportsHub.matches.length,
      cultureEvents: cultureLima.length,
      assets: markets.assets.length,
    },
    feedStats: press.feedStats,
    warnings: log.warnings,
  };

  if (dryRun) {
    console.log('5/5 Escribiendo vista previa local (dry-run)…');
    const dir = path.join(process.cwd(), '.cache');
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `edition-${editionDate}.json`);
    const clustersPreview = prepared.map((c) => ({
      clusterHash: c.clusterHash,
      outlets: distinctOutlets(c),
      category: c.primaryCategory,
      geography: c.primaryGeo,
      photo: c.photo ?? null,
      articles: c.articles.map((a) => ({ outletName: a.outletName, title: a.title, url: a.url, publishedAt: a.publishedAt, leadChars: a.leadParagraphs.length })),
    }));
    await writeFile(file, JSON.stringify({ report, edition: editionRow, dossiers, priceEvents, clustersPreview }, null, 2));
    console.log(`    → ${path.relative(process.cwd(), file)}`);
  } else {
    console.log('5/5 Publicando en Supabase…');
    const editionId = await upsertEdition(store, editionRow);
    if (dossiers.length) {
      await replaceEditionDossiers(store, editionId, editionDate, dossiers);
      // Hemeroteca y marcadores dependen de los dossiers ya insertados (FK caused_by_dossier_id).
      const [quotes, events] = await Promise.all([
        replaceHemerotecaQuotes(store, editionDate, dossiers).catch((e) => (log.warn('Hemeroteca de voceros', e), 0)),
        replacePriceEvents(store, priceEvents).catch((e) => (log.warn('Marcadores causa-efecto', e), 0)),
      ]);
      log.info(`${quotes} citas a la hemeroteca · ${events} marcadores causa-efecto`);
    } else {
      log.info('0 dossiers nuevos: se conservan los dossiers existentes de hoy');
    }
    console.log(`    edición ${editionId} · ${dossiers.length} dossiers`);

    // v1.5 · Aviso «Tu edición está lista»: solo en la mañana y con edición completa. La etiqueta por
    // fecha hace que el celular reemplace (no duplique) el aviso si la edición se vuelve a correr.
    const hourLima = Number(new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }).format(new Date()));
    const lead = dossiers.find((d) => d.isLeadStory);
    if (isPushConfigured() && store.client && lead && dossiers.length >= 15 && hourLima >= 5 && hourLima < 9) {
      const r = await sendPush(store.client, 'edicion', {
        title: 'Tu edición de El Meridiano está lista',
        body: `${lead.headlineEs} · y ${dossiers.length - 1} noticias más`,
        url: '/',
        tag: `edicion-${editionDate}`,
      }).catch((e) => (log.warn('Avisos', e), { sent: 0, removed: 0, failed: 0 }));
      console.log(`    avisos: ${r.sent} enviados · ${r.removed} bajas · ${r.failed} fallidos`);
    }
  }

  console.log(`\nListo en ${report.elapsedSeconds}s · ${report.counts.dossiers} dossiers · ${log.warnings.length} avisos · modo ${elasticityMode}`);
}

main().catch((err) => {
  console.error(`\n✗ Edición Maestra abortada: ${errorMessage(err)}`);
  process.exit(1);
});
