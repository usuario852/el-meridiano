// src/lib/llm-synthesizer.ts — Síntesis Map-Reduce en lotes de 5 clústeres (MD #6 §1–§4).
import crypto from 'crypto';
import OpenAI from 'openai';
import type { DossierSemaform, MarketsSnapshot, SteelmanThesis } from '@/types/meridiano';
import type { ArticleCluster } from '@/lib/news-clusterer';
import { buildInlineTickers } from '@/lib/edition-rules';
import { clockLima } from '@/lib/lima-time';
import { settleWithConcurrency } from '@/lib/net';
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
/** v1.3: el modelo nano asiste (pulso cada 2 h, resumen «En 1 minuto»); Luna escribe la edición. */
export const NANO_MODEL = () => process.env.OPENAI_NANO_MODEL || 'gpt-5.4-nano';
/** Los modelos de razonamiento (gpt-5+, gpt-6) solo aceptan la temperatura por defecto. */
export const samplingFor = (model: string, temperature: number) => (/^gpt-4/.test(model) ? { temperature } : { reasoning_effort: 'low' as const });

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

function clusterPayload(cluster: SynthesisCluster) {
  return {
    clusterHash: cluster.clusterHash,
    defaultCategory: cluster.primaryCategory,
    defaultGeography: cluster.primaryGeo,
    // v1.4: los 3 artículos de mayor peso van con su texto íntegro (hasta 6,000 caracteres); el resto, con su entrada.
    articles: [...cluster.articles].sort((a, b) => b.priorityWeight - a.priorityWeight).map((a, i) => ({
      outletName: a.outletName,
      logoSlug: a.logoSlug,
      url: a.url,
      publishedAtLima: clockLima(new Date(a.publishedAt)),
      originalLanguage: a.lang,
      isPaywall: a.isPaywall,
      originalHeadline: a.title,
      originalLeadParagraph: a.leadParagraphs.slice(0, i < 3 ? 6000 : 700),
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

  for (let i = 0; i < Math.min(clusters.length, 85); i += BATCH_SIZE) {
    batches.push(clusters.slice(i, i + BATCH_SIZE));
  }

  // Concurrencia limitada (6 lotes a la vez) para no chocar con el límite de OpenAI con 17 lotes;
  // un lote caído no tumba a los demás (Regla de Resiliencia, MD #5).
  const batchResults = await settleWithConcurrency(batches, 6, (batch) => synthesizeBatchWithOpenAI(batch, ctx));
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
    model: NANO_MODEL(),
    ...samplingFor(NANO_MODEL(), 0.1),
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

// ---------------------------------------------------------------------------
// «En 1 minuto» (v1.3): los 5 hechos del día en una línea cada uno, escritos por el modelo nano.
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
- Orden: de mayor a menor importancia. Mezcla secciones si los hechos lo justifican.
- Copia el "id" del dossier del que sale cada línea en "dossierId".`;

/** Normaliza espacios de una línea del resumen sin tocar las letras. */
export function cleanBriefLine(line: string): string {
  return line.trim().replace(/\s+/g, ' ');
}

/** Devuelve hasta 5 líneas; ante cualquier error devuelve [] y la portada simplemente no muestra el bloque. */
export async function synthesizeOneMinuteBrief(dossiers: DossierSemaform[]): Promise<OneMinuteItem[]> {
  if (!dossiers.length) return [];
  const ranked = [...dossiers].sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore).slice(0, 12);
  const completion = await openai().chat.completions.create({
    model: NANO_MODEL(),
    ...samplingFor(NANO_MODEL(), 0.2),
    max_completion_tokens: 2000,
    response_format: { type: 'json_schema', json_schema: ONE_MINUTE_JSON_SCHEMA },
    messages: [
      { role: 'system', content: ONE_MINUTE_SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify(
          ranked.map((d) => ({ id: d.id, seccion: d.category, magnitud: d.objectiveMagnitudeScore, titular: d.headlineEs, bajada: d.deckSummaryEs, cifras: d.keyFiguresGrid.slice(0, 2) })),
        ),
      },
    ],
  });
  const raw = completion.choices[0]?.message.content;
  if (!raw) return [];
  const ids = new Set(dossiers.map((d) => d.id));
  const parsed = JSON.parse(raw) as { items: OneMinuteItem[] };
  return parsed.items
    .filter((i) => ids.has(i.dossierId) && i.line.trim())
    .slice(0, 5)
    .map((i) => ({ dossierId: i.dossierId, line: cleanBriefLine(i.line) }));
}
