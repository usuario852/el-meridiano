/**
 * Segunda pasada de agrupación por significado (v1.3). El Jaccard léxico de news-clusterer.ts
 * solo une titulares con las mismas palabras: «BCRP sube la tasa» y «El Banco Central eleva su
 * referencia» quedaban separados, y un mismo hecho en español e inglés jamás se unía.
 *
 * Aquí se embebe el titular + bajada de cada clúster (text-embedding-3-small, multilingüe; menos
 * de un centavo por edición) y se fusionan los clústeres cuya similitud coseno supera el umbral,
 * con unión transitiva (union-find). Si no hay OPENAI_API_KEY o la API falla, se devuelven los
 * clústeres léxicos intactos: la edición nunca depende de este paso.
 */
import OpenAI from 'openai';
import type { ArticleCluster } from '@/lib/news-clusterer';

const EMBEDDING_MODEL = 'text-embedding-3-small';
/** Calibrado para titulares de prensa: ≥ 0.62 es el mismo hecho; por debajo, solo el mismo tema. */
export const SEMANTIC_MERGE_THRESHOLD = 0.62;
/** Un clúster fusionado nunca supera este tamaño (evita «agujeros negros» temáticos). */
const MAX_MERGED_ARTICLES = 14;
/** Ventana: dos notas separadas por más de 72 h no son el mismo hecho. */
const MAX_GAP_MS = 72 * 3_600_000;

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

function textOf(c: ArticleCluster): string {
  const rep = c.articles[0]!;
  return `${rep.title}. ${(rep.leadParagraphs || '').slice(0, 300)}`;
}

function newest(c: ArticleCluster): number {
  return Math.max(...c.articles.map((a) => Date.parse(a.publishedAt) || 0));
}

/** Fusiona clústeres que cuentan el mismo hecho con otras palabras u otro idioma. */
export async function mergeClustersSemantically(
  clusters: ArticleCluster[],
  { threshold = SEMANTIC_MERGE_THRESHOLD }: { threshold?: number } = {},
): Promise<{ clusters: ArticleCluster[]; merges: number }> {
  if (!process.env.OPENAI_API_KEY || clusters.length < 2) return { clusters, merges: 0 };
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const vectors: number[][] = [];
  for (let i = 0; i < clusters.length; i += 512) {
    const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: clusters.slice(i, i + 512).map(textOf) });
    vectors.push(...res.data.map((d) => d.embedding));
  }

  // Union-find sobre pares por encima del umbral, del más parecido al menos parecido.
  const parent = clusters.map((_, i) => i);
  const size = clusters.map((c) => c.articles.length);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const pairs: Array<[number, number, number]> = [];
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      if (Math.abs(newest(clusters[i]!) - newest(clusters[j]!)) > MAX_GAP_MS) continue;
      const s = cosine(vectors[i]!, vectors[j]!);
      if (s >= threshold) pairs.push([s, i, j]);
    }
  }
  pairs.sort((a, b) => b[0] - a[0]);
  let merges = 0;
  for (const [, i, j] of pairs) {
    const a = find(i);
    const b = find(j);
    if (a === b || size[a]! + size[b]! > MAX_MERGED_ARTICLES) continue;
    const [keep, drop] = size[a]! >= size[b]! ? [a, b] : [b, a];
    parent[drop] = keep;
    size[keep] = size[keep]! + size[drop]!;
    merges++;
  }

  const groups = new Map<number, ArticleCluster>();
  clusters.forEach((c, i) => {
    const root = find(i);
    const target = groups.get(root);
    if (!target) {
      groups.set(root, { ...c, articles: [...c.articles] });
      return;
    }
    target.articles.push(...c.articles);
    if (target.primaryGeo !== c.primaryGeo) target.primaryGeo = 'AMBOS';
  });

  const merged = [...groups.values()];
  // Mismo orden que el clusterer léxico: peso de prioridad acumulado.
  merged.sort((x, y) => y.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0) - x.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0));
  return { clusters: merged, merges };
}

/**
 * v1.5 · Deduplicación después de redactar. Dos clústeres del mismo hecho (por ejemplo, notas de la
 * mañana y de la noche que no se unieron) acababan como dos dossiers casi idénticos en portada.
 * Se comparan titular + bajada ya escritos; si se parecen (≥ 0.75, calibrado con la edición del 17/11), queda la nota con más medios,
 * de mayor nivel, y suma las fuentes de la otra. Si falla la API, no se toca nada.
 */
export async function dedupeDossiers<T extends { id: string; headlineEs: string; deckSummaryEs: string; storyTier?: 'A' | 'B' | 'C'; sourceMatrix: Array<{ url: string; outletName: string }> }>(
  dossiers: T[],
  threshold = 0.75,
): Promise<{ dossiers: T[]; removed: number }> {
  if (!process.env.OPENAI_API_KEY || dossiers.length < 2) return { dossiers, removed: 0 };
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: dossiers.map((d) => `${d.headlineEs}. ${d.deckSummaryEs}`.slice(0, 600)) });
  const vectors = res.data.map((x) => x.embedding);
  const tierRank = (d: T) => (d.storyTier === 'A' ? 3 : d.storyTier === 'B' ? 2 : 1);
  const strength = (d: T) => new Set(d.sourceMatrix.map((s) => s.outletName)).size * 10 + tierRank(d);
  const dropped = new Set<number>();
  const merged = dossiers.map((d) => ({ ...d, sourceMatrix: [...d.sourceMatrix] }));
  for (let i = 0; i < dossiers.length; i++) {
    if (dropped.has(i)) continue;
    for (let j = i + 1; j < dossiers.length; j++) {
      if (dropped.has(j) || cosine(vectors[i]!, vectors[j]!) < threshold) continue;
      const [keep, drop] = strength(merged[i]!) >= strength(merged[j]!) ? [i, j] : [j, i];
      const urls = new Set(merged[keep]!.sourceMatrix.map((s) => s.url));
      merged[keep]!.sourceMatrix.push(...merged[drop]!.sourceMatrix.filter((s) => !urls.has(s.url)));
      dropped.add(drop);
      if (drop === i) break;
    }
  }
  return { dossiers: merged.filter((_, i) => !dropped.has(i)), removed: dropped.size };
}

/**
 * v1.6 · ¿La nota nueva del pulso ya existe en la edición de hoy? Devuelve el índice de la nota de
 * hoy más parecida si pasa el umbral de `dedupeDossiers`; si no hay API o falla, -1 (se publica).
 */
export async function findDuplicateDossier(
  candidate: { headlineEs: string; deckSummaryEs: string },
  pool: Array<{ headlineEs: string; deckSummaryEs: string }>,
  threshold = 0.75,
): Promise<number> {
  if (!process.env.OPENAI_API_KEY || !pool.length) return -1;
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const text = (d: { headlineEs: string; deckSummaryEs: string }) => `${d.headlineEs}. ${d.deckSummaryEs}`.slice(0, 600);
  const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: [text(candidate), ...pool.map(text)] });
  const [first, ...rest] = res.data.map((x) => x.embedding);
  let best = -1;
  let bestScore = threshold;
  rest.forEach((v, i) => {
    const s = cosine(first!, v);
    if (s >= bestScore) {
      best = i;
      bestScore = s;
    }
  });
  return best;
}
