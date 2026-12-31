/** Tests de reglas deterministas de la edición (marcadores causa-efecto). npm run test:unit */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DossierSemaform, MarketsSnapshot } from '@/types/meridiano';
import { buildPriceEventDrafts, isRelevantTicker, refreshPills } from '@/lib/edition-rules';

const asset = (symbol: string, category: MarketsSnapshot['assets'][number]['category'], changePercent: number) =>
  ({ symbol, category, changePercent, history: { '1D': [], '1W': [], '1M': [], '1Y': [{ time: '2026-11-13', value: 100 }] } }) as unknown as MarketsSnapshot['assets'][number];

const dossier = (id: string, magnitude: number, tickers: string[], headlineEs = 'El cobre cae y BBVA reporta menos utilidades') =>
  ({ id, objectiveMagnitudeScore: magnitude, headlineEs, deckSummaryEs: '', category: 'ECONOMIA', geography: 'PERU', inlineTickers: tickers.map((t) => ({ tickerSymbol: t })) }) as unknown as DossierSemaform;

describe('buildPriceEventDrafts', () => {
  const markets = { peruvianBigFourBanks: [], assets: [asset('HG=F', 'METALS', -2.1), asset('USD/PEN', 'FX', 0.1), asset('BTC-USD', 'CRYPTO', 4)] } as unknown as MarketsSnapshot;

  it('solo crea marcadores en días de pico con un dossier que mencione el activo', () => {
    const drafts = buildPriceEventDrafts(markets, [dossier('a', 70, ['HG=F', 'USD/PEN']), dossier('b', 90, ['HG=F'])]);
    assert.deepEqual(drafts.map((d) => d.ticker), ['HG=F']); // USD/PEN no pasa el umbral; BTC no tiene dossier
    assert.equal(drafts[0]!.dossierId, 'b'); // se atribuye al de mayor magnitud
    assert.equal(drafts[0]!.eventDate, '2026-11-13'); // alineado con el último punto diario del gráfico
  });

  it('una mención al paso no explica el movimiento: el titular o la bajada deben hablar del activo', () => {
    const passing = dossier('x', 95, ['HG=F'], 'Colombia negocia un préstamo con el FMI');
    assert.equal(buildPriceEventDrafts(markets, [passing]).length, 0);
    assert.equal(buildPriceEventDrafts(markets, [passing, dossier('y', 60, ['HG=F'])])[0]!.dossierId, 'y');
  });

  it('sin dossiers no hay marcadores', () => {
    assert.equal(buildPriceEventDrafts(markets, []).length, 0);
  });

  it('también crea marcadores para los 4 bancos (ERRATA v1.2), con el nemónico BVL', () => {
    const bank = {
      bvlTicker: 'BBVAC1.LM', nyseTicker: 'BBVA', nyseIsParentCompany: true, bvlChangePercent: -3.4,
      history: { '1D': [], '1W': [], '1M': [], '1Y': [{ time: '2026-11-13', value: 2.17 }] },
    };
    const m = { peruvianBigFourBanks: [bank], assets: [] } as unknown as MarketsSnapshot;
    const drafts = buildPriceEventDrafts(m, [dossier('c', 80, ['BBVAC1']), dossier('d', 95, ['BBVA'])]);
    // La matriz (BBVA en NYSE) no cuenta como mención del banco peruano.
    assert.deepEqual(drafts.map((d) => [d.ticker, d.dossierId]), [['BBVAC1', 'c']]);
  });
});

describe('Píldoras financieras', () => {
  const eco = { category: 'ECONOMIA', geography: 'PERU' } as const;

  it('el dólar de otros países no lleva la cotización del sol', () => {
    assert.equal(isRelevantTicker('USD/PEN', { category: 'ECONOMIA', geography: 'MUNDO' }, 'El dólar oficial sube en Buenos Aires'), false);
    assert.equal(isRelevantTicker('USD/PEN', { ...eco, geography: 'AMBOS' }, 'El dólar blue llega a 1.500 pesos'), false);
    assert.equal(isRelevantTicker('USD/PEN', eco, 'El dólar cierra a S/ 3.497'), true);
  });

  it('una medalla de oro no es el precio del oro', () => {
    assert.equal(isRelevantTicker('GC=F', { category: 'DEPORTES', geography: 'PERU' }, 'Ganó la medalla de oro'), false);
  });

  it('muestran el precio vigente, no el de cuando se escribió la nota', () => {
    const markets = { peruvianBigFourBanks: [], assets: [{ symbol: 'HG=F', unit: 'USD/lb', price: 6.093, changePercent: 11.2 }] } as unknown as MarketsSnapshot;
    const old = { mentionText: 'cobre', tickerSymbol: 'HG=F', priceFormatted: '$5.480', changePercent: 0, sparkline30d: [] };
    const [pill] = refreshPills([old], { ...eco, text: 'cobre' }, markets);
    assert.equal(pill!.priceFormatted, '$6.093');
    assert.equal(pill!.changePercent, 11.2);
  });
});
