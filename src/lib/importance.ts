/**
 * Importancia del día (v1.5, PLAN_V1.5.md §3): qué es realmente lo más importante hoy.
 *
 * Señales que pidió el editor:
 *   1. Portadas impresas del día: Gemini (visión, gratis) lee los titulares de tapa del quiosco.
 *   2. Impacto en el Perú: Groq califica cada hecho de 0 a 100 según cuánto afecta a los peruanos.
 * Más una señal de respaldo: cuántos medios distintos cubren el hecho.
 *
 * Si la IA falla, se mantiene el orden por número de medios (nunca se cae la edición).
 */
import type { EditionMasterPayload } from '@/types/meridiano';
import { distinctOutlets, type ArticleCluster } from '@/lib/news-clusterer';
import { structured } from '@/lib/llm-router';
import { fetchWithTimeout, type RunLog } from '@/lib/net';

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

/** Lee los titulares de tapa de cada portada impresa (máx. 6 por diario). Devuelve las portadas con `mainHeadline`. */
export async function readFrontPages(covers: Cover[], log: RunLog): Promise<{ covers: Cover[]; headlines: string[] }> {
  const headlines: string[] = [];
  const out: Cover[] = [];
  for (const cover of covers) {
    try {
      const res = await fetchWithTimeout(cover.coverImageUrl, { headers: { Referer: 'https://es.kiosko.net/' } }, 15_000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
      const { data } = await structured<{ titulares: string[] }>('vision', {
        system: 'Eres un editor que lee portadas impresas de diarios. Devuelve solo lo que está impreso, sin inventar.',
        user: [
          { type: 'text', text: `Portada impresa de hoy de ${cover.outletName} (${cover.country}). Lista sus titulares de tapa en orden de importancia visual (el más grande primero), máximo 6, copiados tal cual en su idioma.` },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
        ],
        schema: HEADLINES_SCHEMA,
        maxTokens: 1500,
      });
      const clean = data.titulares.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 8).slice(0, 6);
      headlines.push(...clean.map((t) => `${cover.outletName}: ${t}`));
      out.push({ ...cover, mainHeadline: clean[0] ?? '' });
    } catch (err) {
      log.warn(`Portada ${cover.outletName}`, err);
      out.push(cover);
    }
  }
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

const SCORE_SYSTEM = `Eres el director de un diario peruano de alcance nacional. Calificas qué noticias del día importan más a los peruanos en general.
Para cada hecho devuelve:
- "impactoPeru" de 0 a 100: cuánto afecta a muchas personas en el Perú (bolsillo, leyes, seguridad, salud, servicios, política nacional, desastres, deporte de selección o clubes grandes). Un hecho mundial puede puntuar alto si cambia algo para los peruanos (precios, migración, comercio, guerra mayor). Rumores, farándula menor, notas de servicio y contenido promocional puntúan bajo.
- "enPortadaImpresa": true si el hecho coincide con alguno de los TITULARES DE PORTADA IMPRESA de hoy.
Copia el número "i" de cada hecho. Califica todos los hechos.`;

/**
 * Ordena los clústeres por importancia: 55% impacto en el Perú + 25% portada impresa + 20% medios.
 * Evalúa como mucho `pool` candidatos (los de más medios primero) en tandas pequeñas, que caben
 * en la cuota gratuita de Groq.
 */
export async function rankByImportance<T extends ArticleCluster>(clusters: T[], frontHeadlines: string[], log: RunLog, pool = 240): Promise<T[]> {
  const weight = (c: ArticleCluster) => c.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0);
  const base = [...clusters].sort((a, b) => distinctOutlets(b) - distinctOutlets(a) || weight(b) - weight(a)).slice(0, pool);
  const scores = new Map<number, { impact: number; front: boolean }>();
  const CHUNK = 60;
  for (let start = 0; start < base.length; start += CHUNK) {
    const slice = base.slice(start, start + CHUNK);
    try {
      const { data } = await structured<{ notas: Array<{ i: number; impactoPeru: number; enPortadaImpresa: boolean }> }>('classify', {
        system: SCORE_SYSTEM,
        user: [
          `[TITULARES DE PORTADA IMPRESA DE HOY]:\n${frontHeadlines.length ? frontHeadlines.join('\n') : '(no disponibles hoy)'}`,
          `[HECHOS]:\n${slice.map((c, k) => `${start + k}. ${c.articles[0]?.title ?? ''} — ${distinctOutlets(c)} medio(s)`).join('\n')}`,
        ].join('\n\n'),
        schema: SCORE_SCHEMA,
        maxTokens: 6000,
      });
      for (const n of data.notas) if (Number.isInteger(n.i)) scores.set(n.i, { impact: Math.max(0, Math.min(100, n.impactoPeru)), front: Boolean(n.enPortadaImpresa) });
    } catch (err) {
      log.warn(`Importancia tanda ${start / CHUNK + 1}`, err);
    }
  }
  if (!scores.size) return base;
  const final = (c: T, i: number) => {
    const s = scores.get(i);
    const outlets = (Math.min(distinctOutlets(c), 6) / 6) * 100;
    return s ? 0.55 * s.impact + 0.25 * (s.front ? 100 : 0) + 0.2 * outlets : 0.2 * outlets;
  };
  return base
    .map((c, i) => ({ c, score: final(c, i) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
}
