import assert from 'node:assert/strict';
import { it } from 'node:test';
import { thinYear } from '@/lib/front-payload';

const year = Array.from({ length: 250 }, (_, i) => ({ time: `d${String(i).padStart(3, '0')}`, value: i }));

it('el año se aligera sin tocar el último mes, los extremos ni los días con marcador', () => {
  const out = thinYear(year, [{ date: 'd101' }] as never);
  assert.ok(out.length < 80);
  assert.deepEqual(out.slice(-22), year.slice(-22));
  assert.equal(out[0], year[0]);
  assert.ok(out.some((p) => p.time === 'd101'));
  assert.ok(out.every((p) => year.includes(p))); // solo cierres reales
});

it('una serie corta queda igual', () => {
  assert.equal(thinYear(year.slice(0, 25)).length, 25);
});
