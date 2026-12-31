import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { DossierSemaform } from '@/types/meridiano';
import { applyDeltaUpdate, leadingSentences, type DeltaUpdateResult } from '@/lib/delta-update';

const base = {
  id: '1',
  headlineEs: 'Dólar sube a S/ 3.504 en la apertura',
  deckSummaryEs: 'El tipo de cambio subió ligeramente en la primera hora de operaciones.',
  verifiedFactsParagraphsEs: ['Primer párrafo.'],
  sourceMatrix: [{ outletName: 'Gestión', url: 'https://a.pe/1' }],
  pulseHour: '06:45',
  isIntradayUpdate: false,
} as unknown as DossierSemaform;
const delta = (p: Partial<DeltaUpdateResult>): DeltaUpdateResult => ({
  hasRealChange: true, whatChangedTodayBanner: 'El dólar cambió de dirección', updatedHeadlineEs: null, updatedDeckEs: null, appendedVerifiedParagraphEs: null, ...p,
});
const article = (url: string) => ({ outletName: 'RPP', logoSlug: '', title: 't', leadParagraphs: 'x', url, publishedAt: '2026-12-31T19:00:00Z', isPaywall: false, lang: 'ES' as const });
const opts = { pulseHour: '14:00' };

it('titular y bajada cambian juntos', () => {
  const r = applyDeltaUpdate(base, delta({ updatedHeadlineEs: 'Dólar retrocede a S/ 3.489 al cierre', updatedDeckEs: 'El tipo de cambio revirtió el alza de la mañana.' }), [], opts);
  assert.equal(r.headlineEs, 'Dólar retrocede a S/ 3.489 al cierre');
  assert.equal(r.deckSummaryEs, 'El tipo de cambio revirtió el alza de la mañana.');
});

it('sin bajada del modelo usa las primeras oraciones del hecho nuevo, sin cortar cifras', () => {
  const r = applyDeltaUpdate(base, delta({ updatedHeadlineEs: 'Dólar retrocede a S/ 3.489 al cierre', appendedVerifiedParagraphEs: 'El dólar cerró en S/ 3.489, por debajo de la víspera. El BCRP no intervino.' }), [], opts);
  assert.equal(r.deckSummaryEs, 'El dólar cerró en S/ 3.489, por debajo de la víspera. El BCRP no intervino.');
  assert.equal(r.verifiedFactsParagraphsEs.length, 2);
});

it('sin nada que respalde el titular nuevo, se queda el anterior', () => {
  const r = applyDeltaUpdate(base, delta({ updatedHeadlineEs: 'Dólar retrocede a S/ 3.489 al cierre' }), [], opts);
  assert.equal(r.headlineEs, base.headlineEs);
  assert.equal(r.deckSummaryEs, base.deckSummaryEs);
});

it('suma fuentes nuevas sin repetir enlaces y con tope', () => {
  const r = applyDeltaUpdate(base, delta({}), ['https://a.pe/1', 'https://b.pe/2', 'https://c.pe/3', 'https://d.pe/4'].map(article), { ...opts, maxSources: 2 });
  assert.deepEqual(r.sourceMatrix.map((s) => s.url), ['https://a.pe/1', 'https://b.pe/2', 'https://c.pe/3']);
  assert.equal(r.sourceMatrix[1]!.publishedAtLima, '02:00 PM'); // hora de Lima
  assert.equal(r.pulseHour, '14:00');
});

it('leadingSentences respeta el máximo y no devuelve oraciones a medias', () => {
  assert.equal(leadingSentences('Una oración corta. Otra más larga que no cabe aquí.', 25), 'Una oración corta.');
  assert.equal(leadingSentences('Una sola oración demasiado larga para el límite.', 10), '');
});
