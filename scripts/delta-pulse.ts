/**
 * scripts/delta-pulse.ts — Pulso Continuo v2.0 (cada hora / intradía 08:00–23:00 Lima).
 *
 * Resuelve los 6 fallos críticos de v1.6:
 * 1. Ventana deslizante de 240 min (con solapamiento: ningún retraso del cron pierde noticias).
 * 2. Ejecuta agrupación semántica (embeddings + entidades) también en el pulso, no solo Jaccard.
 * 3. Compara contra todos los dossiers de hoy + ayer con embeddings antes de gastar llamadas LLM.
 * 4. Extrae texto completo local (@mozilla/readability) y valida fotos reales también en notas intradía.
 * 5. Refresca clima de Lima, quiosco tardío (Gestión/FT), mercados, marcadores y «En 1 minuto».
 * 6. Permite hasta 10 novedades/actualizaciones por pulso y si falló la Maestra de las 06:45,
 *    inicializa igualmente la edición de hoy para nunca quedar congelado en ayer.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { DossierSemaform } from '@/types/meridiano';
import { isBlacklistedUrl } from '@/config/news-sources';
import { collectMarkets } from '@/lib/collectors/markets';
import { collectPress, extractVerifiedArticleData, resetExtractorBudgets, validateRealPressPhoto } from '@/lib/collectors/press';
import { collectSports } from '@/lib/collectors/sports';
import { collectLimaWeather } from '@/lib/collectors/weather';
import { collectKioskCovers } from '@/lib/collectors/kiosk';
import {
  clusterRawArticles,
  computeArticleSimilarity,
  distinctMediaGroups,
  distinctOutlets,
  type ArticleCluster,
} from '@/lib/news-clusterer';
import { authorityScore, computeEditorialScore } from '@/lib/importance';
import {
  isLlmConfigured,
  passesQualityGate,
  synthesizeDeltaUpdate,
  synthesizeFastCablesBatch,
  synthesizeOneMinuteBrief,
  type SynthesisCluster,
} from '@/lib/llm-synthesizer';
import { getLlmUsageStats, setPaidCallBudget } from '@/lib/llm-router';
import {
  insertDossier,
  loadEditionDossiers,
  loadEventMarkers,
  loadLatestEdition,
  loadRecentDossierStubs,
  openEditionStore,
  updateDossier,
  updateEditionFields,
  upsertEdition,
} from '@/lib/edition-store';
import { daysAgoIsoLima, hourMinuteLima, isWeekendLima, todayIsoLima } from '@/lib/lima-time';
import { RunLog, errorMessage, settleWithConcurrency } from '@/lib/net';
import { isPushConfigured, sendPush } from '@/lib/push-sender';
import { findDuplicateDossier, matchClustersAgainstPublished, mergeClustersSemantically } from '@/lib/semantic-merge';

loadEnvConfig(process.cwd());

const MAX_UPDATE_CALLS = 3;
const MAX_NEW_CABLES = 12;
const NUMBER_RE = /\d+(?:[.,]\d+)*\s?%?/g;

type Plan =
  | { kind: 'A_IGNORAR'; cluster: ArticleCluster; dossier: DossierSemaform; score: number }
  | { kind: 'B_ACTUALIZAR'; cluster: ArticleCluster; dossier: DossierSemaform; score: number; newFigures: string[] }
  | { kind: 'C_NUEVO'; cluster: ArticleCluster }
  | { kind: 'DESCARTAR'; cluster: ArticleCluster; reason: string };

function dossierText(d: DossierSemaform): string {
  return [
    d.headlineEs,
    d.deckSummaryEs,
    ...d.verifiedFactsParagraphsEs,
    ...d.sourceMatrix.map((s) => s.originalHeadline),
    ...d.keyFiguresGrid.map((k) => k.value),
  ].join(' ');
}

function newFiguresIn(cluster: ArticleCluster, dossier: DossierSemaform): string[] {
  const known = new Set((dossierText(dossier).match(NUMBER_RE) ?? []).map((n) => n.replace(/\s/g, '')));
  const fresh = cluster.articles.flatMap((a) => `${a.title} ${a.leadParagraphs}`.match(NUMBER_RE) ?? []).map((n) => n.replace(/\s/g, ''));
  return [...new Set(fresh)].filter((n) => !known.has(n) && !/^(19|20)\d{2}$/.test(n) && n.replace(/\D/g, '').length > 1);
}

/** Extrae texto completo real (Readability local) y foto verificada para un clúster intradía. */
async function preparePulseCluster(cluster: ArticleCluster, log: RunLog): Promise<SynthesisCluster> {
  const ordered = [...cluster.articles]
    .sort((a, b) => (b.authority ?? 70) - (a.authority ?? 70) || b.priorityWeight - a.priorityWeight)
    .slice(0, 3);
  const enriched = await settleWithConcurrency(ordered, 3, (a) =>
    extractVerifiedArticleData(a.url, { isPaywall: a.isPaywall, allowJina: true }),
  );
  enriched.forEach((r, i) => {
    const a = ordered[i]!;
    if (r.status === 'rejected') return log.warn(`Extractor pulso ${a.outletName}`, r.reason);
    if (r.value.resolvedUrl && r.value.resolvedUrl !== a.url) a.url = r.value.resolvedUrl;
    if (r.value.isPaywallDetected) a.isPaywall = true;
    if (r.value.bodyText.length > a.leadParagraphs.length) a.leadParagraphs = r.value.bodyText.slice(0, 5500);
    if (!a.imageUrl && r.value.imageUrl) a.imageUrl = r.value.imageUrl;
  });

  const cleanArticles = cluster.articles.filter((a) => !isBlacklistedUrl(a.url));
  let photo: SynthesisCluster['photo'];
  for (const a of ordered) {
    if (await validateRealPressPhoto(a.imageUrl)) {
      photo = { url: a.imageUrl!, outletName: a.outletName };
      break;
    }
  }
  return {
    ...cluster,
    articles: cleanArticles.length ? cleanArticles : cluster.articles,
    photo,
    storyTier: distinctMediaGroups(cluster) >= 2 ? 'B' : 'C',
  };
}

async function main() {
  resetExtractorBudgets();
  // Tope estricto de respaldo v3.0 (< $5/mes): Gemini/Groq gratis primero, máx. 4 llamadas OpenAI nano.
  setPaidCallBudget(4);
  const log = new RunLog();
  const store = openEditionStore();
  if (process.env.GITHUB_ACTIONS && !store.canWrite) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en los secrets de GitHub');
  }
  const dryRun = process.argv.includes('--dry-run') || !store.canWrite;
  const editionDate = todayIsoLima();
  const pulseHour = hourMinuteLima();

  console.log(`El Meridiano · Pulso Continuo v2.0 · ${editionDate} ${pulseHour}${dryRun ? ' · DRY-RUN' : ''}`);
  const latestEdition = await loadLatestEdition(store, editionDate);
  const hasTodayEdition = latestEdition?.edition_date === editionDate;
  const todays = hasTodayEdition ? await loadEditionDossiers(store, editionDate) : [];
  const [markers, yesterdayStubs] = await Promise.all([
    loadEventMarkers(store, daysAgoIsoLima(370)).catch((e) => (log.warn('Marcadores', e), [])),
    loadRecentDossierStubs(store, daysAgoIsoLima(2), editionDate).catch((e) => (log.warn('Dossiers ayer', e), [])),
  ]);

  const needKioskRefresh = !hasTodayEdition || (latestEdition?.kiosk_covers?.length ?? 0) < 5;

  console.log('1/3 Refrescando mercados, deportes, clima y prensa (ventana 4 h)…');
  const [marketsR, sportsR, weatherR, kioskR, pressR] = await Promise.allSettled([
    collectMarkets({ previous: latestEdition?.markets_snapshot, eventMarkers: markers, log, refreshSbs: false }),
    collectSports(log, latestEdition?.sports_hub),
    collectLimaWeather(),
    needKioskRefresh ? collectKioskCovers(log) : Promise.resolve(latestEdition?.kiosk_covers ?? []),
    collectPress({ sinceMinutes: 240, log }),
  ]);

  const markets = marketsR.status === 'fulfilled' ? marketsR.value.snapshot : (log.warn('Mercados', marketsR.reason), latestEdition?.markets_snapshot ?? null);
  const sports = sportsR.status === 'fulfilled' ? sportsR.value : (log.warn('Deportes', sportsR.reason), latestEdition?.sports_hub ?? null);
  const weather = weatherR.status === 'fulfilled' ? weatherR.value : (log.warn('Clima', weatherR.reason), latestEdition?.lima_weather ?? null);
  const kioskCovers = kioskR.status === 'fulfilled' && kioskR.value.length >= (latestEdition?.kiosk_covers?.length ?? 0)
    ? kioskR.value
    : (latestEdition?.kiosk_covers ?? []);
  const press = pressR.status === 'fulfilled' ? pressR.value.articles : (log.warn('Prensa', pressR.reason), []);

  console.log(`2/3 Agrupación semántica y detección de novedad sobre ${press.length} artículos recientes…`);
  const lexical = clusterRawArticles(press);
  const semantic = await mergeClustersSemantically(lexical).catch((err: unknown) => {
    log.warn('Agrupación semántica pulso', err);
    return { clusters: lexical, merges: 0 };
  });

  // Calibra editorialScore con frescura para priorizar lo más importante y reciente.
  const nowMs = Date.now();
  const candidates = semantic.clusters
    .map((c) => ({ ...c, editorialScore: computeEditorialScore(c, { impact: 62, inPrintFrontPage: false, nowMs }) }))
    .sort((a, b) => (b.editorialScore ?? 0) - (a.editorialScore ?? 0))
    .slice(0, 35);

  // Compara con embeddings contra dossiers de hoy + ayer (capa 4 real, no solo Jaccard 0.28).
  const todayMatchMap = await matchClustersAgainstPublished(candidates, todays).catch((err: unknown) => {
    log.warn('Match semántico hoy', err);
    return new Map<number, { dossierIndex: number; score: number }>();
  });
  const yesterdayMatchMap = await matchClustersAgainstPublished(candidates, yesterdayStubs).catch((err: unknown) => {
    log.warn('Match semántico ayer', err);
    return new Map<number, { dossierIndex: number; score: number }>();
  });

  const plans: Plan[] = candidates.map((cluster, idx) => {
    const semMatch = todayMatchMap.get(idx);
    let matched: { dossier: DossierSemaform; score: number } | null = semMatch
      ? { dossier: todays[semMatch.dossierIndex]!, score: semMatch.score }
      : null;

    if (!matched) {
      const rep = cluster.articles[0]!;
      for (const dossier of todays) {
        const s = computeArticleSimilarity(
          rep.title,
          rep.leadParagraphs,
          dossier.headlineEs,
          `${dossier.deckSummaryEs} ${dossier.sourceMatrix.map((src) => src.originalHeadline).join(' ')}`,
        );
        if (s >= 0.30 && (!matched || s > matched.score)) matched = { dossier, score: s };
      }
    }

    if (matched) {
      const existingUrls = new Set(matched.dossier.sourceMatrix.map((s) => s.url));
      const hasNewUrl = cluster.articles.some((a) => !existingUrls.has(a.url));
      const newFigures = newFiguresIn(cluster, matched.dossier);
      if (hasNewUrl && (newFigures.length > 0 || distinctOutlets(cluster) >= 2)) {
        return { kind: 'B_ACTUALIZAR', cluster, dossier: matched.dossier, score: matched.score, newFigures };
      }
      return { kind: 'A_IGNORAR', cluster, dossier: matched.dossier, score: matched.score };
    }

    // Ya se cubrió ayer y solo tiene 1 fuente hoy: descartar para no reciclar notas viejas.
    if (yesterdayMatchMap.has(idx) && distinctMediaGroups(cluster) < 2) {
      return { kind: 'DESCARTAR', cluster, reason: 'ya publicado ayer sin evolución multi-fuente' };
    }

    // Criterio v2.0 para noticia nueva intradía: 2+ medios distintos O fuente Tier-1 (autoridad ≥ 88).
    if (distinctOutlets(cluster) >= 2 || authorityScore(cluster) >= 88) {
      return { kind: 'C_NUEVO', cluster };
    }
    return { kind: 'DESCARTAR', cluster, reason: 'un solo medio sin autoridad Tier-1' };
  });

  const updates: DossierSemaform[] = [];
  const created: DossierSemaform[] = [];
  let updateCalls = 0;

  // 1) Actualizaciones de dossiers existentes con cifras nuevas o más fuentes.
  for (const plan of plans) {
    if (plan.kind !== 'B_ACTUALIZAR') continue;
    if (!isLlmConfigured() || !markets || updateCalls >= MAX_UPDATE_CALLS) continue;
    updateCalls++;
    try {
      const prepared = await preparePulseCluster(plan.cluster, log);
      const at = updates.findIndex((u) => u.id === plan.dossier.id);
      const base = at >= 0 ? updates[at]! : plan.dossier;
      const delta = await synthesizeDeltaUpdate(base, prepared, pulseHour);
      if (!delta.hasRealChange) continue;
      const knownUrls = new Set(base.sourceMatrix.map((s) => s.url));
      const extraSources = prepared.articles
        .filter((a) => !knownUrls.has(a.url))
        .slice(0, 3)
        .map((a) => ({
          outletName: a.outletName,
          logoSlug: a.logoSlug,
          originalHeadline: a.title,
          originalLeadParagraph: a.leadParagraphs.slice(0, 320),
          url: a.url,
          publishedAtLima: pulseHour,
          angleSummaryEs: `Actualización de ${a.outletName} a las ${pulseHour}.`,
          emotionalLoadScore: 'CLÍNICO_TÉCNICO' as const,
          detectedLoadedWords: [],
          isPaywall: a.isPaywall,
          originalLanguage: a.lang,
        }));
      const next: DossierSemaform = {
        ...base,
        headlineEs: delta.updatedHeadlineEs ?? base.headlineEs,
        whatChangedTodayBanner: delta.whatChangedTodayBanner ?? undefined,
        verifiedFactsParagraphsEs: delta.appendedVerifiedParagraphEs
          ? [...base.verifiedFactsParagraphsEs, delta.appendedVerifiedParagraphEs]
          : base.verifiedFactsParagraphsEs,
        sourceMatrix: [...base.sourceMatrix, ...extraSources],
        lastSourceAt: new Date().toISOString(),
        isIntradayUpdate: true,
        pulseHour,
      };
      if (at >= 0) updates[at] = next;
      else updates.push(next);
    } catch (err) {
      log.warn('Pulso B_ACTUALIZAR', err);
    }
  }

  // 2) Hasta 12 cables verificados nuevos en 1-2 mega-lotes rápidos (Gemini/Groq gratis primero).
  const newPlans = plans
    .filter((p): p is Extract<Plan, { kind: 'C_NUEVO' }> => p.kind === 'C_NUEVO')
    .slice(0, MAX_NEW_CABLES);
  if (newPlans.length && isLlmConfigured() && markets) {
    const preparedNew = await settleWithConcurrency(newPlans, 4, (p) => preparePulseCluster(p.cluster, log));
    const validNew = preparedNew
      .filter((r): r is PromiseFulfilledResult<SynthesisCluster> => r.status === 'fulfilled')
      .map((r) => r.value)
      .filter((c) => c.articles.reduce((s, a) => s + a.title.length + a.leadParagraphs.length, 0) >= 160);

    for (let i = 0; i < validNew.length; i += 8) {
      const batch = validNew.slice(i, i + 8);
      try {
        const synthesized = await synthesizeFastCablesBatch(batch, {
          editionDate,
          pulseHour,
          markets,
          marketContextSummary: '',
          hemerotecaSnippets: [],
          yesterdayHashes: [],
        });
        for (const fresh of synthesized) {
          if (!passesQualityGate(fresh)) continue;
          const pool = [...todays, ...created];
          const dup = await findDuplicateDossier(fresh, pool).catch((e) => (log.warn('Duplicados pulso', e), -1));
          if (dup >= 0 && dup < todays.length) {
            const host = updates.find((u) => u.id === todays[dup]!.id) ?? todays[dup]!;
            const urls = new Set(host.sourceMatrix.map((s) => s.url));
            const merged: DossierSemaform = {
              ...host,
              sourceMatrix: [...host.sourceMatrix, ...fresh.sourceMatrix.filter((s) => !urls.has(s.url))],
              lastSourceAt: new Date().toISOString(),
              isIntradayUpdate: true,
              pulseHour,
            };
            const at = updates.findIndex((u) => u.id === host.id);
            if (at >= 0) updates[at] = merged;
            else updates.push(merged);
          } else if (dup < 0) {
            created.push({ ...fresh, isIntradayUpdate: true, whatChangedTodayBanner: `[ÚLTIMA HORA — ${pulseHour}]` });
          }
        }
      } catch (err) {
        log.warn('Pulso cables rápidos', err);
      }
    }
  }

  for (const p of plans.slice(0, 18)) {
    console.log(`    ${p.kind.padEnd(13)} ${String(distinctOutlets(p.cluster)).padStart(2)} medios · ${p.cluster.articles[0]!.title.slice(0, 88)}`);
  }

  // Refresca «En 1 minuto» si hubo novedades relevantes en el pulso.
  let refreshedBrief = latestEdition?.one_minute_brief;
  if ((created.length + updates.length >= 2 || !refreshedBrief?.length) && isLlmConfigured()) {
    const updatedMap = new Map(updates.map((u) => [u.id, u]));
    const allToday = [...todays.map((d) => updatedMap.get(d.id) ?? d), ...created];
    if (allToday.length) {
      const nextBrief = await synthesizeOneMinuteBrief(allToday).catch(() => []);
      if (nextBrief.length) refreshedBrief = nextBrief;
    }
  }

  if (dryRun) {
    const dir = path.join(process.cwd(), '.cache');
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `delta-${editionDate}-${pulseHour.replace(':', '')}.json`);
    await writeFile(file, JSON.stringify({ pulseHour, updates, created, warnings: log.warnings }, null, 2));
    console.log(`3/3 Vista previa local → ${path.relative(process.cwd(), file)}`);
  } else if (markets && sports && weather) {
    console.log('3/3 Publicando pulso en Supabase…');
    let editionId = hasTodayEdition ? latestEdition!.id : '';
    if (!hasTodayEdition) {
      // Recuperación automática si la Maestra de las 06:45 no corrió: nunca quedarse en ayer todo el día.
      log.info('Sin Edición Maestra de hoy: inicializando edición base desde el pulso continuo');
      editionId = await upsertEdition(store, {
        edition_date: editionDate,
        last_pulse_hour_lima: pulseHour,
        lima_weather: weather,
        is_weekend: isWeekendLima(),
        elasticity_mode: isWeekendLima() ? 'WEEKEND_EDITION' : 'STANDARD_WEEKDAY',
        markets_snapshot: markets,
        kiosk_covers: kioskCovers,
        daily_agenda: latestEdition?.daily_agenda ?? [],
        sports_hub: sports,
        culture_lima: latestEdition?.culture_lima ?? [],
        one_minute_brief: refreshedBrief ?? [],
        updated_at: new Date().toISOString(),
      });
    } else {
      await updateEditionFields(store, editionDate, {
        markets_snapshot: markets,
        sports_hub: sports,
        lima_weather: weather,
        ...(kioskCovers.length ? { kiosk_covers: kioskCovers } : {}),
        ...(refreshedBrief?.length ? { one_minute_brief: refreshedBrief } : {}),
        last_pulse_hour_lima: pulseHour,
        updated_at: new Date().toISOString(),
      });
    }

    for (const d of updates) await updateDossier(store, d, editionId);
    for (const d of created) await insertDossier(store, editionId, d);

    // «Última hora»: hecho nuevo muy grande (magnitud ≥ 88) confirmado por 2+ medios.
    const breaking = created
      .filter((d) => d.objectiveMagnitudeScore >= 88 && new Set(d.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size >= 2)
      .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)[0];
    if (breaking && store.client && isPushConfigured()) {
      const r = await sendPush(store.client, 'ultima_hora', {
        title: `Última hora · ${pulseHour}`,
        body: breaking.headlineEs,
        url: breaking.slug ? `/noticia/${breaking.slug}` : '/',
        tag: `ultima-${breaking.semanticHash}`,
      }).catch((e) => (log.warn('Avisos', e), { sent: 0, removed: 0, failed: 0 }));
      console.log(`  avisos de última hora: ${r.sent} enviados`);
    }
  }

  const llm = getLlmUsageStats();
  console.log(`\nPulso v3.0 listo · ${updates.length} actualizados · ${created.length} nuevos · IA gratis=${llm.freeCalls} / pago=${llm.paidCalls}/${llm.paidBudget} · ${log.warnings.length} avisos`);
}

main().catch((err) => {
  console.error(`\n✗ Pulso Continuo abortado: ${errorMessage(err)}`);
  process.exit(1);
});
