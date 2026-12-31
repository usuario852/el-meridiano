/**
 * Motor de Importancia, Frescura y Diversidad Editorial (v2.0):
 * - Lee portadas impresas en paralelo (Vision) para no demorar la corrida.
 * - Calcula una puntuación global calibrada (`editorialScore` 0–100) que SE GUARDA en cada clúster
 *   (antes se descartaba y cada lote LLM inventaba su escala):
 *     Score = (0.35·Impacto + 0.25·Corroboración + 0.15·Autoridad + 0.15·PortadaImpresa + 0.10·Densidad)
 *             × exp(-λ · horasDesdePublicación) + bonoÚltimaHora
 * - Selecciona hasta `maxTotal` clústeres garantizando cuotas mínimas por sección (evita que Deportes/Cultura
 *   queden en 1 nota o que un solo país domine América Latina).
 */
import type { EditionMasterPayload } from '@/types/meridiano';
import { distinctMediaGroups, distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { structured } from '@/lib/llm-router';
import { fetchWithTimeout, settleWithConcurrency, type RunLog } from '@/lib/net';

type Cover = EditionMasterPayload['kioskCovers'][number];

const HEADLINES_SCHEMA = {
  name: 'titulares_portada',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['titulares'],
    properties: { titulares: { type: 'array', items: { type: 'string' } } },
  },
};

/** Lee en paralelo los titulares de tapa de cada portada impresa (máx. 6 por diario). */
export async function readFrontPages(covers: Cover[], log: RunLog): Promise<{ covers: Cover[]; headlines: string[] }> {
  const results = await settleWithConcurrency(covers, 3, async (cover) => {
    const res = await fetchWithTimeout(cover.coverImageUrl, { headers: { Referer: 'https://es.kiosko.net/' } }, 15_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
    const { data } = await structured<{ titulares: string[] }>('vision', {
      system: 'Eres un editor que lee portadas impresas de diarios. Devuelve solo lo que está impreso, sin inventar.',
      user: [
        {
          type: 'text',
          text: `Portada impresa de hoy de ${cover.outletName} (${cover.country}). Lista sus titulares de tapa en orden de importancia visual (el más grande primero), máximo 6, copiados tal cual en su idioma.`,
        },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
      ],
      schema: HEADLINES_SCHEMA,
      maxTokens: 1200,
    });
    const clean = data.titulares.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 8).slice(0, 6);
    return { cover: { ...cover, mainHeadline: clean[0] ?? '' }, lines: clean.map((t) => `${cover.outletName}: ${t}`) };
  });

  const headlines: string[] = [];
  const out: Cover[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      out.push(r.value.cover);
      headlines.push(...r.value.lines);
    } else {
      log.warn(`Portada ${covers[i]!.outletName}`, r.reason);
      out.push(covers[i]!);
    }
  });
  return { covers: out, headlines };
}

const SCORE_SCHEMA = {
  name: 'importancia',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['notas'],
    properties: {
      notas: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['i', 'impactoPeru', 'enPortadaImpresa'],
          properties: { i: { type: 'integer' }, impactoPeru: { type: 'integer' }, enPortadaImpresa: { type: 'boolean' } },
        },
      },
    },
  },
};

const SCORE_SYSTEM = `Eres el director de un diario peruano de alcance nacional e internacional.
Para cada hecho devuelve:
- "impactoPeru" de 0 a 100: relevancia periodística real para lectores en el Perú (economía, bolsillo, leyes, seguridad, infraestructura, política nacional, clima/desastres, hechos mundiales de alto impacto, avances de ciencia/tecnología y eventos deportivos o culturales mayores). Rumores, farándula menor, notas SEO/servicio o política municipal menor de otros países puntúan bajo (≤25).
- "enPortadaImpresa": true si el hecho coincide con alguno de los TITULARES DE PORTADA IMPRESA de hoy.
Copia exactamente el número "i" de cada hecho. Califica todos los hechos del listado.`;

const INVESTIGATIVE_GROUPS = new Set(['ojopublico', 'idl-reporteros', 'convoca', 'economist', 'financial-times', 'nature', 'salud-con-lupa', 'mongabay']);

/** Puntaje de corroboración independiente (grupos editoriales + medios distintos). */
export function corroborationScore(c: ArticleCluster): number {
  const groups = distinctMediaGroups(c);
  const outlets = distinctOutlets(c);
  const base = groups >= 5 ? 100 : groups === 4 ? 92 : groups === 3 ? 80 : groups === 2 ? 62 : 25;
  const multiDeskBonus = outlets > groups ? Math.min(8, (outlets - groups) * 4) : 0;
  return Math.min(100, base + multiDeskBonus);
}

/** Autoridad máxima del medio dentro del clúster (60–100). */
export function authorityScore(c: ArticleCluster): number {
  return Math.max(...c.articles.map((a) => a.authority ?? Math.round((a.priorityWeight || 1) * 45)));
}

/** Densidad empírica rápida ($0): cifras, porcentajes, montos o citas en titular/bajada. */
export function quickDataDensity(c: ArticleCluster): number {
  const sample = c.articles.slice(0, 3).map((a) => `${a.title} ${a.leadParagraphs.slice(0, 350)}`).join(' ');
  let score = 40;
  if (/\d+(?:[.,]\d+)?\s?%/.test(sample)) score += 20;
  if (/(?:US\$|S\/|€|\$)\s?\d|\b\d+(?:[.,]\d+)?\s?(?:millones|mil millones|billones|bps|pbs)\b/i.test(sample)) score += 20;
  if (/[«“"][^»”"]{15,}[»”"]/.test(sample)) score += 10;
  if (c.articles.some((a) => a.leadParagraphs.length >= 300)) score += 10;
  return Math.min(100, score);
}

/**
 * Fórmula unificada de importancia editorial v2.0 (pura, testeable en tests/unit).
 * Combina relevancia + corroboración + autoridad + portada impresa + densidad con decaimiento temporal.
 */
export function computeEditorialScore(
  c: ArticleCluster,
  { impact, inPrintFrontPage, nowMs = Date.now() }: { impact: number; inPrintFrontPage: boolean; nowMs?: number },
): number {
  const newestMs = Math.max(...c.articles.map((a) => Date.parse(a.publishedAt) || nowMs));
  const ageHours = Math.max(0, (nowMs - newestMs) / 3_600_000);
  const isInvestigative = c.articles.some((a) => INVESTIGATIVE_GROUPS.has(a.mediaGroup ?? ''));
  const lambda = isInvestigative ? 0.015 : 0.032;
  const freshnessFactor = Math.exp(-lambda * Math.min(ageHours, 48));

  const corr = corroborationScore(c);
  const auth = authorityScore(c);
  const density = quickDataDensity(c);
  const base = 0.35 * impact + 0.25 * corr + 0.15 * auth + 0.15 * (inPrintFrontPage ? 100 : 0) + 0.10 * density;
  const breakingBoost = ageHours <= 4 && distinctMediaGroups(c) >= 2 ? 10 : ageHours <= 3 ? 5 : 0;

  return Math.round(Math.max(1, Math.min(99, base * freshnessFactor + breakingBoost)));
}

type BeatBucket = 'ECON_PE' | 'POL_PE' | 'LATAM' | 'MUNDO' | 'TECH' | 'CIENCIA' | 'DEPORTES' | 'CULTURA';

const LATAM_COUNTRIES: Array<[string, RegExp]> = [
  ['CHILE', /\b(chile\w*|chilen\w*|santiago de chile|boric|kast|valpara[ií]so|concepci[oó]n)\b/i],
  ['ARGENTINA', /\b(argentin\w*|buenos aires|milei|c[oó]rdoba|rosario)\b/i],
  ['COLOMBIA', /\b(colombi\w*|bogot[aá]|petro|medell[ií]n|cali)\b/i],
  ['BRASIL', /\b(brasil\w*|brasileñ\w*|lula|s[aã]o paulo|r[ií]o de janeiro)\b/i],
  ['MEXICO', /\b(m[eé]xic\w*|sheinbaum|cdmx|monterrey)\b/i],
  ['ECUADOR', /\b(ecuador\w*|ecuatorian\w*|quito|guayaquil|noboa)\b/i],
  ['VENEZUELA', /\b(venezol\w*|venezuela|caracas|maduro)\b/i],
  ['BOLIVIA', /\b(bolivi\w*|la paz|santa cruz)\b/i],
  ['OTRO_LATAM', /\b(uruguay\w*|paraguay\w*|guatemal\w*|hondur\w*|salvador\w*|bukele|nicaragu\w*|costa ric\w*|panam[aá]|cuba\w*|hait[ií]|latinoam[eé]ric\w*|mercosur)\b/i],
];

function detectLatamCountry(text: string): string | null {
  for (const [country, re] of LATAM_COUNTRIES) if (re.test(text)) return country;
  return null;
}

function classifyBucket(c: ArticleCluster): { bucket: BeatBucket; latamCountry: string | null } {
  const sample = c.articles.slice(0, 3).map((a) => `${a.title} ${a.url}`).join(' ');
  if (c.primaryCategory === 'DEPORTES') return { bucket: 'DEPORTES', latamCountry: null };
  if (/\b(inteligencia artificial|\bia\b|\bai\b|openai|anthropic|nvidia|semiconduct|chips?|ciberseguridad|google|apple|microsoft|meta|tesla|software|startup|tecnolog)/i.test(sample)) {
    return { bucket: 'TECH', latamCountry: null };
  }
  if (/\b(ciencia|salud|minsa|oms|vacuna|c[aá]ncer|dengue|hospital|m[eé]dic|clima|biodiversidad|amazon[ií]a|nasa|espacio|estudio cient[ií]fico)/i.test(sample) || c.articles.some((a) => ['nature', 'sciencedaily', 'salud-con-lupa', 'mongabay'].includes(a.mediaGroup ?? ''))) {
    return { bucket: 'CIENCIA', latamCountry: null };
  }
  if (c.primaryCategory === 'CULTURA') return { bucket: 'CULTURA', latamCountry: null };
  if (c.primaryGeo === 'MUNDO') {
    const country = detectLatamCountry(sample);
    return country ? { bucket: 'LATAM', latamCountry: country } : { bucket: 'MUNDO', latamCountry: null };
  }
  return c.primaryCategory === 'ECONOMIA' ? { bucket: 'ECON_PE', latamCountry: null } : { bucket: 'POL_PE', latamCountry: null };
}

/**
 * Selecciona hasta `maxTotal` clústeres ya ordenados por `editorialScore` garantizando
 * cuotas mínimas por sección y un tope por país dentro de América Latina (evita monopolio de Chile).
 */
export function selectBalancedClusters<T extends ArticleCluster>(ranked: T[], maxTotal = 135): T[] {
  const quotas: Record<BeatBucket, number> = {
    ECON_PE: 24,
    POL_PE: 24,
    LATAM: 16,
    MUNDO: 22,
    TECH: 12,
    CIENCIA: 10,
    DEPORTES: 14,
    CULTURA: 10,
  };
  const maxPerLatamCountry = Math.max(4, Math.ceil(quotas.LATAM * 0.3)); // máx. 5 notas por país en LatAm

  const selected: T[] = [];
  const picked = new Set<T>();
  const bucketCounts: Record<BeatBucket, number> = { ECON_PE: 0, POL_PE: 0, LATAM: 0, MUNDO: 0, TECH: 0, CIENCIA: 0, DEPORTES: 0, CULTURA: 0 };
  const latamCounts = new Map<string, number>();

  // Pasada 1: llena las cuotas mínimas de cada sección en orden de importancia.
  for (const c of ranked) {
    if (selected.length >= maxTotal) break;
    const { bucket, latamCountry } = classifyBucket(c);
    if (bucketCounts[bucket] >= quotas[bucket]) continue;
    if (bucket === 'LATAM' && latamCountry && (latamCounts.get(latamCountry) ?? 0) >= maxPerLatamCountry) continue;
    selected.push(c);
    picked.add(c);
    bucketCounts[bucket]++;
    if (bucket === 'LATAM' && latamCountry) latamCounts.set(latamCountry, (latamCounts.get(latamCountry) ?? 0) + 1);
  }

  // Pasada 2: completa el cupo restante con lo más importante disponible (respetando tope por país LatAm).
  for (const c of ranked) {
    if (selected.length >= maxTotal) break;
    if (picked.has(c)) continue;
    const { bucket, latamCountry } = classifyBucket(c);
    if (bucket === 'LATAM' && latamCountry && (latamCounts.get(latamCountry) ?? 0) >= maxPerLatamCountry + 1) continue;
    selected.push(c);
    picked.add(c);
    if (bucket === 'LATAM' && latamCountry) latamCounts.set(latamCountry, (latamCounts.get(latamCountry) ?? 0) + 1);
  }

  return selected.sort((a, b) => (b.editorialScore ?? 0) - (a.editorialScore ?? 0));
}

/**
 * Califica y ordena los clústeres por importancia real calibrada, preservando `editorialScore`
 * y `inPrintFrontPage` en cada clúster devuelto.
 */
export async function rankByImportance<T extends ArticleCluster>(
  clusters: T[],
  frontHeadlines: string[],
  log: RunLog,
  pool = 300,
): Promise<T[]> {
  const preScore = (c: ArticleCluster) => computeEditorialScore(c, { impact: 55, inPrintFrontPage: false });
  const base = [...clusters].sort((a, b) => preScore(b) - preScore(a)).slice(0, pool);
  const scores = new Map<number, { impact: number; front: boolean }>();
  const CHUNK = 45;

  const chunks = Array.from({ length: Math.ceil(base.length / CHUNK) }, (_, idx) => ({
    start: idx * CHUNK,
    slice: base.slice(idx * CHUNK, (idx + 1) * CHUNK),
  }));

  await settleWithConcurrency(chunks, 2, async ({ start, slice }) => {
    try {
      const { data } = await structured<{ notas: Array<{ i: number; impactoPeru: number; enPortadaImpresa: boolean }> }>('classify', {
        system: SCORE_SYSTEM,
        user: [
          `[TITULARES DE PORTADA IMPRESA DE HOY]:\n${frontHeadlines.length ? frontHeadlines.join('\n') : '(no disponibles hoy)'}`,
          `[HECHOS]:\n${slice
            .map((c, k) => {
              const a = c.articles[0]!;
              const lead = a.leadParagraphs ? ` · ${a.leadParagraphs.slice(0, 120)}` : '';
              return `${start + k}. [${c.primaryGeo}/${c.primaryCategory}] ${a.title}${lead} (${distinctMediaGroups(c)} grupos, ${a.outletName})`;
            })
            .join('\n')}`,
        ].join('\n\n'),
        schema: SCORE_SCHEMA,
        maxTokens: 4500,
      });
      for (const n of data.notas) {
        if (Number.isInteger(n.i)) scores.set(n.i, { impact: Math.max(0, Math.min(100, n.impactoPeru)), front: Boolean(n.enPortadaImpresa) });
      }
    } catch (err) {
      log.warn(`Importancia tanda ${start / CHUNK + 1}`, err);
    }
  });

  const nowMs = Date.now();
  const scored = base.map((c, i) => {
    const s = scores.get(i);
    const impact = s ? s.impact : 50;
    const inPrintFrontPage = s ? s.front : false;
    const editorialScore = computeEditorialScore(c, { impact, inPrintFrontPage, nowMs });
    return { ...c, editorialScore, inPrintFrontPage };
  });

  return scored.sort((a, b) => (b.editorialScore ?? 0) - (a.editorialScore ?? 0));
}
