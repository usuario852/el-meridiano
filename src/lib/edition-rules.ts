/**
 * Reglas deterministas de la edición: selección de clústeres para la síntesis, lead único,
 * Modo de Elasticidad (MD #1 §2.2) y Píldoras Financieras Vivas (MD #3 §2.1).
 */
import type { DossierSemaform, ElasticityMode, InlineTickerPill, MarketsSnapshot } from '@/types/meridiano';
import { distinctMediaGroups, distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { isWeekendLima } from '@/lib/lima-time';

/** Slug estable y legible para la URL canónica `/noticia/[slug]` (termina con 8 hex del UUID). */
export function dossierSlug(headlineEs: string, id: string): string {
  const base = headlineEs
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/, '');
  const shortId = id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
  return `${base || 'nota'}-${shortId}`;
}

/**
 * MD #5 §4 busca dossiers de 2 a 6 fuentes reales. Ordena por grupos editoriales independientes,
 * medios distintos y puntaje editorial/peso acumulado.
 */
export function rankClustersForSynthesis(clusters: ArticleCluster[], max = 30): ArticleCluster[] {
  const weight = (c: ArticleCluster) => c.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0);
  return [...clusters]
    .sort((a, b) => (b.editorialScore ?? 0) - (a.editorialScore ?? 0) || distinctMediaGroups(b) - distinctMediaGroups(a) || distinctOutlets(b) - distinctOutlets(a) || weight(b) - weight(a))
    .slice(0, max);
}

/**
 * v2.0: la gran portada sale de hechos confirmados por 2+ medios Y recientes (≤ 26 h) si los hay,
 * para que una nota vieja de ayer nunca desplace las noticias principales de hoy.
 */
export function leadCandidates<T extends Pick<DossierSemaform, 'sourceMatrix' | 'firstReportedAt'>>(dossiers: T[], nowMs = Date.now()): T[] {
  const confirmed = dossiers.filter((d) => new Set((d.sourceMatrix ?? []).map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size >= 2);
  const pool = confirmed.length ? confirmed : dossiers;
  const fresh = pool.filter((d) => {
    const t = d.firstReportedAt ? Date.parse(d.firstReportedAt) : NaN;
    return !Number.isFinite(t) || nowMs - t <= 26 * 3_600_000;
  });
  return fresh.length ? fresh : pool;
}

export function assignLeadStory(dossiers: DossierSemaform[]): DossierSemaform[] {
  if (!dossiers.length) return dossiers;
  const lead = leadCandidates(dossiers).reduce((best, d) => (d.objectiveMagnitudeScore > best.objectiveMagnitudeScore ? d : best));
  return dossiers.map((d) => ({ ...d, isLeadStory: d.id === lead.id }));
}

/**
 * MEGA_DOSSIER_OVERRIDE: `importance_score >= 94` y más de 6 fuentes convergentes (MD #1 §2.2).
 * Si no, fin de semana en Lima → WEEKEND_EDITION; si no, STANDARD_WEEKDAY.
 */
export function computeElasticityMode(dossiers: DossierSemaform[], now = new Date()): ElasticityMode {
  const crisis = dossiers.some((d) => d.objectiveMagnitudeScore >= 94 && new Set(d.sourceMatrix.map((s) => s.outletName)).size > 6);
  if (crisis) return 'MEGA_DOSSIER_OVERRIDE';
  return isWeekendLima(now) ? 'WEEKEND_EDITION' : 'STANDARD_WEEKDAY';
}

export function markMegaDossiers(dossiers: DossierSemaform[]): DossierSemaform[] {
  return dossiers.map((d) => ({
    ...d,
    isMegaDossierCrisis: d.objectiveMagnitudeScore >= 94 && new Set(d.sourceMatrix.map((s) => s.outletName)).size > 6,
  }));
}

// ---------------------------------------------------------------------------
// Marcadores Causa-Efecto (MD #3 §4.1): "días de pico" en que una noticia del día movió un activo.
// ---------------------------------------------------------------------------

/** Variación diaria mínima (en %) para considerar un día de pico, según la volatilidad de cada clase. */
export const PEAK_MOVE_THRESHOLD: Record<MarketsSnapshot['assets'][number]['category'], number> = {
  FX: 0.4,
  INDEX_PERU: 1,
  INDEX_US: 1,
  BONDS_MACRO: 2,
  METALS: 1.5,
  ENERGY: 2,
  AGRI: 2,
  CRYPTO: 3,
};

export interface PriceEventDraft {
  ticker: string;
  eventDate: string;
  price: number;
  changePercent: number;
  dossierId: string;
  headlineShort: string;
}

/**
 * Un marcador se crea solo si (1) el activo superó su umbral de variación diaria y (2) un dossier de la
 * edición lo menciona (Píldora Viva). Se atribuye al dossier de mayor magnitud que lo menciona.
 */
/** Umbral diario para las acciones de los 4 bancos (no figura en la spec por clase; se usa el de energía). */
export const BANK_PEAK_MOVE_THRESHOLD = 2;

export function buildPriceEventDrafts(markets: MarketsSnapshot, dossiers: DossierSemaform[]): PriceEventDraft[] {
  const drafts: PriceEventDraft[] = [];
  const causeFor = (tickers: string[]) =>
    dossiers
      .filter((d) => d.inlineTickers.some((t) => tickers.includes(t.tickerSymbol)))
      .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)[0];
  // ERRATA v1.2: vale también para los 4 bancos (sobre la serie BVL que grafica la terminal).
  for (const bank of markets.peruvianBigFourBanks) {
    if (Math.abs(bank.bvlChangePercent) < BANK_PEAK_MOVE_THRESHOLD) continue;
    const last = bank.history['1Y'].at(-1);
    const nemonico = bank.bvlTicker.replace(/.LM$/, '');
    const cause = causeFor([nemonico, ...(bank.nyseTicker && !bank.nyseIsParentCompany ? [bank.nyseTicker] : [])]);
    if (!last || !cause) continue;
    drafts.push({
      ticker: nemonico,
      eventDate: last.time,
      price: last.value,
      changePercent: bank.bvlChangePercent,
      dossierId: cause.id,
      headlineShort: cause.headlineEs.length > 90 ? `${cause.headlineEs.slice(0, 87)}…` : cause.headlineEs,
    });
  }
  for (const asset of markets.assets) {
    if (Math.abs(asset.changePercent) < PEAK_MOVE_THRESHOLD[asset.category]) continue;
    const last = asset.history['1Y'].at(-1);
    if (!last) continue;
    const cause = dossiers
      .filter((d) => d.inlineTickers.some((t) => t.tickerSymbol === asset.symbol))
      .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)[0];
    if (!cause) continue;
    drafts.push({
      ticker: asset.symbol,
      eventDate: last.time,
      price: last.value,
      changePercent: asset.changePercent,
      dossierId: cause.id,
      headlineShort: cause.headlineEs.length > 90 ? `${cause.headlineEs.slice(0, 87)}…` : cause.headlineEs,
    });
  }
  return drafts;
}

// ---------------------------------------------------------------------------
// Píldoras Financieras Vivas: se calculan en código con datos del snapshot, nunca con el LLM.
// ---------------------------------------------------------------------------

const TICKER_MENTIONS: Array<{ symbol: string; patterns: RegExp }> = [
  { symbol: 'BAP', patterns: /\b(Credicorp|BCP|Banco de Cr[eé]dito)\b/i },
  { symbol: 'BBVAC1.LM', patterns: /\bBBVA\b/ },
  { symbol: 'IFS', patterns: /\b(Interbank|Intercorp Financial)\b/i },
  { symbol: 'SCOTIAC1.LM', patterns: /\bScotiabank\b/i },
  { symbol: 'HG=F', patterns: /\b(cobre|copper)\b/i },
  { symbol: 'GC=F', patterns: /\b(oro|gold)\b/i },
  { symbol: 'CL=F', patterns: /\b(petr[oó]leo|crudo|WTI|oil)\b/i },
  { symbol: 'USD/PEN', patterns: /\b(d[oó]lar|tipo de cambio|BCRP)\b/i },
  { symbol: '^GSPC', patterns: /\b(S&P 500|S&P500|Wall Street)\b/i },
  { symbol: 'BTC-USD', patterns: /\b(bitcoin|BTC)\b/i },
];

function formatPrice(value: number, unit: string): string {
  const digits = value >= 1000 ? 0 : value >= 10 ? 2 : 3;
  const n = value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (unit === 'S/') return `S/ ${n}`;
  if (unit === 'pts') return n;
  if (unit === '%') return `${n}%`;
  return `$${n}`;
}

export function buildInlineTickers(text: string, markets: MarketsSnapshot): InlineTickerPill[] {
  const pills: InlineTickerPill[] = [];
  for (const { symbol, patterns } of TICKER_MENTIONS) {
    const match = patterns.exec(text);
    if (!match) continue;
    const bank = markets.peruvianBigFourBanks.find((b) => b.nyseTicker === symbol || b.bvlTicker === symbol);
    if (bank) {
      const useNyse = symbol === bank.nyseTicker && bank.nysePriceUsd != null && !bank.nyseIsParentCompany;
      pills.push({
        mentionText: match[0],
        tickerSymbol: useNyse ? bank.nyseTicker! : bank.bvlTicker.replace(/\.LM$/, ''),
        priceFormatted: useNyse ? `$${bank.nysePriceUsd!.toFixed(2)}` : `S/ ${bank.bvlPricePen.toFixed(2)}`,
        changePercent: useNyse ? (bank.nyseChangePercent ?? 0) : bank.bvlChangePercent,
        sparkline30d: bank.history['1M'].map((p) => p.value),
      });
      continue;
    }
    const asset = markets.assets.find((a) => a.symbol === symbol);
    if (!asset) continue;
    pills.push({
      mentionText: match[0],
      tickerSymbol: asset.symbol,
      priceFormatted: formatPrice(asset.price, asset.unit),
      changePercent: asset.changePercent,
      sparkline30d: asset.history['1M'].map((p) => p.value),
    });
  }
  return pills;
}
