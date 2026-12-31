/** El 30/12/2026 el BCRP cambió el orden de columnas y la portada publicó el euro como dólar compra. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bcrpDayToIso, isCoherentFx, parseBcrpValue, parseSingleSeries, repairFx } from '@/lib/collectors/bcrp';

const period = (name: string, ...values: string[]) => ({ name, values });

describe('BCRP: una serie por petición', () => {
  it('lee una sola columna, descarta n.d. y ordena por fecha', () => {
    const points = parseSingleSeries({
      config: { series: [{ name: 'TC Venta' }] },
      periods: [period('30.Dic.26', '3.502'), period('29.Dic.26', '3.489'), period('25.Dic.26', 'n.d.')],
    });
    assert.deepEqual(points, [
      { time: '2026-12-29', value: 3.489 },
      { time: '2026-12-30', value: 3.502 },
    ]);
  });

  it('rechaza una respuesta con varias columnas en vez de adivinar el orden', () => {
    assert.throws(
      () => parseSingleSeries({ config: { series: [{ name: 'a' }, { name: 'b' }] }, periods: [period('30.Dic.26', '3.75', '3.50')] }),
      /2 columnas/,
    );
  });

  it('convierte fechas y valores del BCRP', () => {
    assert.equal(bcrpDayToIso('03.Set.26'), '2026-09-03');
    assert.equal(bcrpDayToIso('Dic.26'), null);
    assert.equal(parseBcrpValue('n.d.'), null);
  });
});

describe('BCRP: coherencia del tipo de cambio', () => {
  it('acepta un día normal', () => {
    assert.ok(isCoherentFx({ buyPen: 3.497, sellPen: 3.502, euroPen: 3.75 }));
  });

  it('rechaza el cruce real del 30/12/2026 y lo repara', () => {
    const crossed = { buyPen: 3.75, sellPen: 3.502, euroPen: 3.5 };
    assert.equal(isCoherentFx(crossed), false);
    assert.deepEqual(repairFx(crossed), { buyPen: 3.5, sellPen: 3.502, euroPen: 3.75 });
  });

  it('no inventa una reparación cuando no la hay', () => {
    assert.equal(repairFx({ buyPen: 0, sellPen: 3.5, euroPen: 3.7 }), null);
    assert.equal(repairFx({ buyPen: 9, sellPen: 3.5, euroPen: 8 }), null);
  });
});
