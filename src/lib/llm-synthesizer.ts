// src/lib/llm-synthesizer.ts — Síntesis Map-Reduce en lotes de 5 clústeres (MD #6 §1–§4).
import crypto from 'crypto';
import OpenAI from 'openai';
import type { DossierSemaform, MarketsSnapshot, SteelmanThesis } from '@/types/meridiano';
import type { ArticleCluster } from '@/lib/news-clusterer';
import { buildInlineTickers } from '@/lib/edition-rules';
import { clockLima } from '@/lib/lima-time';
import { DELTA_UPDATE_SYSTEM_PROMPT, DOSSIER_BATCH_JSON_SCHEMA, MASTER_EDITION_SYSTEM_PROMPT } from '@/lib/llm-prompts';

export interface SynthesisCluster extends ArticleCluster {
  /** Foto periodística ya validada (>15 KB, no genérica) por `validateRealPressPhoto`. */
  photo?: { url: string; outletName: string };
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

/** Forma exacta de cada dossier que devuelve `DOSSIER_BATCH_JSON_SCHEMA`. */
interface LlmThesis {
  thesisTitle: string;
  coreArgumentEs: string;
  empiricalBackingData: string;
  referenceSchoolOrSource: string;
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
  sourceMatrix: DossierSemaform['sourceMatrix'];
  counterweightType: DossierSemaform['counterweightType'];
  steelmanDebate: { thesisA: LlmThesis; thesisB: LlmThesis; ideologicalAxisTag: NonNullable<DossierSemaform['steelmanDebate']>['ideologicalAxisTag'] } | null;
  historicalPrecedent: DossierSemaform['historicalPrecedent'] | null;
  congressionalVote: { billNumber: string; legalStage: 1 | 2 | 3 | 4; legalStageLabel: string; totalYes: number; totalNo: number; totalAbstain: number } | null;
  tags: string[];
  temporalHorizon: number;
}

export function isLlmConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

let client: OpenAI | null = null;
function openai(): OpenAI {
  if (!process.env.OPENAI_API_KEY) throw new Error('Falta OPENAI_API_KEY');
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

const MODEL = () => process.env.OPENAI_CHEAP_MODEL || 'gpt-6-luna';
/** Los modelos de razonamiento (gpt-5+, gpt-6) solo aceptan la temperatura por defecto. */
export const samplingFor = (model: string, temperature: number) => (/^gpt-4/.test(model) ? { temperature } : { reasoning_effort: 'low' as const });

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

function clusterPayload(cluster: SynthesisCluster) {
  return {
    clusterHash: cluster.clusterHash,
    defaultCategory: cluster.primaryCategory,
    defaultGeography: cluster.primaryGeo,
    articles: cluster.articles.map((a) => ({
      outletName: a.outletName,
      logoSlug: a.logoSlug,
      url: a.url,
      publishedAtLima: clockLima(new Date(a.publishedAt)),
      originalLanguage: a.lang,
      isPaywall: a.isPaywall,
      originalHeadline: a.title,
      originalLeadParagraph: a.leadParagraphs.slice(0, 1400),
    })),
  };
}

function toThesis(t: LlmThesis, axisPole: -1 | 1): SteelmanThesis {
  return { ...t, axisPole };
}

/** Fase Reduce (ERRATA v1.1): lo que decide el código, no el modelo. */
function postProcess(raw: LlmDossier, cluster: SynthesisCluster, ctx: SynthesisContext): DossierSemaform {
  const articlesByOutlet = new Map(cluster.articles.map((a) => [a.outletName, a]));
  const sourceMatrix = raw.sourceMatrix.map((s) => {
    // Los metadatos verificables (URL, logo, idioma, muro de pago, hora) vienen del recolector.
    const a = articlesByOutlet.get(s.outletName) ?? cluster.articles.find((x) => x.url === s.url);
    return a
      ? {
          ...s,
          outletName: a.outletName,
          logoSlug: a.logoSlug,
          url: a.url,
          originalHeadline: a.title,
          publishedAtLima: clockLima(new Date(a.publishedAt)),
          isPaywall: a.isPaywall,
          originalLanguage: a.lang,
        }
      : s;
  });
  const knownUrls = new Set(cluster.articles.map((a) => a.url));
  const verifiedSources = sourceMatrix.filter((s) => knownUrls.has(s.url));

  const keyFiguresGrid = raw.keyFiguresGrid.slice(0, 3);
  const quotes = raw.quotes.map((q) => ({ ...q, quoteOriginalEn: q.quoteOriginalEn ?? undefined }));
  const fallbackHighlight = keyFiguresGrid[0]
    ? { bigNumberOrQuote: keyFiguresGrid[0].value, subLabel: keyFiguresGrid[0].label }
    : quotes[0]
      ? { bigNumberOrQuote: `“${quotes[0].quoteEs}”`, subLabel: `${quotes[0].speakerName}, ${quotes[0].speakerRole}` }
      : { bigNumberOrQuote: raw.headlineEs, subLabel: cluster.articles[0]?.outletName ?? '' };

  const bodyText = [raw.deckSummaryEs, ...raw.verifiedFactsParagraphsEs].join(' ');

  return {
    id: crypto.randomUUID(),
    editionDate: ctx.editionDate,
    pulseHour: ctx.pulseHour,
    semanticHash: cluster.clusterHash,
    isIntradayUpdate: false,
    informationDensityScore: Math.round(clamp(raw.informationDensityScore, 1, 10)),
    category: raw.category,
    geography: raw.geography,
    objectiveMagnitudeScore: Math.round(clamp(raw.objectiveMagnitudeScore, 1, 100)),
    isLeadStory: false,
    macroThreadSlug: raw.macroThreadSlug,
    headlineEs: raw.headlineEs,
    headlineOriginalEn: raw.headlineOriginalEn ?? undefined,
    headlineFormat: raw.headlineFormat,
    deckSummaryEs: raw.deckSummaryEs,
    verifiedFactsParagraphsEs: raw.verifiedFactsParagraphsEs,
    verifiedFactsParagraphsEn: raw.verifiedFactsParagraphsEn ?? undefined,
    inlineTickers: buildInlineTickers(bodyText, ctx.markets),
    keyFiguresGrid,
    quotes,
    sourceMatrix: verifiedSources.length ? verifiedSources : sourceMatrix,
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
          captionEs: raw.headlineEs,
          photoCreditAgency: `Foto: ${cluster.photo.outletName}`,
        }
      : {
          assetType: 'PURE_TYPOGRAPHIC_FALLBACK',
          captionEs: raw.headlineEs,
          photoCreditAgency: '',
          fallbackHighlightMetric: fallbackHighlight,
        },
    tags: raw.tags,
    temporalHorizon: clamp(raw.temporalHorizon, -1, 1),
  };
}

async function synthesizeBatchWithOpenAI(batch: SynthesisCluster[], ctx: SynthesisContext): Promise<DossierSemaform[]> {
  const completion = await openai().chat.completions.create({
    model: MODEL(),
    ...samplingFor(MODEL(), 0.2),
    max_completion_tokens: 32_000,
    response_format: { type: 'json_schema', json_schema: DOSSIER_BATCH_JSON_SCHEMA },
    messages: [
      { role: 'system', content: MASTER_EDITION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          `Devuelve EXACTAMENTE un dossier por clúster, en el mismo orden, y copia el "clusterHash" de cada clúster en "semanticHash".`,
          `[CONTEXTO DE MERCADO HOY]: ${ctx.marketContextSummary}`,
          `[HEMEROTECA DE VOCEROS]: ${JSON.stringify(ctx.hemerotecaSnippets.slice(0, 40))}`,
          `[HASHES DE AYER (no repetir sin hecho nuevo)]: ${JSON.stringify(ctx.yesterdayHashes.slice(0, 60))}`,
          `[CLÚSTERES]: ${JSON.stringify(batch.map(clusterPayload))}`,
        ].join('\n\n'),
      },
    ],
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new Error('OpenAI devolvió una respuesta vacía');
  const parsed = JSON.parse(content) as { dossiers: LlmDossier[] };
  return parsed.dossiers.map((raw, i) => {
    const cluster = batch.find((c) => c.clusterHash === raw.semanticHash) ?? batch[i];
    if (!cluster) throw new Error('OpenAI devolvió más dossiers que clústeres');
    return postProcess(raw, cluster, ctx);
  });
}

export async function synthesizeAllClustersInBatches(
  clusters: SynthesisCluster[],
  ctx: SynthesisContext,
  onBatchError: (batchIndex: number, err: unknown) => void,
): Promise<DossierSemaform[]> {
  const BATCH_SIZE = 5;
  const batches: SynthesisCluster[][] = [];

  for (let i = 0; i < Math.min(clusters.length, 30); i += BATCH_SIZE) {
    batches.push(clusters.slice(i, i + BATCH_SIZE));
  }

  // Ejecución concurrente; un lote caído no tumba a los demás (Regla de Resiliencia, MD #5).
  const batchResults = await Promise.allSettled(batches.map((batch) => synthesizeBatchWithOpenAI(batch, ctx)));
  return batchResults.flatMap((r, i) => {
    if (r.status === 'fulfilled') return r.value;
    onBatchError(i, r.reason);
    return [];
  });
}

// ---------------------------------------------------------------------------
// Pulso Delta (MD #6 §4)
// ---------------------------------------------------------------------------

export interface DeltaUpdateResult {
  hasRealChange: boolean;
  whatChangedTodayBanner: string | null;
  updatedHeadlineEs: string | null;
  appendedVerifiedParagraphEs: string | null;
}

const DELTA_JSON_SCHEMA = {
  name: 'meridiano_delta_update',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['hasRealChange', 'whatChangedTodayBanner', 'updatedHeadlineEs', 'appendedVerifiedParagraphEs'],
    properties: {
      hasRealChange: { type: 'boolean' },
      whatChangedTodayBanner: { type: ['string', 'null'] },
      updatedHeadlineEs: { type: ['string', 'null'] },
      appendedVerifiedParagraphEs: { type: ['string', 'null'] },
    },
  },
};

export async function synthesizeDeltaUpdate(dossier: DossierSemaform, cluster: SynthesisCluster, pulseHour: string): Promise<DeltaUpdateResult> {
  const completion = await openai().chat.completions.create({
    model: MODEL(),
    ...samplingFor(MODEL(), 0.1),
    max_completion_tokens: 4000,
    response_format: { type: 'json_schema', json_schema: DELTA_JSON_SCHEMA },
    messages: [
      { role: 'system', content: DELTA_UPDATE_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          `[HORA DEL PULSO]: ${pulseHour}`,
          `[DOSSIER PUBLICADO HOY]: ${JSON.stringify({
            headlineEs: dossier.headlineEs,
            deckSummaryEs: dossier.deckSummaryEs,
            verifiedFactsParagraphsEs: dossier.verifiedFactsParagraphsEs,
            keyFiguresGrid: dossier.keyFiguresGrid,
          })}`,
          `[CABLES DE LAS ÚLTIMAS 2 HORAS]: ${JSON.stringify(clusterPayload(cluster).articles)}`,
        ].join('\n\n'),
      },
    ],
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new Error('OpenAI devolvió una respuesta vacía');
  return JSON.parse(content) as DeltaUpdateResult;
}
