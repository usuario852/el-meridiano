/** Tests de reglas deterministas de la edición (marcadores causa-efecto). npm run test:unit */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DossierSemaform, MarketsSnapshot } from '@/types/meridiano';
import { buildPriceEventDrafts } from '@/lib/edition-rules';

const asset = (symbol: string, category: MarketsSnapshot['assets'][number]['category'], changePercent: number) =>
  ({ symbol, category, changePercent, history: { '1D': [], '1W': [], '1M': [], '1Y': [{ time: '2026-11-13', value: 100 }] } }) as unknown as MarketsSnapshot['assets'][number];

const dossier = (id: string, magnitude: number, tickers: string[]) =>
  ({ id, objectiveMagnitudeScore: magnitude, headlineEs: `Titular ${id}`, inlineTickers: tickers.map((t) => ({ tickerSymbol: t })) }) as unknown as DossierSemaform;

describe('buildPriceEventDrafts', () => {
  const markets = { assets: [asset('HG=F', 'METALS', -2.1), asset('USD/PEN', 'FX', 0.1), asset('BTC-USD', 'CRYPTO', 4)] } as MarketsSnapshot;

  it('solo crea marcadores en días de pico con un dossier que mencione el activo', () => {
    const drafts = buildPriceEventDrafts(markets, [dossier('a', 70, ['HG=F', 'USD/PEN']), dossier('b', 90, ['HG=F'])]);
    assert.deepEqual(drafts.map((d) => d.ticker), ['HG=F']); // USD/PEN no pasa el umbral; BTC no tiene dossier
    assert.equal(drafts[0]!.dossierId, 'b'); // se atribuye al de mayor magnitud
    assert.equal(drafts[0]!.eventDate, '2026-11-13'); // alineado con el último punto diario del gráfico
  });

  it('sin dossiers no hay marcadores', () => {
    assert.equal(buildPriceEventDrafts(markets, []).length, 0);
  });
});
