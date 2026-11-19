// src/lib/llm-synthesizer.ts — Síntesis Map-Reduce en lotes de 5 clústeres (MD #6 §1–§4).
import crypto from 'crypto';
import type { DossierSemaform, MarketsSnapshot, SteelmanThesis } from '@/types/meridiano';
import type { ArticleCluster } from '@/lib/news-clusterer';
import { buildInlineTickers } from '@/lib/edition-rules';
import { clockLima } from '@/lib/lima-time';
import { settleWithConcurrency } from '@/lib/net';
import { isAnyLlmConfigured, structured, type LlmTask } from '@/lib/llm-router';
import { DELTA_UPDATE_SYSTEM_PROMPT, DOSSIER_BATCH_JSON_SCHEMA, MASTER_EDITION_SYSTEM_PROMPT } from '@/lib/llm-prompts';

export interface SynthesisCluster extends ArticleCluster {
  /** Foto periodística ya validada (>15 KB, no genérica) por `validateRealPressPhoto`. */
  photo?: { url: string; outletName: string };
  /** v1.5: profundidad de la nota (A principal, B media, C breve); decide extensión y modelo. */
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
  // v1.5
  topic: NonNullable<DossierSemaform['topic']>;
  keyFactsEs: string[];
  team: string | null;
}

/** v1.5: basta con cualquiera de los tres proveedores (OpenAI, Gemini o Groq). */
export function isLlmConfigured(): boolean {
  return isAnyLlmConfigured();
}

/** v1.3: el modelo nano; desde la v1.5 es el respaldo de las cadenas de llm-router.ts. */
export const NANO_MODEL = () => process.env.OPENAI_NANO_MODEL || 'gpt-5.4-nano';
/** Los modelos de razonamiento (gpt-5+, gpt-6) solo aceptan la temperatura por defecto. */
export const samplingFor = (model: string, temperature: number) => (/^gpt-4/.test(model) ? { temperature } : { reasoning_effort: 'low' as const });

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

function clusterPayload(cluster: SynthesisCluster) {
  return {
    clusterHash: cluster.clusterHash,
    storyTier: cluster.storyTier ?? 'B',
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
function postProcess(raw: LlmDossier, cluster: SynthesisCluster, ctx: SynthesisContext, writtenByModel: string): DossierSemaform {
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
  const times = cluster.articles.map((a) => Date.parse(a.publishedAt)).filter((t) => Number.isFinite(t) && t <= Date.now() + 3_600_000);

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
    // v1.5: la hora del hecho la decide el código (la publicación más temprana entre las fuentes).
    topic: raw.topic,
    keyFactsEs: (raw.keyFactsEs ?? []).map((f) => f.trim()).filter(Boolean).slice(0, 5),
    team: raw.team || null,
    firstReportedAt: times.length ? new Date(Math.min(...times)).toISOString() : undefined,
    lastSourceAt: times.length ? new Date(Math.max(...times)).toISOString() : undefined,
    storyTier: cluster.storyTier ?? 'B',
    writtenByModel,
  };
}

async function synthesizeBatch(batch: SynthesisCluster[], ctx: SynthesisContext, task: LlmTask, log?: (msg: string) => void): Promise<DossierSemaform[]> {
  const { data, model } = await structured<{ dossiers: LlmDossier[] }>(
    task,
    {
      system: MASTER_EDITION_SYSTEM_PROMPT,
      user: [
        `Devuelve EXACTAMENTE un dossier por clúster, en el mismo orden, y copia el "clusterHash" de cada clúster en "semanticHash". Respeta el "storyTier" de cada clúster.`,
        `[CONTEXTO DE MERCADO HOY]: ${ctx.marketContextSummary}`,
        `[HEMEROTECA DE VOCEROS]: ${JSON.stringify(ctx.hemerotecaSnippets.slice(0, 40))}`,
        `[HASHES DE AYER (no repetir sin hecho nuevo)]: ${JSON.stringify(ctx.yesterdayHashes.slice(0, 60))}`,
        `[CLÚSTERES]: ${JSON.stringify(batch.map(clusterPayload))}`,
      ].join('\n\n'),
      schema: DOSSIER_BATCH_JSON_SCHEMA as unknown as { name: string; strict: boolean; schema: Record<string, unknown> },
      maxTokens: task === 'lead' ? 32_000 : 24_000,
    },
    (d) => (Array.isArray(d?.dossiers) && d.dossiers.length >= Math.min(batch.length, 1) ? null : 'sin dossiers en la respuesta'),
    log,
  );
  return data.dossiers.flatMap((raw, i) => {
    const cluster = batch.find((c) => c.clusterHash === raw.semanticHash) ?? batch[i];
    return cluster ? [postProcess(raw, cluster, ctx, model)] : [];
  });
}

/** v1.5: cuántas notas de cada profundidad. Las primeras del ranking son las principales. */
export const TIER_QUOTAS = { A: 15, B: 40 } as const;
export const MAX_SYNTHESIZED = 100;

export function assignStoryTiers<T extends SynthesisCluster>(clusters: T[]): T[] {
  return clusters.slice(0, MAX_SYNTHESIZED).map((c, i) => ({ ...c, storyTier: i < TIER_QUOTAS.A ? 'A' : i < TIER_QUOTAS.A + TIER_QUOTAS.B ? 'B' : 'C' }));
}

export async function synthesizeAllClustersInBatches(
  clusters: SynthesisCluster[],
  ctx: SynthesisContext,
  onBatchError: (batchIndex: number, err: unknown) => void,
  log?: (msg: string) => void,
): Promise<DossierSemaform[]> {
  const tiered = assignStoryTiers(clusters);
  const lead = tiered.filter((c) => c.storyTier === 'A');
  const rest = tiered.filter((c) => c.storyTier !== 'A');
  const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

  // Notas principales con Luna (lotes de 5); medias y breves con Gemini/Groq (lotes de 4, que
  // caben en las cuotas gratuitas). Un lote caído no tumba a los demás (Regla de Resiliencia, MD #5).
  const leadBatches = chunk(lead, 5);
  const bodyBatches = chunk(rest, 4);
  const [leadResults, bodyResults] = await Promise.all([
    settleWithConcurrency(leadBatches, 3, (b) => synthesizeBatch(b, ctx, 'lead', log)),
    settleWithConcurrency(bodyBatches, 3, (b) => synthesizeBatch(b, ctx, 'body', log)),
  ]);
  const all = [...leadResults, ...bodyResults];
  return all.flatMap((r, i) => {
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
  const { data } = await structured<DeltaUpdateResult>('brief', {
    system: DELTA_UPDATE_SYSTEM_PROMPT,
    user: [
      `[HORA DEL PULSO]: ${pulseHour}`,
      `[DOSSIER PUBLICADO HOY]: ${JSON.stringify({
        headlineEs: dossier.headlineEs,
        deckSummaryEs: dossier.deckSummaryEs,
        verifiedFactsParagraphsEs: dossier.verifiedFactsParagraphsEs,
        keyFiguresGrid: dossier.keyFiguresGrid,
      })}`,
      `[CABLES DE LAS ÚLTIMAS 2 HORAS]: ${JSON.stringify(clusterPayload(cluster).articles)}`,
    ].join('\n\n'),
    schema: DELTA_JSON_SCHEMA,
    maxTokens: 4000,
  });
  return data;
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
  const { data: parsed } = await structured<{ items: OneMinuteItem[] }>('brief', {
    system: ONE_MINUTE_SYSTEM_PROMPT,
    user: JSON.stringify(
      ranked.map((d) => ({ id: d.id, seccion: d.category, tema: d.topic, magnitud: d.objectiveMagnitudeScore, titular: d.headlineEs, bajada: d.deckSummaryEs, cifras: d.keyFiguresGrid.slice(0, 2) })),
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
