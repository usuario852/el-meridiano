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

const items = (n: number, make: (i: number) => Partial<DossierSemaform>) => Array.from({ length: n }, (_, i) => ({ dossier: d({ id: String(i), ...make(i) }) }));

test('las 8 primeras notas A/B son la portada y ninguna A/B se degrada a breve', () => {
  const layout = buildFrontSections(items(12, (i) => ({ storyTier: i >= 10 ? 'C' : 'B' })));
  assert.equal(layout.top.length, 8);
  assert.ok(layout.top.every((a) => a.dossier.storyTier === 'B'));
  const shown = layout.sections.flatMap((s) => s.items);
  assert.equal(shown.filter((a) => a.dossier.storyTier === 'B').length, 2);
  assert.equal(shown.length + layout.breves.length, 4); // nada se pierde
});

test('los mejores cables completan cada sección sin dejar huecos en la retícula', () => {
  const photo = { assetType: 'REAL_PRESS_PHOTO' } as DossierSemaform['mediaAsset'];
  const layout = buildFrontSections(items(20, (i) => ({ storyTier: i < 9 ? 'B' : 'C', objectiveMagnitudeScore: 50, mediaAsset: i === 19 ? photo : undefined }) as Partial<DossierSemaform>));
  assert.equal(layout.sections.length, 1);
  const section = layout.sections[0]!;
  assert.equal((section.items.length + 1) % 3, 0);
  assert.equal(section.items[0]!.dossier.id, '8'); // la nota B va primero
  assert.equal(section.items[1]!.dossier.id, '19'); // luego el cable con foto
  assert.equal(layout.breves.length, 20 - 8 - section.items.length);
});

test('una última hora con varias redacciones entra a las historias principales', () => {
  const sources = ['RPP', 'Andina', 'Gestión'].map((outletName) => ({ outletName })) as DossierSemaform['sourceMatrix'];
  const layout = buildFrontSections(items(10, (i) => (i === 0 ? { storyTier: 'C', isIntradayUpdate: true, objectiveMagnitudeScore: 75, sourceMatrix: sources } : { storyTier: 'B' })));
  assert.equal(layout.top[0]!.dossier.id, '0');
});
