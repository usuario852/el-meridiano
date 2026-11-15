/**
 * Tests unitarios del Motor de Doble Eje (MD #4 v1.1 §3: "tests unitarios de cada fórmula").
 * Ejecutar: npm run test:unit
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DossierSemaform } from '@/types/meridiano';
import {
  arrangeFrontPage,
  attractionTerm,
  computeCoordinates,
  computeTagScores,
  computeTagWeights,
  decayWeight,
  depthTerm,
  epistemicRigour,
  layoutScore,
  tagScore,
  updateFormatWeights,
  userTopicAffinity,
  type TelemetryEvent,
} from '@/lib/algorithm-engine';

const NOW = Date.parse('2026-11-15T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function event(partial: Partial<TelemetryEvent>): TelemetryEvent {
  return {
    eventType: 'OPEN',
    dossierId: 'd',
    createdAt: daysAgo(0),
    category: 'ECONOMIA',
    tags: [],
    headlineFormat: 'DATA_DRIVEN',
    timeToClickMs: null,
    activeDwellSeconds: 0,
    explicitVote: 0,
    counterweightType: null,
    ideologicalAxisTag: null,
    thesisADwellSeconds: 0,
    thesisBDwellSeconds: 0,
    distinctOutletsOpened: 0,
    temporalHorizon: null,
    openedBothPerspectives: false,
    ...partial,
  };
}

/** Estructura mínima de dossier para el ordenamiento (solo campos que lee el algoritmo). */
function dossier(id: string, magnitude: number, category: DossierSemaform['category'], geography: DossierSemaform['geography'], tags: string[]): DossierSemaform {
  return { id, objectiveMagnitudeScore: magnitude, category, geography, tags } as DossierSemaform;
}

const close = (a: number, b: number, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

describe('§3.1 decaimiento', () => {
  it('hoy 1.00, 7 días 0.57, 21 días 0.19', () => {
    close(decayWeight(0), 1);
    close(decayWeight(7), 0.57);
    close(decayWeight(21), 0.19);
  });
});

describe('§3.2 peso bruto W(t)', () => {
  it('rangos de atracción 1.14–4.0 y profundidad 0.12–7.2', () => {
    close(attractionTerm(3500), 1.14);
    close(attractionTerm(300), 4);
    close(attractionTerm(null), 1);
    close(depthTerm(3), 0.12);
    close(depthTerm(500), 7.2);
  });
  it('OPEN + VOTE − impresiones, con decaimiento', () => {
    const w = computeTagWeights(
      [
        event({ tags: ['BCRP'], timeToClickMs: 2000, activeDwellSeconds: 50 }), // 2 + 2 = 4
        event({ eventType: 'VOTE', tags: ['BCRP'], explicitVote: 1 }), // +1.5
        event({ eventType: 'IMPRESSION_NO_CLICK', tags: ['BCRP'] }), // −0.35
        event({ tags: ['BCRP'], timeToClickMs: 1000, activeDwellSeconds: 0, createdAt: daysAgo(7) }), // 4·0.571
      ],
      NOW,
    );
    close(w.get('BCRP')!, 4 + 1.5 - 0.35 + 4 * Math.exp(-0.56), 0.001);
  });
  it('ventana de 30 días', () => {
    const w = computeTagWeights([event({ tags: ['X'], createdAt: daysAgo(31), activeDwellSeconds: 100 })], NOW);
    assert.equal(w.get('X'), undefined);
  });
});

describe('§3.3 S(t) y afinidad', () => {
  it('referencias: W≈8 → S≈79; W=−3.5 → S≈36; desconocida = 50', () => {
    close(tagScore(8), 79.1, 0.2);
    close(tagScore(-3.5), 35.8, 0.2);
    close(tagScore(0), 50);
  });
  it('promedio de los 3 mayores S(t)', () => {
    const scores = new Map([
      ['a', 90],
      ['b', 80],
      ['c', 70],
      ['d', 10],
    ]);
    close(userTopicAffinity(['a', 'b', 'c', 'd'], scores), 80);
    close(userTopicAffinity(['zzz'], scores), 50);
    close(userTopicAffinity([], scores), 50);
  });
});

describe('§3.4 Layout_Score y portada', () => {
  it('0.60·magnitud + 0.40·afinidad, sin multiplicador de fin de semana', () => {
    close(layoutScore(90, 50), 74);
  });

  const DOSSIERS = [
    dossier('e1', 92, 'ECONOMIA', 'PERU', ['BCRP']),
    dossier('e2', 70, 'ECONOMIA', 'MUNDO', ['FED']),
    dossier('p1', 80, 'POLITICA', 'PERU', ['Congreso']),
    dossier('p2', 60, 'POLITICA', 'MUNDO', ['China']),
    dossier('d1', 65, 'DEPORTES', 'PERU', ['Alianza Lima']),
    dossier('c1', 55, 'CULTURA', 'MUNDO', ['Cine']),
  ];

  it('Gran Portada = mayor magnitud aunque la afinidad favorezca otro', () => {
    const scores = new Map([['Alianza Lima', 100]]);
    assert.equal(arrangeFrontPage(DOSSIERS, scores, 'STANDARD_WEEKDAY')[0]!.dossier.id, 'e1');
  });

  it('INVARIANTE DE IMPARCIALIDAD: las coordenadas no cambian el orden', () => {
    const scores = computeTagScores(new Map([['Congreso', 6], ['FED', -2]]));
    const base = arrangeFrontPage(DOSSIERS, scores, 'STANDARD_WEEKDAY', { coordinates: { marketVsState: 0, institutionalVsDisruptive: 0, atlanticVsMultipolar: 0, shortTermVsStructural: 0 } }).map((a) => a.dossier.id);
    for (const v of [-1, -0.5, 0.37, 1]) {
      const other = arrangeFrontPage(DOSSIERS, scores, 'STANDARD_WEEKDAY', { coordinates: { marketVsState: v, institutionalVsDisruptive: -v, atlanticVsMultipolar: v, shortTermVsStructural: -v } }).map((a) => a.dossier.id);
      assert.deepEqual(other, base);
    }
  });

  it('fin de semana: Deportes recibe la cuota mayor antes que Economía', () => {
    const order = arrangeFrontPage(DOSSIERS, new Map(), 'WEEKEND_EDITION').map((a) => a.dossier.category);
    assert.equal(order[1], 'DEPORTES');
  });

  it('Garantía de Punto Ciego: magnitud ≥ 88 y afinidad < 40 entra en las 4 primeras', () => {
    const many = [
      dossier('lead', 99, 'ECONOMIA', 'PERU', ['A']),
      ...Array.from({ length: 8 }, (_, i) => dossier(`x${i}`, 87 - i, 'ECONOMIA', i % 2 ? 'PERU' : 'MUNDO', ['fav'])),
      dossier('blind', 89, 'POLITICA', 'MUNDO', ['ignorado']),
    ];
    const scores = new Map([
      ['fav', 100],
      ['ignorado', 5],
    ]);
    const arranged = arrangeFrontPage(many, scores, 'MEGA_DOSSIER_OVERRIDE');
    const index = arranged.findIndex((a) => a.dossier.id === 'blind');
    assert.ok(index >= 0 && index < 4, `posición ${index}`);
    assert.equal(arranged[index]!.isBlindSpot, true);
  });

  it('pesos de formato: +0.08(1−w) solo si ttc < 3500, y suman 1', () => {
    const w = updateFormatWeights({ DATA_DRIVEN: 0.34, CONFLICT_DRIVEN: 0.33, STRATEGIC_ACTOR: 0.33 }, 'CONFLICT_DRIVEN', 2000);
    close(Object.values(w).reduce((s, v) => s + v, 0), 1, 1e-9);
    assert.ok(w.CONFLICT_DRIVEN > 0.33);
    assert.deepEqual(updateFormatWeights(w, 'DATA_DRIVEN', 5000), w);
  });
});

describe('§4 coordenadas y rigor', () => {
  it('una lectura ideal queda acotada a ±0.25 por el prior +3', () => {
    const c = computeCoordinates([event({ ideologicalAxisTag: 'MARKET_VS_STATE', thesisADwellSeconds: 0, thesisBDwellSeconds: 40, activeDwellSeconds: 40 })], NOW);
    close(c.marketVsState, 0.25);
    close(c.institutionalVsDisruptive, 0);
  });
  it('menos de 8 s entre ambas tesis no cuenta', () => {
    const c = computeCoordinates([event({ ideologicalAxisTag: 'ATLANTIC_VS_MULTIPOLAR', thesisADwellSeconds: 5, thesisBDwellSeconds: 2 })], NOW);
    close(c.atlanticVsMultipolar, 0);
  });
  it('coordenada 4 por temporalHorizon con prior +60', () => {
    const c = computeCoordinates([event({ activeDwellSeconds: 60, temporalHorizon: 1 })], NOW);
    close(c.shortTermVsStructural, 0.5);
  });
  it('rigor null con < 5 debates; porcentaje después', () => {
    const debate = (bilateral: boolean) =>
      event({ counterweightType: 'STEELMAN_DEBATE', activeDwellSeconds: 30, thesisADwellSeconds: bilateral ? 5 : 0, thesisBDwellSeconds: 10 });
    assert.equal(epistemicRigour([debate(true), debate(true)], NOW).percent, null);
    const r = epistemicRigour([debate(true), debate(true), debate(true), debate(false), debate(false)], NOW);
    assert.equal(r.percent, 60);
    assert.equal(r.debateReads, 5);
  });
});
