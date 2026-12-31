/** Tests unitarios v3.0: higiene de 121 fuentes, matchers de Regiones/Geopolítica/Normas y control de presupuesto IA. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isBlacklistedUrl, OFFICIAL_NEWS_FEEDS } from '@/config/news-sources';
import { getLlmUsageStats, setPaidCallBudget } from '@/lib/llm-router';
import { isNormaLegalDossier, matchesPortalSection, PORTAL_SECTIONS } from '@/lib/portal-sections';
import type { DossierSemaform } from '@/types/meridiano';

const baseDossier = (patch: Partial<DossierSemaform>): DossierSemaform => ({
  id: '11111111-1111-1111-1111-111111111111',
  editionDate: '2026-12-18',
  pulseHour: '06:45',
  informationDensityScore: 7,
  category: 'POLITICA',
  geography: 'PERU',
  macroThreadSlug: 'politica-congreso',
  headlineFormat: 'DATA_DRIVEN',
  objectiveMagnitudeScore: 70,
  isLeadStory: false,
  isIntradayUpdate: false,
  headlineEs: 'Titular de prueba',
  deckSummaryEs: 'Bajada de prueba.',
  verifiedFactsParagraphsEs: ['Hecho verificado.'],
  verifiedFactsParagraphsEn: [],
  keyFiguresGrid: [],
  quotes: [],
  tags: [],
  temporalHorizon: 0,
  sourceMatrix: [],
  inlineTickers: [],
  counterweightType: 'OFFICIAL_FACT_CHECK_ONLY',
  mediaAsset: { assetType: 'PURE_TYPOGRAPHIC_FALLBACK', captionEs: 'Titular de prueba', photoCreditAgency: 'Redacción' },
  semanticHash: 'hash-1',
  ...patch,
});

describe('v3.0 Catálogo de fuentes y presupuesto estricto', () => {
  // Eran 121 entradas, pero diez repetían la dirección de otra: se descargaban dos veces y, con otro grupo
  // editorial, el mismo medio contaba como dos confirmaciones independientes.
  it('mantiene >= 110 fuentes distintas sin ningún dominio en la lista negra editorial', () => {
    const keys = OFFICIAL_NEWS_FEEDS.map((f) => `${f.rssUrl.replace(/^https?:\/\/(www\.)?/, '')}|${f.urlMustInclude ?? ''}`);
    assert.equal(new Set(keys).size, keys.length, 'Hay direcciones repetidas en el catálogo');
    assert.ok(keys.length >= 110, `Esperaba >= 110 fuentes, encontró ${keys.length}`);
    for (const src of OFFICIAL_NEWS_FEEDS) {
      assert.equal(isBlacklistedUrl(src.rssUrl), false, `Fuente prohibida detectada: ${src.outletName} (${src.rssUrl})`);
      assert.match(src.rssUrl, /^https:\/\//, `URL no HTTPS: ${src.rssUrl}`);
    }
  });

  it('un mismo medio pertenece a un solo grupo editorial', () => {
    const groups = new Map<string, Set<string>>();
    for (const f of OFFICIAL_NEWS_FEEDS) {
      const name = f.outletName.replace(/\s*\(.*\)$/, '').toLowerCase();
      groups.set(name, (groups.get(name) ?? new Set()).add(f.mediaGroup));
    }
    assert.deepEqual([...groups].filter(([, g]) => g.size > 1).map(([n, g]) => `${n}: ${[...g].join(', ')}`), []);
  });

  it('setPaidCallBudget reinicia contadores y respeta el límite configurado', () => {
    setPaidCallBudget(2);
    const stats = getLlmUsageStats();
    assert.equal(stats.paidBudget, 2);
    assert.equal(stats.paidCalls, 0);
    assert.equal(stats.freeCalls, 0);
  });
});

describe('v3.0 Verticales Regiones, Geopolítica y Normas del día', () => {
  it('clasifica correctamente noticias regionales del Perú y excluye notas puramente extranjeras', () => {
    const arequipa = baseDossier({
      geography: 'PERU',
      headlineEs: 'Arequipa inicia licitación de nueva planta de tratamiento en el sur',
      tags: ['Arequipa', 'Infraestructura'],
    });
    const usa = baseDossier({
      geography: 'MUNDO',
      headlineEs: 'Reserva Federal evalúa mantener tasas en Estados Unidos',
      tags: ['Fed', 'EE. UU.'],
    });
    assert.ok('regiones' in PORTAL_SECTIONS);
    assert.equal(matchesPortalSection(arequipa, 'regiones'), true);
    assert.equal(matchesPortalSection(usa, 'regiones'), false);
  });

  it('clasifica correctamente Geopolítica internacional y Normas Legales de El Peruano', () => {
    const geo = baseDossier({
      geography: 'MUNDO',
      macroThreadSlug: 'geopolitica-ia-mercados',
      headlineEs: 'China y Estados Unidos negocian aranceles sobre semiconductores en cumbre de Asia',
      tags: ['China', 'Aranceles'],
    });
    const norma = baseDossier({
      geography: 'PERU',
      headlineEs: 'Decreto Supremo N° 018-2026-EF aprueba reglamento de inversiones públicas',
      tags: ['Normas Legales', 'MEF'],
      sourceMatrix: [
        {
          outletName: 'El Peruano (Normas Legales)',
          logoSlug: '/logos/andina.png',
          originalHeadline: 'Decreto Supremo N° 018-2026-EF',
          originalLeadParagraph: 'Publicado en el Diario Oficial El Peruano.',
          url: 'https://busquedas.elperuano.pe/dispositivo/NL/123',
          publishedAtLima: '06:45',
          angleSummaryEs: 'Norma oficial.',
          emotionalLoadScore: 'CLÍNICO_TÉCNICO',
          detectedLoadedWords: [],
          isPaywall: false,
          originalLanguage: 'ES',
        },
      ],
    });
    const deportes = baseDossier({
      category: 'DEPORTES',
      geography: 'PERU',
      headlineEs: 'Alianza Lima vence 2-0 en Matute por la fecha 12 de la Liga 1',
      tags: ['Liga 1', 'Alianza Lima'],
    });

    const cine = baseDossier({
      category: 'CULTURA',
      geography: 'PERU',
      headlineEs: 'Crítico advierte sobre precariedad del cine peruano en debate cultural',
      tags: ['Cine', 'Ley de Cine'],
    });

    assert.equal(matchesPortalSection(geo, 'geopolitica'), true);
    assert.equal(matchesPortalSection(deportes, 'geopolitica'), false);
    assert.equal(isNormaLegalDossier(norma), true);
    assert.equal(isNormaLegalDossier(deportes), false);
    assert.equal(isNormaLegalDossier(cine), false);
  });
});
