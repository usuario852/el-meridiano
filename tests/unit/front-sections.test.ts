import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DossierSemaform } from '../../src/types/meridiano';
import { buildFrontSections, sectionOf } from '../../src/lib/front-sections';

const base = {
  headlineEs: '',
  deckSummaryEs: '',
  tags: [] as string[],
  category: 'POLITICA',
  geography: 'PERU',
  storyTier: 'B',
} as unknown as DossierSemaform;
const d = (p: Partial<DossierSemaform>): DossierSemaform => ({ ...base, ...p }) as DossierSemaform;

test('una nota de EE. UU. publicada por un medio peruano va a Mundo, no a Perú', () => {
  assert.equal(sectionOf(d({ geography: 'MUNDO', headlineEs: 'La Fed mantiene sus tasas en Washington', sourceMatrix: [{ outletName: 'Gestión' }] as never })), 'MUNDO');
});

test('un hecho en Argentina va a América Latina', () => {
  assert.equal(sectionOf(d({ geography: 'MUNDO', headlineEs: 'Milei anuncia un nuevo ajuste en Argentina' })), 'LATAM');
});

test('economía peruana y deportes van a su sección', () => {
  assert.equal(sectionOf(d({ topic: 'ECONOMIA', category: 'ECONOMIA' })), 'ECON_PE');
  assert.equal(sectionOf(d({ category: 'DEPORTES', geography: 'MUNDO', headlineEs: 'Real Madrid gana en Madrid' })), 'DEPORTES');
});

test('las breves (nivel C) van aparte y las 8 primeras son la portada', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ dossier: d({ id: String(i), storyTier: i >= 10 ? 'C' : 'B' }), isBlindSpot: false }));
  const layout = buildFrontSections(items);
  assert.equal(layout.top.length, 8);
  assert.equal(layout.breves.length, 2);
  assert.equal(layout.sections.reduce((n, s) => n + s.items.length, 0), 2);
});
