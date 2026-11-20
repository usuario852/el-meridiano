/**
 * scripts/delta-pulse.ts — Pulso Delta Intradía cada 2 h, 09:00–21:00 Lima (MD #5 §5, MD #6 §4).
 *
 * Paso 1 ($0 IA): refresca mercados (4 bancos, BCRP, bolsas, commodities, cripto) y marcadores.
 * Paso 2: escanea RSS de los últimos 125 min y clasifica cada clúster nuevo contra los dossiers de hoy:
 *   A) ya cubierto y sin cifras nuevas → se ignora (0 tokens)
 *   B) evolución de un dossier de hoy con cifras nuevas → DELTA_UPDATE_SYSTEM_PROMPT
 *   C) hecho nuevo con 2+ medios o fuente prioritaria → nuevo dossier "[ÚLTIMA HORA — HH:MM]"
 *   Máximo 3 llamadas a OpenAI por pulso.
 * Paso 3: el workflow dispara el webhook /api/revalidate.
 *
 * Uso: npx tsx scripts/delta-pulse.ts [--dry-run]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { DossierSemaform } from '@/types/meridiano';
import { collectMarkets } from '@/lib/collectors/markets';
import { collectPress } from '@/lib/collectors/press';
import { collectSports } from '@/lib/collectors/sports';
import { clusterRawArticles, computeArticleSimilarity, distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { rankClustersForSynthesis } from '@/lib/edition-rules';
import { isLlmConfigured, synthesizeAllClustersInBatches, synthesizeDeltaUpdate } from '@/lib/llm-synthesizer';
import {
  insertDossier,
  loadEditionDossiers,
  loadEventMarkers,
  loadLatestEdition,
  openEditionStore,
  updateDossier,
  updateEditionFields,
} from '@/lib/edition-store';
import { daysAgoIsoLima, hourMinuteLima, todayIsoLima } from '@/lib/lima-time';
import { RunLog, errorMessage } from '@/lib/net';
import { isPushConfigured, sendPush } from '@/lib/push-sender';
import { findDuplicateDossier } from '@/lib/semantic-merge';

loadEnvConfig(process.cwd());

const MAX_LLM_CALLS = 3;
const NUMBER_RE = /\d+(?:[.,]\d+)*\s?%?/g;

type Plan =
  | { kind: 'A_IGNORAR'; cluster: ArticleCluster; dossier: DossierSemaform; score: number }
  | { kind: 'B_ACTUALIZAR'; cluster: ArticleCluster; dossier: DossierSemaform; score: number; newFigures: string[] }
  | { kind: 'C_NUEVO'; cluster: ArticleCluster }
  | { kind: 'DESCARTAR'; cluster: ArticleCluster; reason: string };

function dossierText(d: DossierSemaform): string {
  return [d.headlineEs, d.deckSummaryEs, ...d.verifiedFactsParagraphsEs, ...d.sourceMatrix.map((s) => s.originalHeadline), ...d.keyFiguresGrid.map((k) => k.value)].join(' ');
}

function newFiguresIn(cluster: ArticleCluster, dossier: DossierSemaform): string[] {
  const known = new Set((dossierText(dossier).match(NUMBER_RE) ?? []).map((n) => n.replace(/\s/g, '')));
  const fresh = cluster.articles.flatMap((a) => `${a.title} ${a.leadParagraphs}`.match(NUMBER_RE) ?? []).map((n) => n.replace(/\s/g, ''));
  // Se ignoran años y números de un dígito: no son cifras noticiosas por sí solos.
  return [...new Set(fresh)].filter((n) => !known.has(n) && !/^(19|20)\d{2}$/.test(n) && n.replace(/\D/g, '').length > 1);
}

function classify(cluster: ArticleCluster, todays: DossierSemaform[]): Plan {
  const rep = cluster.articles[0]!;
  let best: { dossier: DossierSemaform; score: number } | null = null;
  for (const dossier of todays) {
    const score = computeArticleSimilarity(rep.title, rep.leadParagraphs, dossier.headlineEs, `${dossier.deckSummaryEs} ${dossier.sourceMatrix.map((s) => s.originalHeadline).join(' ')}`);
    if (!best || score > best.score) best = { dossier, score };
  }
  if (best && best.score >= 0.28) {
    const newFigures = newFiguresIn(cluster, best.dossier);
    return newFigures.length
      ? { kind: 'B_ACTUALIZAR', cluster, dossier: best.dossier, score: best.score, newFigures }
      : { kind: 'A_IGNORAR', cluster, dossier: best.dossier, score: best.score };
  }
  const priority = Math.max(...cluster.articles.map((a) => a.priorityWeight));
  // "Prioridad alta" = fuentes eje (Bloomberg Línea 2.0, The Economist 1.9). Con 1.8 entraría cada
  // nota SEO de Gestión ("¿A qué hora es…?") y gastaría las 3 llamadas IA del pulso.
  if (distinctOutlets(cluster) >= 2 || priority >= 1.9) return { kind: 'C_NUEVO', cluster };
  return { kind: 'DESCARTAR', cluster, reason: 'un solo medio sin prioridad alta' };
}

async function main() {
  const log = new RunLog();
  const store = openEditionStore();
  if (process.env.GITHUB_ACTIONS && !store.canWrite) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en los secrets de GitHub');
  }
  const dryRun = process.argv.includes('--dry-run') || !store.canWrite;
  const editionDate = todayIsoLima();
  const pulseHour = hourMinuteLima();

  console.log(`El Meridiano · Pulso Delta ${editionDate} ${pulseHour}${dryRun ? ' · DRY-RUN' : ''}`);
  const edition = await loadLatestEdition(store, editionDate);
  if (!edition || edition.edition_date !== editionDate) {
    console.log('  Aún no hay Edición Maestra de hoy: el pulso no tiene nada que actualizar.');
    if (!dryRun) return;
  }
  const todays = edition?.edition_date === editionDate ? await loadEditionDossiers(store, editionDate) : [];
  const markers = await loadEventMarkers(store, daysAgoIsoLima(370)).catch((e) => (log.warn('Marcadores', e), []));

  console.log('1/3 Refrescando mercados y marcadores ($0 IA)…');
  const [marketsR, sportsR, pressR] = await Promise.allSettled([
    collectMarkets({ previous: edition?.markets_snapshot, eventMarkers: markers, log, refreshSbs: false }),
    collectSports(log, edition?.sports_hub),
    collectPress({ sinceMinutes: 125, log }),
  ]);
  const markets = marketsR.status === 'fulfilled' ? marketsR.value.snapshot : (log.warn('Mercados', marketsR.reason), edition?.markets_snapshot ?? null);
  const sports = sportsR.status === 'fulfilled' ? sportsR.value : (log.warn('Deportes', sportsR.reason), edition?.sports_hub ?? null);
  const press = pressR.status === 'fulfilled' ? pressR.value.articles : (log.warn('Prensa', pressR.reason), []);

  console.log(`2/3 Detección de novedad sobre ${press.length} artículos de los últimos 125 min…`);
  const plans = rankClustersForSynthesis(clusterRawArticles(press), 12).map((c) => classify(c, todays));
  const updates: DossierSemaform[] = [];
  const created: DossierSemaform[] = [];
  let llmCalls = 0;

  for (const plan of plans) {
    if (plan.kind !== 'B_ACTUALIZAR' && plan.kind !== 'C_NUEVO') continue;
    if (!isLlmConfigured() || !markets || llmCalls >= MAX_LLM_CALLS) continue;
    llmCalls++;
    try {
      if (plan.kind === 'B_ACTUALIZAR') {
        // Si otra novedad del mismo pulso ya tocó esta nota, se construye sobre esa versión (no se pisa).
        const at = updates.findIndex((u) => u.id === plan.dossier.id);
        const base = at >= 0 ? updates[at]! : plan.dossier;
        const delta = await synthesizeDeltaUpdate(base, plan.cluster, pulseHour);
        if (!delta.hasRealChange) continue;
        const next: DossierSemaform = {
          ...base,
          headlineEs: delta.updatedHeadlineEs ?? base.headlineEs,
          whatChangedTodayBanner: delta.whatChangedTodayBanner ?? undefined,
          verifiedFactsParagraphsEs: delta.appendedVerifiedParagraphEs
            ? [...base.verifiedFactsParagraphsEs, delta.appendedVerifiedParagraphEs]
            : base.verifiedFactsParagraphsEs,
          isIntradayUpdate: true,
          pulseHour,
        };
        if (at >= 0) updates[at] = next;
        else updates.push(next);
      } else {
        const [fresh] = await synthesizeAllClustersInBatches(
          [plan.cluster],
          { editionDate, pulseHour, markets, marketContextSummary: '', hemerotecaSnippets: [], yesterdayHashes: todays.map((d) => d.semanticHash) },
          (_, err) => log.warn('OpenAI nuevo dossier', err),
        );
        if (fresh && fresh.informationDensityScore >= 6) {
          // v1.6: si el hecho ya está en la portada de hoy (mismo suceso con otras palabras), no se
          // publica una segunda nota: la de la mañana suma las fuentes nuevas y queda «Actualizada».
          const dup = await findDuplicateDossier(fresh, todays).catch((e) => (log.warn('Duplicados', e), -1));
          if (dup >= 0) {
            const host = updates.find((u) => u.id === todays[dup]!.id) ?? todays[dup]!;
            const urls = new Set(host.sourceMatrix.map((s) => s.url));
            const merged = { ...host, sourceMatrix: [...host.sourceMatrix, ...fresh.sourceMatrix.filter((s) => !urls.has(s.url))], isIntradayUpdate: true, pulseHour };
            const at = updates.findIndex((u) => u.id === host.id);
            if (at >= 0) updates[at] = merged;
            else updates.push(merged);
            console.log(`    ya publicada → se actualiza: ${host.headlineEs.slice(0, 80)}`);
          } else {
            created.push({ ...fresh, isIntradayUpdate: true, whatChangedTodayBanner: `[ÚLTIMA HORA — ${pulseHour}]` });
          }
        }
      }
    } catch (err) {
      log.warn(`OpenAI ${plan.kind}`, err);
    }
  }

  const summary = plans.map((p) => ({
    kind: p.kind,
    outlets: distinctOutlets(p.cluster),
    title: p.cluster.articles[0]!.title,
    ...(p.kind === 'A_IGNORAR' || p.kind === 'B_ACTUALIZAR' ? { matchedDossier: p.dossier.headlineEs, similarity: Number(p.score.toFixed(2)) } : {}),
    ...(p.kind === 'B_ACTUALIZAR' ? { newFigures: p.newFigures.slice(0, 8) } : {}),
    ...(p.kind === 'DESCARTAR' ? { reason: p.reason } : {}),
  }));
  for (const s of summary) console.log(`    ${s.kind.padEnd(13)} ${String(s.outlets).padStart(2)} medios · ${s.title.slice(0, 90)}`);
  if (!isLlmConfigured()) log.info('Sin OPENAI_API_KEY: se clasifican los casos pero no se actualizan dossiers');

  if (dryRun) {
    const dir = path.join(process.cwd(), '.cache');
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `delta-${editionDate}-${pulseHour.replace(':', '')}.json`);
    await writeFile(file, JSON.stringify({ pulseHour, plans: summary, updates, created, warnings: log.warnings }, null, 2));
    console.log(`3/3 Vista previa local → ${path.relative(process.cwd(), file)}`);
  } else if (edition) {
    console.log('3/3 Publicando pulso en Supabase…');
    await updateEditionFields(store, editionDate, {
      ...(markets ? { markets_snapshot: markets } : {}),
      ...(sports ? { sports_hub: sports } : {}),
      last_pulse_hour_lima: pulseHour,
      updated_at: new Date().toISOString(),
    });
    for (const d of updates) await updateDossier(store, d, edition.id);
    for (const d of created) await insertDossier(store, edition.id, d);

    // v1.5 · «Última hora»: solo hechos nuevos muy grandes (magnitud ≥ 90) confirmados por 2+ medios.
    const breaking = created
      .filter((d) => d.objectiveMagnitudeScore >= 90 && new Set(d.sourceMatrix.map((s) => s.outletName)).size >= 2)
      .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)[0];
    if (breaking && store.client && isPushConfigured()) {
      const r = await sendPush(store.client, 'ultima_hora', {
        title: `Última hora · ${pulseHour}`,
        body: breaking.headlineEs,
        url: '/',
        tag: `ultima-${breaking.semanticHash}`,
      }).catch((e) => (log.warn('Avisos', e), { sent: 0, removed: 0, failed: 0 }));
      console.log(`  avisos de última hora: ${r.sent} enviados`);
    }
  }
  console.log(`\nPulso listo · ${updates.length} actualizados · ${created.length} nuevos · ${llmCalls} llamadas IA · ${log.warnings.length} avisos`);
}

main().catch((err) => {
  console.error(`\n✗ Pulso Delta abortado: ${errorMessage(err)}`);
  process.exit(1);
});
