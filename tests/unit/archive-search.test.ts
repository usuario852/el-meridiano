import assert from 'node:assert/strict';
import { it } from 'node:test';
import { anyOfFilter, searchFilter } from '@/lib/archive-search';

it('una búsqueda no puede inyectar filtros de PostgREST', () => {
  const f = searchFilter('dólar"),or=(id.gt.0')!;
  assert.ok(!/[()]or=|"\)/.test(f.replace(/wfts\(spanish\)/g, '')));
  assert.equal(searchFilter('%%% ()'), null);
});

it('una sola palabra también busca por el comienzo; varias, no', () => {
  assert.match(searchFilter('alianz')!, /ilike/);
  assert.doesNotMatch(searchFilter('alianza lima')!, /ilike/);
});

it('los temas se buscan como frase o etiqueta', () => {
  assert.equal(anyOfFilter(['Alianza Lima']), 'search_tsv.phfts(spanish)."Alianza Lima",tags.cs."{\\"Alianza Lima\\"}"');
  assert.equal(anyOfFilter(['  ', '()']), null);
});
