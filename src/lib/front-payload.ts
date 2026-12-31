/**
 * Aligera lo que viaja al navegador con la portada. La base guarda un año de cierres diarios por activo y
 * el párrafo original de cada fuente; la portada pesaba 1,5 MB y casi todo era eso.
 */
import type { DossierSemaform, HistoricalDataPoint, MarketsSnapshot, PriceCauseEventMarker } from '@/types/meridiano';
import { refreshPills } from '@/lib/edition-rules';

const RECENT_POINTS = 22;
const YEAR_STEP = 5;

/** Un cierre por semana para lo antiguo y todos los del último mes. Son cierres reales: no se promedia ni se interpola. */
export function thinYear(points: HistoricalDataPoint[], markers: PriceCauseEventMarker[] = []): HistoricalDataPoint[] {
  const cut = points.length - RECENT_POINTS;
  if (cut <= YEAR_STEP) return points;
  const marked = new Set(markers.map((m) => m.date));
  return points.filter((p, i) => i === 0 || i >= cut || (cut - i) % YEAR_STEP === 0 || marked.has(p.time));
}

export function slimMarkets(markets: MarketsSnapshot): MarketsSnapshot {
  return {
    ...markets,
    assets: markets.assets.map((a) => ({ ...a, history: { ...a.history, '1Y': thinYear(a.history['1Y'], a.eventMarkers) } })),
    peruvianBigFourBanks: markets.peruvianBigFourBanks.map((b) => ({
      ...b,
      history: { ...b.history, '1Y': thinYear(b.history['1Y'], b.eventMarkers) },
    })),
  };
}

/** Las breves viajan sin el párrafo original de cada fuente; se pide al abrir la nota (`needsSourceDetail`). */
function slimBrief(d: DossierSemaform): DossierSemaform {
  return { ...d, sourceMatrix: d.sourceMatrix.map((s) => ({ ...s, originalLeadParagraph: '' })) };
}

export function buildFrontPayload(dossiers: DossierSemaform[], markets: MarketsSnapshot): { dossiers: DossierSemaform[]; markets: MarketsSnapshot } {
  return {
    markets: slimMarkets(markets),
    dossiers: dossiers.map((d) => {
      const text = [d.headlineEs, d.deckSummaryEs, ...d.verifiedFactsParagraphsEs].join(' ');
      const fresh = { ...d, inlineTickers: refreshPills(d.inlineTickers, { category: d.category, geography: d.geography, text }, markets) };
      return d.storyTier === 'C' ? slimBrief(fresh) : fresh;
    }),
  };
}
