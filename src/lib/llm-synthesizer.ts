// src/lib/llm-synthesizer.ts — Síntesis Map-Reduce v2.0 con lotes compactos, cero pérdida silenciosa y Quality Gates.
import crypto from 'crypto';
import { reconcileClassification } from '@/lib/classify';
import type { DeltaUpdateResult } from '@/lib/delta-update';
import type { DossierSemaform, MarketsSnapshot, SourceDivergenceItem, SteelmanThesis } from '@/types/meridiano';
import type { ArticleCluster } from '@/lib/news-clusterer';
import { buildInlineTickers, dossierSlug } from '@/lib/edition-rules';
import { clockLima } from '@/lib/lima-time';
import { settleWithConcurrency } from '@/lib/net';
import { isAnyLlmConfigured, structured, type LlmTask } from '@/lib/llm-router';
import {
  CABLE_BATCH_JSON_SCHEMA,
  CABLE_BATCH_SYSTEM_PROMPT,
  DELTA_UPDATE_SYSTEM_PROMPT,
  DOSSIER_BATCH_JSON_SCHEMA,
  MASTER_EDITION_SYSTEM_PROMPT,
} from '@/lib/llm-prompts';

export interface SynthesisCluster extends ArticleCluster {
  /** Foto periodística ya validada (>15 KB, no genérica) por `validateRealPressPhoto`. */
  photo?: { url: string; outletName: string };
  /** Profundidad de la nota (A principal, B media, C breve); decide extensión y modelo. */
  storyTier?: 'A' | 'B' | 'C';
}

export interface HemerotecaSnippet {
  speakerName: string;
  speakerRole: string;
  quoteEs: string;
  quotedDate: string;
  sourceOutlet: string;
  sourceUrl: string | null;
}

export interface SynthesisContext {
  editionDate: string;
  pulseHour: string;
  markets: MarketsSnapshot;
  marketContextSummary: string;
  hemerotecaSnippets: HemerotecaSnippet[];
  yesterdayHashes: string[];
}

interface LlmThesis {
  thesisTitle: string;
  coreArgumentEs: string;
  empiricalBackingData: string;
  referenceSchoolOrSource: string;
}

interface LlmSourceAngle {
  sourceIndex: number;
  angleSummaryEs: string;
  emotionalLoadScore: SourceDivergenceItem['emotionalLoadScore'];
  detectedLoadedWords: string[];
}

interface LlmDossier {
  semanticHash: string;
  informationDensityScore: number;
  category: DossierSemaform['category'];
  geography: DossierSemaform['geography'];
  objectiveMagnitudeScore: number;
  isLeadStory: boolean;
  macroThreadSlug: DossierSemaform['macroThreadSlug'];
  headlineEs: string;
  headlineOriginalEn: string | null;
  headlineFormat: DossierSemaform['headlineFormat'];
  deckSummaryEs: string;
  verifiedFactsParagraphsEs: string[];
  verifiedFactsParagraphsEn: string[] | null;
  keyFiguresGrid: DossierSemaform['keyFiguresGrid'];
  quotes: Array<{ speakerName: string; speakerRole: string; sourceOutlet: string; quoteEs: string; quoteOriginalEn: string | null }>;
  sourceAngles: LlmSourceAngle[];
  counterweightType: DossierSemaform['counterweightType'];
  steelmanDebate: { thesisA: LlmThesis; thesisB: LlmThesis; ideologicalAxisTag: NonNullable<DossierSemaform['steelmanDebate']>['ideologicalAxisTag'] } | null;
  historicalPrecedent: DossierSemaform['historicalPrecedent'] | null;
  congressionalVote: { billNumber: string; legalStage: 1 | 2 | 3 | 4; legalStageLabel: string; totalYes: number; totalNo: number; totalAbstain: number } | null;
  tags: string[];
  temporalHorizon: number;
  topic: NonNullable<DossierSemaform['topic']>;
  keyFactsEs: string[];
  team: string | null;
}

export function isLlmConfigured(): boolean {
  return isAnyLlmConfigured();
}

export const NANO_MODEL = () => process.env.OPENAI_NANO_MODEL || 'gpt-5.4-nano';
export const samplingFor = (model: string, temperature: number) => (/^gpt-4/.test(model) ? { temperature } : { reasoning_effort: 'low' as const });

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

function orderedArticles(cluster: SynthesisCluster) {
  return [...cluster.articles].sort((a, b) => (b.authority ?? 70) - (a.authority ?? 70) || b.priorityWeight - a.priorityWeight);
}

function clusterPayload(cluster: SynthesisCluster) {
  const articles = orderedArticles(cluster);
  const fullBudget = cluster.storyTier === 'A' ? 6000 : cluster.storyTier === 'B' ? 4200 : 1800;
  return {
    clusterHash: cluster.clusterHash,
    storyTier: cluster.storyTier ?? 'B',
    defaultCategory: cluster.primaryCategory,
    defaultGeography: cluster.primaryGeo,
    inPrintFrontPage: Boolean(cluster.inPrintFrontPage),
    articles: articles.slice(0, 8).map((a, sourceIndex) => ({
      sourceIndex,
      outletName: a.outletName,
      publishedAtLima: clockLima(new Date(a.publishedAt)),
      originalLanguage: a.lang,
      isPaywall: a.isPaywall,
      originalHeadline: a.title,
      articleText: a.leadParagraphs.slice(0, sourceIndex < 3 ? fullBudget : 700),
    })),
  };
}

function toThesis(t: LlmThesis, axisPole: -1 | 1): SteelmanThesis {
  return { ...t, axisPole };
}

/** Limpia párrafos vacíos o espacios basura (evita <p> vacíos en el Drawer). */
function cleanParagraphs(items: string[] | null | undefined): string[] {
  return (items ?? []).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length >= 25);
}

/** Fase Reduce v2.0: ensambla metadatos verificables 100% en código y calibra magnitud con `editorialScore`. */
function postProcess(raw: LlmDossier, cluster: SynthesisCluster, ctx: SynthesisContext, writtenByModel: string): DossierSemaform {
  const articles = orderedArticles(cluster).slice(0, 8);
  const angleByIdx = new Map((raw.sourceAngles ?? []).map((a) => [a.sourceIndex, a]));

  // Si el LLM identificó artículos ajenos al hecho (regla anti-Frankenstein), respetamos los índices válidos;
  // si no devolvió ninguno válido, incluimos todas las fuentes reales del clúster.
  const validIndices = (raw.sourceAngles ?? [])
    .map((a) => a.sourceIndex)
    .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < articles.length);
  const chosenIndices = validIndices.length ? [...new Set(validIndices)] : articles.map((_, i) => i);

  // Garantiza además que si solo faltó algún medio del mismo hecho por distracción, se conserve el pool real.
  const seenUrls = new Set<string>();
  const sourceMatrix: SourceDivergenceItem[] = [];
  for (const idx of chosenIndices) {
    const a = articles[idx]!;
    if (seenUrls.has(a.url)) continue;
    seenUrls.add(a.url);
    const angle = angleByIdx.get(idx);
    sourceMatrix.push({
      outletName: a.outletName,
      logoSlug: a.logoSlug,
      originalHeadline: a.title,
      originalLeadParagraph: a.leadParagraphs.slice(0, 320),
      url: a.url,
      publishedAtLima: clockLima(new Date(a.publishedAt)),
      angleSummaryEs: angle?.angleSummaryEs?.trim() || `Cobertura de ${a.outletName} sobre el hecho.`,
      emotionalLoadScore: angle?.emotionalLoadScore ?? 'CLÍNICO_TÉCNICO',
      detectedLoadedWords: (angle?.detectedLoadedWords ?? []).slice(0, 6),
      isPaywall: a.isPaywall,
      originalLanguage: a.lang,
    });
  }

  const paragraphsEs = cleanParagraphs(raw.verifiedFactsParagraphsEs);
  const paragraphsEn = cleanParagraphs(raw.verifiedFactsParagraphsEn);
  const keyFiguresGrid = (raw.keyFiguresGrid ?? []).filter((k) => k.label?.trim() && k.value?.trim()).slice(0, 3);
  const quotes = (raw.quotes ?? [])
    .filter((q) => q.speakerName?.trim() && q.quoteEs?.trim())
    .map((q) => ({ ...q, quoteOriginalEn: q.quoteOriginalEn ?? undefined }));

  const fallbackHighlight = keyFiguresGrid[0]
    ? { bigNumberOrQuote: keyFiguresGrid[0].value, subLabel: keyFiguresGrid[0].label }
    : quotes[0]
      ? { bigNumberOrQuote: `“${quotes[0].quoteEs}”`, subLabel: `${quotes[0].speakerName}, ${quotes[0].speakerRole}` }
      : { bigNumberOrQuote: raw.headlineEs, subLabel: articles[0]?.outletName ?? '' };

  const bodyText = [raw.deckSummaryEs, ...paragraphsEs].join(' ');
  const times = articles
    .map((a) => Date.parse(a.publishedAt))
    .filter((t) => Number.isFinite(t) && t <= Date.now() + 15 * 60_000);

  // Calibración global de magnitud: preserva el ranking de `importance.ts` (portadas + frescura + corroboración).
  const llmMagnitude = clamp(raw.objectiveMagnitudeScore, 1, 100);
  const calibratedMagnitude =
    cluster.editorialScore != null
      ? Math.round(clamp(0.65 * cluster.editorialScore + 0.35 * llmMagnitude + (cluster.inPrintFrontPage ? 5 : 0), 1, 99))
      : Math.round(llmMagnitude);

  const id = crypto.randomUUID();
  const headlineEs = raw.headlineEs.replace(/\s+/g, ' ').trim();
  const { category, topic } = reconcileClassification(raw, headlineEs, raw.deckSummaryEs);

  return {
    id,
    slug: dossierSlug(headlineEs, id),
    editionDate: ctx.editionDate,
    pulseHour: ctx.pulseHour,
    semanticHash: cluster.clusterHash,
    isIntradayUpdate: false,
    informationDensityScore: Math.round(clamp(raw.informationDensityScore, 1, 10)),
    category,
    geography: raw.geography,
    objectiveMagnitudeScore: calibratedMagnitude,
    editorialScore: cluster.editorialScore ?? calibratedMagnitude,
    isLeadStory: false,
    macroThreadSlug: raw.macroThreadSlug,
    headlineEs,
    headlineOriginalEn: raw.headlineOriginalEn?.trim() || undefined,
    headlineFormat: raw.headlineFormat,
    deckSummaryEs: raw.deckSummaryEs.replace(/\s+/g, ' ').trim(),
    verifiedFactsParagraphsEs: paragraphsEs,
    verifiedFactsParagraphsEn: paragraphsEn.length ? paragraphsEn : undefined,
    inlineTickers: buildInlineTickers(bodyText, ctx.markets, { category, geography: raw.geography }),
    keyFiguresGrid,
    quotes,
    sourceMatrix,
    counterweightType: raw.counterweightType,
    steelmanDebate:
      raw.counterweightType === 'STEELMAN_DEBATE' && raw.steelmanDebate
        ? {
            thesisA: toThesis(raw.steelmanDebate.thesisA, -1),
            thesisB: toThesis(raw.steelmanDebate.thesisB, 1),
            ideologicalAxisTag: raw.steelmanDebate.ideologicalAxisTag,
          }
        : undefined,
    historicalPrecedent: raw.historicalPrecedent ?? undefined,
    congressionalVote: raw.congressionalVote ? { ...raw.congressionalVote, partyBreakdown: [] } : undefined,
    mediaAsset: cluster.photo
      ? {
          assetType: 'REAL_PRESS_PHOTO',
          imageUrl: cluster.photo.url,
          captionEs: headlineEs,
          photoCreditAgency: `Foto: ${cluster.photo.outletName}`,
        }
      : {
          assetType: 'PURE_TYPOGRAPHIC_FALLBACK',
          captionEs: headlineEs,
          photoCreditAgency: '',
          fallbackHighlightMetric: fallbackHighlight,
        },
    tags: [...new Set((raw.tags ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, 8),
    temporalHorizon: clamp(raw.temporalHorizon, -1, 1),
    topic,
    keyFactsEs: (raw.keyFactsEs ?? []).map((f) => f.trim()).filter(Boolean).slice(0, 5),
    team: raw.team || null,
    firstReportedAt: times.length ? new Date(Math.min(...times)).toISOString() : undefined,
    lastSourceAt: times.length ? new Date(Math.max(...times)).toISOString() : undefined,
    storyTier: cluster.storyTier ?? 'B',
    writtenByModel,
  };
}

/** Compuerta de Calidad post-síntesis: descarta notas vacías, humo o sin fuentes. */
export function passesQualityGate(d: DossierSemaform): boolean {
  if (!d.headlineEs || d.headlineEs.length < 15) return false;
  if (!d.sourceMatrix.length) return false;
  const minDensity = d.storyTier === 'C' ? 4 : 6;
  if (d.informationDensityScore < minDensity) return false;
  const minParagraphs = d.storyTier === 'C' ? 1 : 2;
  if (d.verifiedFactsParagraphsEs.length < minParagraphs) return false;
  return true;
}

/** Filtra citas de la hemeroteca relevantes para los voceros/temas presentes en este lote (ahorra tokens). */
function relevantHemeroteca(batch: SynthesisCluster[], all: HemerotecaSnippet[]): HemerotecaSnippet[] {
  if (!all.length) return [];
  const text = batch.map((c) => c.articles.slice(0, 2).map((a) => `${a.title} ${a.leadParagraphs.slice(0, 300)}`).join(' ')).join(' ').toLowerCase();
  return all
    .filter((h) => {
      const lastName = h.speakerName.trim().split(/\s+/).at(-1)?.toLowerCase() ?? '';
      return lastName.length >= 4 && text.includes(lastName);
    })
    .slice(0, 8);
}

async function synthesizeBatch(batch: SynthesisCluster[], ctx: SynthesisContext, task: LlmTask, log?: (msg: string) => void): Promise<DossierSemaform[]> {
  const hemeroteca = relevantHemeroteca(batch, ctx.hemerotecaSnippets);
  const expectedHashes = new Set(batch.map((c) => c.clusterHash));

  const { data, model } = await structured<{ dossiers: LlmDossier[] }>(
    task,
    {
      system: MASTER_EDITION_SYSTEM_PROMPT,
      user: [
        `Devuelve EXACTAMENTE ${batch.length} dossier(s), uno por cada clúster en el mismo orden, copiando exactamente el "clusterHash" en "semanticHash". Respeta el "storyTier" y referencia las fuentes solo por su "sourceIndex".`,
        ctx.marketContextSummary ? `[CONTEXTO DE MERCADO HOY]: ${ctx.marketContextSummary}` : '',
        hemeroteca.length ? `[HEMEROTECA DE VOCEROS RELEVANTES]: ${JSON.stringify(hemeroteca)}` : '',
        `[CLÚSTERES]: ${JSON.stringify(batch.map(clusterPayload))}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: DOSSIER_BATCH_JSON_SCHEMA as unknown as { name: string; strict: boolean; schema: Record<string, unknown> },
      maxTokens: task === 'lead' ? 20_000 : 14_000,
    },
    (d) => {
      if (!Array.isArray(d?.dossiers)) return 'sin array dossiers en la respuesta';
      // Validación estricta: exige TODOS los clústeres del lote (antes aceptaba 1 de 5 y tiraba 4 notas!).
      if (d.dossiers.length < batch.length) return `lote incompleto (${d.dossiers.length}/${batch.length} dossiers)`;
      const matched = d.dossiers.filter((x) => expectedHashes.has(x.semanticHash)).length;
      if (batch.length > 1 && matched === 0) return 'ningún semanticHash coincide con el lote';
      return null;
    },
    log,
  );

  // Emparejamiento seguro: primero por semanticHash exacto; respaldo posicional solo sobre clústeres no reclamados.
  const claimed = new Set<string>();
  const out: DossierSemaform[] = [];
  data.dossiers.forEach((raw, i) => {
    let cluster = batch.find((c) => c.clusterHash === raw.semanticHash && !claimed.has(c.clusterHash));
    if (!cluster && data.dossiers.length === batch.length && batch[i] && !claimed.has(batch[i]!.clusterHash)) {
      cluster = batch[i];
    }
    if (!cluster) return;
    claimed.add(cluster.clusterHash);
    out.push(postProcess(raw, cluster, ctx, model));
  });
  return out;
}

/** v3.0: Síntesis en 2 velocidades — 18 Nivel A + 22 Nivel B (40 dossiers profundos) + hasta 210 cables rápidos (Nivel C) = 250 por Maestra. */
export const TIER_QUOTAS = { A: 18, B: 22 } as const;
export const MAX_SYNTHESIZED = 250;

export function assignStoryTiers<T extends SynthesisCluster>(clusters: T[]): T[] {
  return clusters
    .slice(0, MAX_SYNTHESIZED)
    .map((c, i) => ({ ...c, storyTier: c.storyTier ?? (i < TIER_QUOTAS.A ? 'A' : i < TIER_QUOTAS.A + TIER_QUOTAS.B ? 'B' : 'C') }));
}

interface LlmCable {
  semanticHash: string;
  informationDensityScore: number;
  category: DossierSemaform['category'];
  geography: DossierSemaform['geography'];
  topic: NonNullable<DossierSemaform['topic']>;
  objectiveMagnitudeScore: number;
  headlineEs: string;
  deckSummaryEs: string;
  paragraphsEs: string[];
  tags: string[];
  team: string | null;
}

function cableToDossier(raw: LlmCable, cluster: SynthesisCluster, ctx: SynthesisContext, writtenByModel: string): DossierSemaform {
  const articles = orderedArticles(cluster).slice(0, 5);
  const times = cluster.articles.map((a) => Date.parse(a.publishedAt)).filter(Number.isFinite);
  const sourceMatrix: SourceDivergenceItem[] = articles.map((a) => ({
    outletName: a.outletName,
    logoSlug: a.logoSlug,
    originalHeadline: a.title,
    originalLeadParagraph: a.leadParagraphs.slice(0, 280),
    url: a.url,
    publishedAtLima: clockLima(new Date(a.publishedAt)),
    angleSummaryEs: `Cobertura de ${a.outletName}.`,
    emotionalLoadScore: 'CLÍNICO_TÉCNICO',
    detectedLoadedWords: [],
    isPaywall: a.isPaywall,
    originalLanguage: a.lang,
  }));

  const id = crypto.randomUUID();
  const headlineEs = raw.headlineEs.replace(/[*_]+/g, '').replace(/\s+/g, ' ').trim();
  const deckSummaryEs = raw.deckSummaryEs.replace(/[*_]+/g, '').replace(/\s+/g, ' ').trim();
  const paragraphsEs = cleanParagraphs(raw.paragraphsEs).map((p) => p.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*\n]+)\*/g, '$1'));
  if (!paragraphsEs.length && deckSummaryEs.length >= 25) paragraphsEs.push(deckSummaryEs);

  const rawMag = clamp(raw.objectiveMagnitudeScore, 20, 82);
  const calibratedMagnitude = cluster.editorialScore
    ? Math.round(clamp(rawMag * 0.5 + cluster.editorialScore * 0.5, 20, 84))
    : Math.round(rawMag);
  const bodyText = `${headlineEs} ${deckSummaryEs} ${paragraphsEs.join(' ')}`;

  const { category, topic } = reconcileClassification(raw, headlineEs, deckSummaryEs);

  const isNorma = cluster.articles.some((a) => /normas legales/i.test(a.outletName));
  const tags = [...new Set([...(raw.tags ?? []).map((t) => t.trim()).filter(Boolean), ...(isNorma ? ['Normas Legales'] : [])])].slice(0, 8);

  return {
    id,
    slug: dossierSlug(headlineEs, id),
    editionDate: ctx.editionDate,
    pulseHour: ctx.pulseHour,
    semanticHash: cluster.clusterHash,
    isIntradayUpdate: false,
    informationDensityScore: Math.round(clamp(raw.informationDensityScore, 1, 10)),
    category,
    geography: raw.geography,
    objectiveMagnitudeScore: calibratedMagnitude,
    editorialScore: cluster.editorialScore ?? calibratedMagnitude,
    isLeadStory: false,
    macroThreadSlug: null,
    headlineEs,
    headlineOriginalEn: articles.find((a) => a.lang === 'EN')?.title,
    headlineFormat: /\d/.test(headlineEs) ? 'DATA_DRIVEN' : 'STRATEGIC_ACTOR',
    deckSummaryEs,
    verifiedFactsParagraphsEs: paragraphsEs,
    inlineTickers: buildInlineTickers(bodyText, ctx.markets, { category, geography: raw.geography }),
    keyFiguresGrid: [],
    quotes: [],
    sourceMatrix,
    counterweightType: 'OFFICIAL_FACT_CHECK_ONLY',
    mediaAsset: cluster.photo
      ? {
          assetType: 'REAL_PRESS_PHOTO',
          imageUrl: cluster.photo.url,
          captionEs: headlineEs,
          photoCreditAgency: `Foto: ${cluster.photo.outletName}`,
        }
      : {
          assetType: 'PURE_TYPOGRAPHIC_FALLBACK',
          captionEs: headlineEs,
          photoCreditAgency: '',
        },
    tags,
    temporalHorizon: 0,
    topic,
    keyFactsEs: [],
    team: raw.team || null,
    firstReportedAt: times.length ? new Date(Math.min(...times)).toISOString() : undefined,
    lastSourceAt: times.length ? new Date(Math.max(...times)).toISOString() : undefined,
    storyTier: 'C',
    writtenByModel,
  };
}

/** Capa B v3.0: sintetiza 6–10 cables rápidos verificados en una sola llamada IA (bajo costo). */
export async function synthesizeFastCablesBatch(
  batch: SynthesisCluster[],
  ctx: SynthesisContext,
  log?: (msg: string) => void,
): Promise<DossierSemaform[]> {
  const payload = batch.map((c) => {
    const articles = orderedArticles(c).slice(0, 3);
    return {
      clusterHash: c.clusterHash,
      defaultCategory: c.primaryCategory,
      defaultGeography: c.primaryGeo,
      articles: articles.map((a) => ({
        outletName: a.outletName,
        lang: a.lang,
        title: a.title,
        summary: a.leadParagraphs.slice(0, 650),
      })),
    };
  });

  const { data, model } = await structured<{ cables: LlmCable[] }>(
    'cable',
    {
      system: CABLE_BATCH_SYSTEM_PROMPT,
      user: `Devuelve EXACTAMENTE ${batch.length} cable(s) en el mismo orden, copiando "clusterHash" en "semanticHash".\n\n[CABLES]: ${JSON.stringify(payload)}`,
      schema: CABLE_BATCH_JSON_SCHEMA as unknown as { name: string; strict: boolean; schema: Record<string, unknown> },
      maxTokens: 7_500,
    },
    (d) => {
      if (!Array.isArray(d?.cables)) return 'sin array cables';
      if (d.cables.length < Math.max(1, Math.floor(batch.length * 0.75))) return `lote de cables incompleto (${d.cables.length}/${batch.length})`;
      return null;
    },
    log,
  );

  const claimed = new Set<string>();
  const out: DossierSemaform[] = [];
  data.cables.forEach((raw, i) => {
    let cluster = batch.find((c) => c.clusterHash === raw.semanticHash && !claimed.has(c.clusterHash));
    if (!cluster && data.cables.length === batch.length && batch[i] && !claimed.has(batch[i]!.clusterHash)) {
      cluster = batch[i];
    }
    if (!cluster) return;
    claimed.add(cluster.clusterHash);
    out.push(cableToDossier(raw, cluster, ctx, model));
  });
  return out;
}

export async function synthesizeAllClustersInBatches(
  clusters: SynthesisCluster[],
  ctx: SynthesisContext,
  onBatchError: (batchIndex: number, err: unknown) => void,
  log?: (msg: string) => void,
): Promise<DossierSemaform[]> {
  const tiered = assignStoryTiers(clusters);
  const lead = tiered.filter((c) => c.storyTier === 'A');
  const mid = tiered.filter((c) => c.storyTier === 'B');
  const cables = tiered.filter((c) => c.storyTier === 'C');
  const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

  // Velocidad 1: lotes compactos de 2 para Dossiers Profundos (A + B = 40).
  // Velocidad 2: mega-lotes de 8 para Cables Rápidos (C = hasta 210 en ~26 llamadas gratuitas/ultra-baratas).
  const leadBatches = chunk(lead, 2);
  const midBatches = chunk(mid, 2);
  const cableBatches = chunk(cables, 8);

  const [leadResults, midResults, cableResults] = await Promise.all([
    settleWithConcurrency(leadBatches, 3, (b) => synthesizeBatch(b, ctx, 'lead', log)),
    settleWithConcurrency(midBatches, 4, (b) => synthesizeBatch(b, ctx, 'body', log)),
    settleWithConcurrency(cableBatches, 4, (b) => synthesizeFastCablesBatch(b, ctx, log)),
  ]);

  const all = [...leadResults, ...midResults, ...cableResults];
  return all.flatMap((r, i) => {
    if (r.status === 'fulfilled') return r.value;
    onBatchError(i, r.reason);
    return [];
  });
}

// ---------------------------------------------------------------------------
// Pulso Continuo (MD #6 §4)
// ---------------------------------------------------------------------------

export type { DeltaUpdateResult } from '@/lib/delta-update';

const DELTA_JSON_SCHEMA = {
  name: 'meridiano_delta_update',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['hasRealChange', 'whatChangedTodayBanner', 'updatedHeadlineEs', 'updatedDeckEs', 'appendedVerifiedParagraphEs'],
    properties: {
      hasRealChange: { type: 'boolean' },
      whatChangedTodayBanner: { type: ['string', 'null'] },
      updatedHeadlineEs: { type: ['string', 'null'] },
      updatedDeckEs: { type: ['string', 'null'] },
      appendedVerifiedParagraphEs: { type: ['string', 'null'] },
    },
  },
};

export async function synthesizeDeltaUpdate(dossier: DossierSemaform, cluster: SynthesisCluster, pulseHour: string): Promise<DeltaUpdateResult> {
  const { data } = await structured<DeltaUpdateResult>('brief', {
    system: DELTA_UPDATE_SYSTEM_PROMPT,
    user: [
      `[HORA DEL PULSO LIMA]: ${pulseHour}`,
      `[DOSSIER PUBLICADO HOY]: ${JSON.stringify({
        headlineEs: dossier.headlineEs,
        deckSummaryEs: dossier.deckSummaryEs,
        verifiedFactsParagraphsEs: dossier.verifiedFactsParagraphsEs,
        keyFiguresGrid: dossier.keyFiguresGrid,
      })}`,
      `[CABLES NUEVOS]: ${JSON.stringify(clusterPayload(cluster).articles)}`,
    ].join('\n\n'),
    schema: DELTA_JSON_SCHEMA,
    maxTokens: 3000,
  });
  return data;
}

// ---------------------------------------------------------------------------
// «En 1 minuto» (v1.3 / v2.0)
// ---------------------------------------------------------------------------

export interface OneMinuteItem {
  line: string;
  dossierId: string;
}

const ONE_MINUTE_JSON_SCHEMA = {
  name: 'one_minute_brief',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { line: { type: 'string' }, dossierId: { type: 'string' } },
          required: ['line', 'dossierId'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
} as const;

const ONE_MINUTE_SYSTEM_PROMPT = `Eres el editor de cierre de El Meridiano, un diario de Lima.
Escribe «En 1 minuto»: los 5 hechos más importantes del día, uno por línea.
- Cada línea: una sola oración en español de Perú, máximo 22 palabras, con la cifra clave si existe.
- Solo datos que estén en los dossiers dados. Nada de opiniones, adjetivos ni signos de exclamación.
- Orden: de mayor a menor importancia. Mezcla secciones (Perú y Mundo) si los hechos lo justifican.
- Copia el "id" del dossier del que sale cada línea en "dossierId".`;

export function cleanBriefLine(line: string): string {
  return line.trim().replace(/\s+/g, ' ');
}

export async function synthesizeOneMinuteBrief(dossiers: DossierSemaform[]): Promise<OneMinuteItem[]> {
  if (!dossiers.length) return [];
  const ranked = [...dossiers].sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore).slice(0, 15);
  const { data: parsed } = await structured<{ items: OneMinuteItem[] }>('brief', {
    system: ONE_MINUTE_SYSTEM_PROMPT,
    user: JSON.stringify(
      ranked.map((d) => ({
        id: d.id,
        seccion: d.category,
        tema: d.topic,
        magnitud: d.objectiveMagnitudeScore,
        titular: d.headlineEs,
        bajada: d.deckSummaryEs,
        cifras: d.keyFiguresGrid.slice(0, 2),
      })),
    ),
    schema: ONE_MINUTE_JSON_SCHEMA as unknown as { name: string; strict: boolean; schema: Record<string, unknown> },
    maxTokens: 2000,
  });
  const ids = new Set(dossiers.map((d) => d.id));
  return parsed.items
    .filter((i) => ids.has(i.dossierId) && i.line.trim())
    .slice(0, 5)
    .map((i) => ({ dossierId: i.dossierId, line: cleanBriefLine(i.line) }));
}
