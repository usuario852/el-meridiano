/** Tests unitarios v2.0: extracción de siglas/entidades, SimHash, anti-Frankenstein, ranking calibrado y balance. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isLowValueArticle } from '@/config/news-sources';
import { canonicalizeUrl, parseNewsSitemap, sanitizePublishedAt } from '@/lib/collectors/press';
import {
  clusterRawArticles,
  computeSimHash64,
  countSharedEntities,
  distinctMediaGroups,
  extractNamedEntities,
  extractSignificantTokens,
  hammingDistance64,
  type ArticleCluster,
  type RawArticle,
} from '@/lib/news-clusterer';
import { clusterVectorsByCentroid } from '@/lib/semantic-merge';
import { computeEditorialScore, selectBalancedClusters } from '@/lib/importance';
import { dossierSlug, leadCandidates } from '@/lib/edition-rules';
import { sanitizeForPostgres } from '@/lib/edition-store';

const nowIso = '2026-12-17T12:00:00.000Z';
const makeArticle = (p: Partial<RawArticle>): RawArticle => ({
  outletName: 'Gestión',
  logoSlug: '/logos/gestion.png',
  url: 'https://gestion.pe/economia/nota-1',
  title: 'BCRP mantiene tasa de referencia en 5.00%',
  leadParagraphs: 'El directorio del Banco Central mantuvo su tasa clave en 5.00% ante una inflación anual de 2.4%.',
  publishedAt: nowIso,
  lang: 'ES',
  defaultGeo: 'PERU',
  defaultCategory: 'ECONOMIA',
  priorityWeight: 1.8,
  isPaywall: false,
  mediaGroup: 'grupo-el-comercio',
  authority: 86,
  ...p,
});

describe('v2.0 Higiene de fuentes, URL y fechas', () => {
  it('descarta horóscopos, loterías y SEO de TV, y acepta periodismo real', () => {
    assert.equal(isLowValueArticle('Horóscopo de hoy viernes 18: predicciones para cada signo', 'https://correo.pe/horoscopo/hoy'), true);
    assert.equal(isLowValueArticle('Resultados de La Tinka hoy: números ganadores del sorteo', 'https://larepublica.pe/loteria/tinka'), true);
    assert.equal(isLowValueArticle('¿A qué hora juega Alianza Lima vs Cristal EN VIVO?', 'https://depor.com/futbol-peruano/a-que-hora'), true);
    assert.equal(isLowValueArticle('BCRP mantiene tasa de referencia en 5.00% y revisa proyección del PBI', 'https://gestion.pe/economia/bcrp-tasa'), false);
  });

  it('normaliza URLs eliminando parámetros utm/fbclid y barras finales', () => {
    assert.equal(
      canonicalizeUrl('https://gestion.pe/economia/bcrp-tasa/?utm_source=rss&fbclid=abc#top'),
      'https://gestion.pe/economia/bcrp-tasa',
    );
  });

  it('corrige fechas en el futuro (ArcXP con hora Lima etiquetada +0000)', () => {
    const nowMs = Date.parse('2026-12-18T03:40:00Z');
    const fixed = sanitizePublishedAt('2026-12-18T07:00:00Z', nowMs);
    assert.ok(fixed);
    assert.ok(Date.parse(fixed) <= nowMs + 15 * 60_000);
  });

  it('parsea Google News Sitemaps con imagen y keywords', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
              xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
              xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
        <url>
          <loc>https://andina.pe/agencia/noticia-bcrp-tasa-123.aspx</loc>
          <news:news>
            <news:publication_date>2026-12-17T11:30:00-05:00</news:publication_date>
            <news:title>BCRP mantiene tasa de referencia en 5.00% por tercer mes</news:title>
            <news:keywords>BCRP, economía, Perú</news:keywords>
          </news:news>
          <image:image><image:loc>https://portal.andina.pe/foto.jpg</image:loc></image:image>
        </url>
      </urlset>`;
    const items = parseNewsSitemap(xml, {
      outletName: 'Andina',
      logoSlug: '/logos/andina.png',
      rssUrl: 'https://andina.pe/agencia/news-sitemap.xml',
      kind: 'news-sitemap',
      mediaGroup: 'andina-editora-peru',
      authority: 90,
      defaultGeo: 'PERU',
      defaultCategory: 'POLITICA',
      lang: 'ES',
      priorityWeight: 1.6,
      isPaywall: false,
    });
    assert.equal(items.length, 1);
    assert.equal(items[0]!.imageUrl, 'https://portal.andina.pe/foto.jpg');
    assert.equal(items[0]!.keywords?.[0], 'BCRP');
  });
});

describe('v2.0 Deduplicación de 4 capas y guardrail anti-Frankenstein', () => {
  it('preserva siglas de 2–3 letras clave (BCP, BVL, SBS, MEF, AFP, IA, F1)', () => {
    const tokens = extractSignificantTokens('BCP y SBS evalúan impacto del retiro AFP en la BVL y la IA');
    for (const key of ['bcp', 'sbs', 'afp', 'bvl', 'ia']) assert.ok(tokens.has(key), `Falta sigla ${key}`);
  });

  it('SimHash 64-bit detecta clones sindicados y separa noticias distintas', () => {
    const wire =
      'ProInversión adjudica S/ 494 millones en 96 convenios de Obras por Impuestos para prevención del Fenómeno El Niño en regiones del norte y sur del país con participación de empresas privadas y gobiernos regionales.';
    const a = computeSimHash64(wire);
    const b = computeSimHash64(wire.replace('en 96 convenios', 'mediante 96 convenios'));
    const c = computeSimHash64('Real Madrid vence 3-1 al Bayern Múnich en semifinales de Champions League con goles de Vinícius y Bellingham');
    assert.ok(hammingDistance64(a, b) <= 3, `Esperaba Hamming ≤ 3, obtuvo ${hammingDistance64(a, b)}`);
    assert.ok(hammingDistance64(a, c) > 14, `Esperaba Hamming > 14, obtuvo ${hammingDistance64(a, c)}`);
  });

  it('bloquea fusiones Frankenstein en zona gris (0.68–0.79) sin entidades compartidas', () => {
    const c1: ArticleCluster = {
      clusterHash: 'h1',
      primaryGeo: 'PERU',
      primaryCategory: 'ECONOMIA',
      articles: [makeArticle({ title: 'Empleo formal sube 52% según encuesta Manpower en Lima', leadParagraphs: 'Encuesta Manpower sobre contrataciones.' })],
      entities: extractNamedEntities('Empleo formal sube 52% según encuesta Manpower en Lima'),
    };
    const c2: ArticleCluster = {
      clusterHash: 'h2',
      primaryGeo: 'PERU',
      primaryCategory: 'ECONOMIA',
      articles: [makeArticle({ title: 'Inversión minera alcanza US$ 6,295 millones a octubre', leadParagraphs: 'Minem reporta inversiones en cobre.' })],
      entities: extractNamedEntities('Inversión minera alcanza US$ 6,295 millones a octubre'),
    };
    assert.equal(countSharedEntities(c1.entities!, c2.entities!), 0);
    // Similitud coseno artificial de 0.72 (zona gris) entre dos noticias sin entidades comunes → NO se fusionan.
    const v1 = [1, 0, 0];
    const v2 = [0.72, Math.sqrt(1 - 0.72 * 0.72), 0];
    const res = clusterVectorsByCentroid([c1, c2], [v1, v2]);
    assert.equal(res.clusters.length, 2);
    assert.equal(res.merges, 0);
  });

  it('distingue grupos editoriales independientes (Grupo El Comercio vs La República)', () => {
    const clustered = clusterRawArticles([
      makeArticle({ outletName: 'Gestión', mediaGroup: 'grupo-el-comercio', url: 'https://gestion.pe/1' }),
      makeArticle({ outletName: 'El Comercio (Economía)', mediaGroup: 'grupo-el-comercio', url: 'https://elcomercio.pe/1' }),
      makeArticle({ outletName: 'La República (Economía)', mediaGroup: 'grupo-la-republica', url: 'https://larepublica.pe/1' }),
    ]);
    assert.equal(clustered.length, 1);
    assert.equal(distinctMediaGroups(clustered[0]!), 2);
  });
});

describe('v2.0 Ranking calibrado, frescura y balance por sección/país', () => {
  it('una noticia fresca de portada impresa supera claramente a una nota vieja de hace 37 horas', () => {
    const nowMs = Date.parse('2026-12-17T22:00:00Z');
    const staleNvidia: ArticleCluster = {
      clusterHash: 'old',
      primaryGeo: 'MUNDO',
      primaryCategory: 'ECONOMIA',
      articles: [makeArticle({ publishedAt: '2026-12-16T09:00:00Z', mediaGroup: 'bloomberg-linea', authority: 90 })],
    };
    const freshPeru: ArticleCluster = {
      clusterHash: 'new',
      primaryGeo: 'PERU',
      primaryCategory: 'POLITICA',
      articles: [
        makeArticle({ publishedAt: '2026-12-17T18:00:00Z', mediaGroup: 'grupo-el-comercio', authority: 86 }),
        makeArticle({ publishedAt: '2026-12-17T19:00:00Z', outletName: 'La República', mediaGroup: 'grupo-la-republica', authority: 84 }),
      ],
    };
    const scoreOld = computeEditorialScore(staleNvidia, { impact: 85, inPrintFrontPage: false, nowMs });
    const scoreNew = computeEditorialScore(freshPeru, { impact: 85, inPrintFrontPage: true, nowMs });
    assert.ok(scoreNew > scoreOld + 25, `Esperaba portada fresca (${scoreNew}) >> nota vieja (${scoreOld})`);
  });

  it('limita el dominio de un solo país en América Latina y reserva cupos para Deportes', () => {
    const chileClusters: ArticleCluster[] = Array.from({ length: 12 }, (_, i) => ({
      clusterHash: `cl-${i}`,
      primaryGeo: 'MUNDO',
      primaryCategory: 'POLITICA',
      editorialScore: 80 - i,
      articles: [makeArticle({ title: `Senado de Chile debate reforma ${i} en Santiago de Chile`, url: `https://latercera.com/${i}`, defaultGeo: 'MUNDO', defaultCategory: 'POLITICA' })],
    }));
    const sportsClusters: ArticleCluster[] = Array.from({ length: 5 }, (_, i) => ({
      clusterHash: `sp-${i}`,
      primaryGeo: 'PERU',
      primaryCategory: 'DEPORTES',
      editorialScore: 55 - i,
      articles: [makeArticle({ title: `Copa Libertadores: club peruano gana partido ${i}`, url: `https://as.com/${i}`, defaultGeo: 'PERU', defaultCategory: 'DEPORTES' })],
    }));
    const selected = selectBalancedClusters([...chileClusters, ...sportsClusters], 12);
    const chilePicked = selected.filter((c) => c.clusterHash.startsWith('cl-')).length;
    const sportsPicked = selected.filter((c) => c.clusterHash.startsWith('sp-')).length;
    assert.ok(chilePicked <= 6, `Demasiadas notas de Chile (${chilePicked})`);
    assert.equal(sportsPicked, 5, 'Debe garantizar cupo para Deportes');
  });

  it('dossierSlug genera URLs limpias y estables y leadCandidates prioriza frescura', () => {
    const slug = dossierSlug('BCRP mantiene tasa en 5.00% y revisa PBI del Perú', 'a1b2c3d4-1111-2222-3333-444455556666');
    assert.equal(slug, 'bcrp-mantiene-tasa-en-5-00-y-revisa-pbi-del-peru-a1b2c3d4');
    const nowMs = Date.parse('2026-12-17T22:00:00Z');
    const picked = leadCandidates(
      [
        { sourceMatrix: [{ outletName: 'A' }, { outletName: 'B' }] as never, firstReportedAt: '2026-12-16T08:00:00Z' },
        { sourceMatrix: [{ outletName: 'C' }, { outletName: 'D' }] as never, firstReportedAt: '2026-12-17T12:00:00Z' },
      ],
      nowMs,
    );
    assert.equal(picked.length, 1);
    assert.equal(picked[0]!.firstReportedAt, '2026-12-17T12:00:00Z');
  });

  it('sanitizeForPostgres limpia bytes NUL y surrogates UTF-16 rotos conservando emojis válidos', () => {
    const brokenSlice = 'Perú 🔥'.slice(0, 6); // corta el par surrogate de 🔥 por la mitad
    const dirty = {
      headline: `Dólar\u0000 sube\u0007 en Lima\n${brokenSlice}`,
      nested: [{ note: 'Texto válido 🇵🇪 y acentos áéíóúñ', trailingLow: '\udd25fin' }],
    };
    const clean = sanitizeForPostgres(dirty);
    assert.equal(clean.headline, 'Dólar sube en Lima\nPerú ');
    assert.equal(clean.nested[0]!.note, 'Texto válido 🇵🇪 y acentos áéíóúñ');
    assert.equal(clean.nested[0]!.trailingLow, 'fin');
    assert.doesNotMatch(JSON.stringify(clean), /\\u0000|\\ud[89a-f][0-9a-f]{2}/i);
  });
});
