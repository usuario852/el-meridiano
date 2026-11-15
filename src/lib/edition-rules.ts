/**
 * Reglas deterministas de la edición: selección de clústeres para la síntesis, lead único,
 * Modo de Elasticidad (MD #1 §2.2) y Píldoras Financieras Vivas (MD #3 §2.1).
 */
import type { DossierSemaform, ElasticityMode, InlineTickerPill, MarketsSnapshot } from '@/types/meridiano';
import { distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { isWeekendLima } from '@/lib/lima-time';

/**
 * MD #5 §4 busca dossiers de 2 a 6 fuentes reales. `clusterRawArticles` (literal de la spec) ordena
 * por suma de pesos por ARTÍCULO, lo que deja arriba a un solo medio con varias notas SEO del mismo
 * tema. Para elegir qué entra a la síntesis se ordena primero por medios distintos y luego por peso.
 */
export function rankClustersForSynthesis(clusters: ArticleCluster[], max = 30): ArticleCluster[] {
  const weight = (c: ArticleCluster) => c.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0);
  return [...clusters]
    .sort((a, b) => distinctOutlets(b) - distinctOutlets(a) || weight(b) - weight(a))
    .slice(0, max);
}

/** Lead único = mayor magnitud objetiva (ERRATA v1.1: se ignora el `isLeadStory` de cada lote). */
export function assignLeadStory(dossiers: DossierSemaform[]): DossierSemaform[] {
  if (!dossiers.length) return dossiers;
  const lead = dossiers.reduce((best, d) => (d.objectiveMagnitudeScore > best.objectiveMagnitudeScore ? d : best));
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
