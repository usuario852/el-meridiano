/**
 * scripts/ingest-master.ts — Gran Edición Maestra 06:15 → 06:45 AM Lima (v2.0).
 *
 * Mejoras v2.0:
 * - 65+ fuentes (RSS directos + Google News Sitemaps + Guardian ampliado + decodificador Google News).
 * - Deduplicación en 4 capas (URL canónica + SimHash + centroides con guardrail de entidades + filtro vs. 48 h previas).
 * - Extracción local real con `@mozilla/readability` + `linkedom` ($0, sin 429 de Jina) y Gate de Material Real.
 * - Ranking global calibrado que preserva `editorialScore` (portadas impresas + impacto + corroboración + frescura)
 *   y cuotas balanceadas por sección y país (evita sequía en Deportes/Cultura y monopolio en LatAm).
 * - Síntesis en lotes compactos sin regurgitar `sourceMatrix` + Quality Gates estrictos.
 */
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { EditionMasterPayload, MarketsSnapshot } from '@/types/meridiano';
import { isBlacklistedUrl } from '@/config/news-sources';
import { collectMarkets } from '@/lib/collectors/markets';
import { collectPress, extractVerifiedArticleData, resetExtractorBudgets, validateRealPressPhoto } from '@/lib/collectors/press';
import { collectKioskCovers } from '@/lib/collectors/kiosk';
import { collectSports } from '@/lib/collectors/sports';
import { collectCulture } from '@/lib/collectors/culture';
import { collectLimaWeather } from '@/lib/collectors/weather';
import { clusterRawArticles, distinctMediaGroups, distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { dedupeDossiers, matchClustersAgainstPublished, mergeClustersSemantically } from '@/lib/semantic-merge';
import { isPushConfigured, sendPush } from '@/lib/push-sender';
import { rankByImportance, readFrontPages, selectBalancedClusters } from '@/lib/importance';
import { assignLeadStory, buildPriceEventDrafts, computeElasticityMode, markMegaDossiers } from '@/lib/edition-rules';
import { getLlmUsageStats, setPaidCallBudget } from '@/lib/llm-router';
import {
  isLlmConfigured,
  passesQualityGate,
  synthesizeAllClustersInBatches,
  synthesizeOneMinuteBrief,
  type OneMinuteItem,
  type SynthesisCluster,
} from '@/lib/llm-synthesizer';
import {
  countMasterDossiers,
  loadEventMarkers,
  loadHemeroteca,
  loadLatestEdition,
  loadRecentDossierStubs,
  loadRecentHashes,
  MASTER_MIN_DOSSIERS,
  MASTER_PULSE_HOUR,
  openEditionStore,
  replaceEditionDossiers,
  replaceHemerotecaQuotes,
  replacePriceEvents,
  upsertEdition,
} from '@/lib/edition-store';
import { daysAgoIsoLima, isWeekendLima, todayIsoLima } from '@/lib/lima-time';
import { RunLog, errorMessage, settleWithConcurrency } from '@/lib/net';

loadEnvConfig(process.cwd());

const PULSE_HOUR = MASTER_PULSE_HOUR;
const FULL_TEXT_CHARS = 6500;
const MAX_CLUSTERS_TO_SYNTHESIS = 250;
const DEEP_EXTRACT_LIMIT = 60;

function summarizeMarkets(m: MarketsSnapshot): string {
  const fx = m.bcrpOfficialFx;
  const asset = (s: string) => m.assets.find((a) => a.symbol === s);
  const parts = [
    `USD/PEN BCRP compra ${fx.buyPen} / venta ${fx.sellPen}`,
    `EUR/PEN ${fx.euroPen}`,
    `Tasa BCRP ${fx.bcrpReferenceRatePercent}%`,
    `Fed Funds ${fx.fedFundsRatePercent}%`,
    // La serie EMBIG del BCRP puede quedarse congelada: con más de 10 días no se cita como dato del día.
    ...(fx.peruEmbiAsOf && fx.peruEmbiAsOf >= daysAgoIsoLima(10) ? [`EMBIG Perú ${fx.peruEmbiSpreadBps} pbs`] : []),
    `UST 10A ${fx.us10YBondYieldPercent}%`,
    ...m.peruvianBigFourBanks.map((b) => `${b.displayName}: BVL ${b.bvlTicker.replace('.LM', '')} S/ ${b.bvlPricePen} (${b.bvlChangePercent}%)`),
    ...['HG=F', 'GC=F', 'CL=F', '^GSPC', 'BTC-USD'].flatMap((s) => {
      const a = asset(s);
      return a ? [`${a.name} ${a.price} ${a.unit} (${a.changePercent}%)`] : [];
    }),
  ];
  return parts.join(' · ');
}

/** Agenda real del día en Lima: partidos programados hoy + sesiones de mercados en días hábiles. */
export function buildDailyAgenda(
  sports: EditionMasterPayload['sportsHub'],
  weekend = isWeekendLima(),
): EditionMasterPayload['dailyAgendaLima'] {
  const items: EditionMasterPayload['dailyAgendaLima'] = [];
  if (!weekend) {
    items.push(
      { timeLima: '09:00', category: 'ECONOMIA', eventTitle: 'Apertura BVL y mercado cambiario Lima', expectedImpactNote: 'Referencia inicial USD/PEN y bancos locales' },
      { timeLima: '09:30', category: 'ECONOMIA', eventTitle: 'Apertura Wall Street (NYSE / Nasdaq)', expectedImpactNote: 'BAP, IFS, cobre y tecnológicos globales' },
      { timeLima: '13:30', category: 'ECONOMIA', eventTitle: 'Cierre tipo de cambio oficial BCRP', expectedImpactNote: 'Cotización oficial compra/venta del día' },
    );
  }
  const todayMatches = sports.matches
    .filter((m) => m.status === 'PROGRAMADO_HOY' && /^\d{2}:\d{2}$/.test(m.kickoffTimeLima))
    .map((m) => ({
      timeLima: m.kickoffTimeLima,
      category: 'DEPORTES' as const,
      eventTitle: `${m.homeTeam} vs. ${m.awayTeam}`,
      expectedImpactNote: m.competition.replace('_', ' '),
    }));
  items.push(...todayMatches);
  return items.sort((a, b) => a.timeLima.localeCompare(b.timeLima)).slice(0, 8);
}

async function prepareClusters(clusters: ArticleCluster[], log: RunLog): Promise<SynthesisCluster[]> {
  resetExtractorBudgets();
  // v3.0: Extracción profunda Readability en los 60 clústeres principales (40 dossiers profundos + 20 cables top);
  // los cables adicionales conservan su texto RSS/OG y solo decodifican URLs de Google News cuando haga falta.
  const targetMeta: Array<{ clusterIndex: number; article: ArticleCluster['articles'][number] }> = [];
  clusters.forEach((c, ci) => {
    if (ci >= DEEP_EXTRACT_LIMIT) return;
    const top = [...c.articles]
      .sort((a, b) => (b.authority ?? 70) - (a.authority ?? 70) || b.priorityWeight - a.priorityWeight)
      .slice(0, ci < 20 ? 3 : 2);
    for (const article of top) targetMeta.push({ clusterIndex: ci, article });
  });

  const enriched = await settleWithConcurrency(targetMeta, 10, ({ clusterIndex, article }) =>
    extractVerifiedArticleData(article.url, { isPaywall: article.isPaywall, allowJina: clusterIndex < 15 }),
  );

  enriched.forEach((r, i) => {
    const { article } = targetMeta[i]!;
    if (r.status === 'rejected') return log.warn(`Extractor ${article.outletName}`, r.reason);
    if (r.value.resolvedUrl && r.value.resolvedUrl !== article.url) article.url = r.value.resolvedUrl;
    if (r.value.isPaywallDetected) article.isPaywall = true;
    if (r.value.bodyText.length > article.leadParagraphs.length) article.leadParagraphs = r.value.bodyText.slice(0, FULL_TEXT_CHARS);
    if (!article.imageUrl && r.value.imageUrl) article.imageUrl = r.value.imageUrl;
  });

  // Limpia artículos cuya URL decodificada cayó en blacklist y aplica Gate de Material Real.
  const viable = clusters
    .map((c) => ({ ...c, articles: c.articles.filter((a) => !isBlacklistedUrl(a.url)) }))
    .filter((c, ci) => {
      if (!c.articles.length) return false;
      const totalChars = c.articles.reduce((s, a) => s + a.title.length + a.leadParagraphs.length, 0);
      return totalChars >= (ci < DEEP_EXTRACT_LIMIT ? 160 : 85);
    });

  // Valida fotografía periodística real (>15 KB, no genérica) en los primeros 140 clústeres para mantener velocidad.
  return settleWithConcurrency(viable, 12, async (cluster, idx): Promise<SynthesisCluster> => {
    if (idx >= 140) return cluster;
    for (const article of [...cluster.articles].sort((a, b) => (b.authority ?? 70) - (a.authority ?? 70) || b.priorityWeight - a.priorityWeight)) {
      if (await validateRealPressPhoto(article.imageUrl)) {
        return { ...cluster, photo: { url: article.imageUrl!, outletName: article.outletName } };
      }
    }
    return cluster;
  }).then((results) => results.map((r, i) => (r.status === 'fulfilled' ? r.value : viable[i]!)));
}

async function main() {
  const started = Date.now();
  const log = new RunLog();
  const store = openEditionStore();
  if (process.env.GITHUB_ACTIONS && !store.canWrite) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en los secrets de GitHub');
  }
  const dryRun = process.argv.includes('--dry-run') || !store.canWrite;
  const editionDate = todayIsoLima();

  console.log(`El Meridiano · Edición Maestra v3.0 · ${editionDate} ${PULSE_HOUR}${dryRun ? ' · DRY-RUN' : ''}`);
  setPaidCallBudget(Number(process.env.MAX_PAID_LLM_CALLS_MASTER || 35));

  if (process.env.SKIP_IF_TODAY_EXISTS === '1' && store.canWrite) {
    const published = await countMasterDossiers(store, editionDate);
    if (published >= MASTER_MIN_DOSSIERS) {
      console.log(`La Edición Maestra del ${editionDate} ya está publicada (${published} notas): nada que hacer.`);
      // El workflow lee `skipped` y se ahorra instalar Chromium, compilar y auditar.
      if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'skipped=1\n');
      return;
    }
  }
  if (!store.canWrite) log.info('Sin SUPABASE_SERVICE_ROLE_KEY: modo dry-run');
  if (!isLlmConfigured()) log.info('Sin proveedores de IA configurados: se recolecta y agrupa sin redactar');

  const [previous, markers, yesterdayHashes, recentStubs, hemeroteca] = await Promise.all([
    loadLatestEdition(store, editionDate).catch((e) => (log.warn('Edición previa', e), null)),
    loadEventMarkers(store, daysAgoIsoLima(370)).catch((e) => (log.warn('Marcadores causa-efecto', e), [])),
    loadRecentHashes(store, daysAgoIsoLima(3), editionDate).catch((e) => (log.warn('Hashes recientes', e), [])),
    loadRecentDossierStubs(store, daysAgoIsoLima(2), editionDate).catch((e) => (log.warn('Dossiers recientes', e), [])),
    loadHemeroteca(store).catch((e) => (log.warn('Hemeroteca', e), [])),
  ]);

  console.log('1/5 Recolectando mercados, prensa (RSS + News Sitemaps), quiosco, deportes, cultura y clima…');
  const [marketsR, pressR, kioskR, sportsR, cultureR, weatherR] = await Promise.allSettled([
    collectMarkets({ previous: previous?.markets_snapshot, eventMarkers: markers, log }),
    collectPress({ sinceMinutes: 30 * 60, log }),
    collectKioskCovers(log),
    collectSports(log, previous?.sports_hub),
    collectCulture(log),
    collectLimaWeather(),
  ]);

  if (marketsR.status === 'rejected') throw new Error(`Mercados: ${errorMessage(marketsR.reason)}`);
  const markets = marketsR.value.snapshot;
  const press = pressR.status === 'fulfilled' ? pressR.value : (log.warn('Prensa', pressR.reason), { articles: [], feedStats: [] });
  let kioskCovers = kioskR.status === 'fulfilled' ? kioskR.value : (log.warn('Quiosco', kioskR.reason), previous?.kiosk_covers ?? []);
  const sportsHub = sportsR.status === 'fulfilled' ? sportsR.value : (log.warn('Deportes', sportsR.reason), previous?.sports_hub ?? null);
  const cultureLima = cultureR.status === 'fulfilled' ? cultureR.value : (log.warn('Cultura', cultureR.reason), previous?.culture_lima ?? []);
  const limaWeather = weatherR.status === 'fulfilled' ? weatherR.value : (log.warn('Clima', weatherR.reason), previous?.lima_weather ?? null);
  if (!sportsHub) throw new Error('Deportes: sin datos ni edición previa');
  if (!limaWeather) throw new Error('Clima: sin datos ni edición previa');

  console.log(`2/5 Agrupación en 4 capas sobre ${press.articles.length} artículos frescos…`);
  const lexical = clusterRawArticles(press.articles);
  const semantic = await mergeClustersSemantically(lexical).catch((err: unknown) => {
    log.warn('Agrupación semántica', err);
    return { clusters: lexical, merges: 0 };
  });

  // Capa 4 previa: descarta clústeres repetidos de ayer que no tengan artículos nuevos de hoy (<12 h).
  const alreadyMap = await matchClustersAgainstPublished(semantic.clusters, recentStubs).catch((err: unknown) => {
    log.warn('Deduplicación 48 h', err);
    return new Map<number, { dossierIndex: number; score: number }>();
  });
  const nowMs = Date.now();
  let skippedYesterday = 0;
  const freshClusters = semantic.clusters.filter((c, i) => {
    if (!alreadyMap.has(i)) return true;
    // Solo se conserva si tiene artículos nuevos de las últimas 10 h (desarrollo real del tema).
    const newestMs = Math.max(...c.articles.map((a) => Date.parse(a.publishedAt) || 0));
    const keep = nowMs - newestMs <= 10 * 3_600_000 && distinctMediaGroups(c) >= 2;
    if (!keep) skippedYesterday++;
    return keep;
  });
  if (semantic.merges || skippedYesterday) {
    console.log(`    semántica: ${semantic.merges} fusiones · ${skippedYesterday} repetidos de ayer filtrados`);
  }

  // Portadas impresas en paralelo + Ranking global calibrado + Selección balanceada por sección/país.
  const front = await readFrontPages(kioskCovers, log);
  kioskCovers = front.covers;
  const ranked = await rankByImportance(freshClusters, front.headlines, log);
  const selected = selectBalancedClusters(ranked, MAX_CLUSTERS_TO_SYNTHESIS);
  console.log(
    `    ${freshClusters.length} clústeres únicos · ${freshClusters.filter((c) => distinctOutlets(c) >= 2).length} multi-medio · ${front.headlines.length} titulares de tapa · ${selected.length} balanceados a síntesis`,
  );

  console.log('3/5 Extracción profunda local (Readability) y validación de fotografías…');
  const prepared = await prepareClusters(selected, log);

  let dossiers: EditionMasterPayload['dossiers'] = [];
  if (isLlmConfigured()) {
    console.log(`4/5 Síntesis v3.0 (2 velocidades): ${Math.min(prepared.length, 40)} dossiers profundos y ${Math.max(0, prepared.length - 40)} cables rápidos…`);
    const rawDossiers = await synthesizeAllClustersInBatches(
      prepared,
      { editionDate, pulseHour: PULSE_HOUR, markets, marketContextSummary: summarizeMarkets(markets), hemerotecaSnippets: hemeroteca, yesterdayHashes },
      (i, err) => log.warn(`Síntesis lote ${i + 1}`, err),
      (msg) => console.log(`    · ${msg}`),
    );
    const qualified = rawDossiers.filter(passesQualityGate);
    const deduped = await dedupeDossiers(qualified).catch((err: unknown) => (log.warn('Deduplicación', err), { dossiers: qualified, removed: 0 }));
    if (deduped.removed) console.log(`    ${deduped.removed} duplicados post-síntesis fusionados`);
    dossiers = markMegaDossiers(assignLeadStory(deduped.dossiers));
    const byModel = dossiers.reduce<Record<string, number>>((acc, d) => ((acc[d.writtenByModel ?? '?'] = (acc[d.writtenByModel ?? '?'] ?? 0) + 1), acc), {});
    const usage = getLlmUsageStats();
    console.log(`    redactadas por: ${Object.entries(byModel).map(([m, n]) => `${m} ${n}`).join(' · ')} (gratis: ${usage.freeCalls} · pagas: ${usage.paidCalls}/${usage.paidBudget})`);
  } else {
    console.log('4/5 Síntesis omitida (sin proveedores de IA configurados)');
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
      clusters: freshClusters.length,
      skippedYesterday,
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
      editorialScore: c.editorialScore ?? 0,
      inPrintFrontPage: Boolean(c.inPrintFrontPage),
      groups: distinctMediaGroups(c),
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
      const [quotes, events] = await Promise.all([
        replaceHemerotecaQuotes(store, editionDate, dossiers).catch((e) => (log.warn('Hemeroteca de voceros', e), 0)),
        replacePriceEvents(store, priceEvents).catch((e) => (log.warn('Marcadores causa-efecto', e), 0)),
      ]);
      log.info(`${quotes} citas a la hemeroteca · ${events} marcadores causa-efecto`);
    } else {
      log.info('0 dossiers nuevos: se conservan los dossiers existentes de hoy');
    }
    console.log(`    edición ${editionId} · ${dossiers.length} dossiers`);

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
