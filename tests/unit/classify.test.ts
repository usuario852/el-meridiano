/** Casos reales mal clasificados en las ediciones del 27 al 31/12/2026. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { reconcileClassification } from '@/lib/classify';

const cases: Array<[string, Parameters<typeof reconcileClassification>[0], string, string]> = [
  ['Jaime Bayly publica su nueva novela titulada Los golpistas', { category: 'POLITICA', topic: 'CIENCIA_SALUD' }, 'CULTURA', 'ENTRETENIMIENTO'],
  ['La literatura peruana despide un 2026 marcado por hitos editoriales', { category: 'CULTURA', topic: 'CLIMA_DESASTRES' }, 'CULTURA', 'ENTRETENIMIENTO'],
  ['Arsenal visita al Crystal Palace en el cierre de la jornada de la Premier League', { category: 'POLITICA', topic: 'DEPORTES' }, 'DEPORTES', 'DEPORTES'],
  ['Pedro Gallese negocia con Universitario para jugar en 2027', { category: 'DEPORTES', topic: 'LIMA_REGIONES' }, 'DEPORTES', 'DEPORTES'],
  ['Lluvias intensas vinculadas al fenómeno El Niño dejan 17 muertos en Ecuador', { category: 'ECONOMIA', topic: 'CLIMA_DESASTRES' }, 'POLITICA', 'CLIMA_DESASTRES'],
  ['Osiptel permitirá verificar cobertura móvil del destino con la app Checa tu señal', { category: 'POLITICA', topic: 'TECNOLOGIA' }, 'ECONOMIA', 'TECNOLOGIA'],
  ['Congreso aprueba la ley de presupuesto con 74 votos', { category: 'POLITICA', topic: 'POLITICA' }, 'POLITICA', 'POLITICA'],
  ['Turismo en Cusco enfrenta incertidumbre por el Fenómeno El Niño', { category: 'ECONOMIA', topic: 'LIMA_REGIONES' }, 'ECONOMIA', 'LIMA_REGIONES'],
  ['Netflix sube sus precios tras el alza del streaming', { category: 'ECONOMIA', topic: 'ECONOMIA' }, 'ECONOMIA', 'ECONOMIA'],
];

for (const [headline, given, category, topic] of cases) {
  it(headline, () => assert.deepEqual(reconcileClassification(given, headline), { category, topic }));
}
