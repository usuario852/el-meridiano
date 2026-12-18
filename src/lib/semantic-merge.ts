/**
 * Capas 3 y 4 de deduplicación y agrupación semántica (v2.0):
 * - Embeddings multilingües compuestos: `Titular | Entidades | Bajada`.
 * - Guardrail anti-Frankenstein de 3 bandas (NO Union-Find transitivo ciego):
 *     ≥ 0.80 → mismo hecho (fusión directa en ventana de 36 h, incluso ES ⇄ EN ⇄ PT)
 *     0.68–0.79 → fusión SOLO SI comparten ≥1 entidad clave Y están a ≤ 36 h
 *     < 0.68 → eventos distintos (nunca se fusionan)
 *   + Verificación de similitud contra el centroide real del clúster (evita deriva en cadena).
 * - Deduplicación previa contra dossiers ya publicados (últimas 48–72 h) antes de gastar LLM.
 */
import OpenAI from 'openai';
import { countSharedEntities, distinctMediaGroups, distinctOutlets, extractNamedEntities, type ArticleCluster } from '@/lib/news-clusterer';

const EMBEDDING_MODEL = 'text-embedding-3-small';
/** Similitud fuerte (mismo hecho incluso en distintos idiomas). */
export const STRONG_MERGE_THRESHOLD = 0.80;
/** Zona gris: exige al menos 1 entidad compartida para evitar notas Frankenstein. */
export const SEMANTIC_MERGE_THRESHOLD = 0.68;
/** Máximo de artículos por clúster (evita agujeros negros temáticos). */
const MAX_MERGED_ARTICLES = 12;
/** Ventana máxima entre dos notas del mismo hecho: 36 horas. */
const MAX_GAP_MS = 36 * 3_600_000;

export function cosine(a: number[], b: number[]): number {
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

function normalizeVec(v: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i]! * v[i]!;
  const d = Math.sqrt(norm) || 1;
  return v.map((x) => x / d);
}

function mergeCentroids(a: number[], weightA: number, b: number[], weightB: number): number[] {
  const out = new Array<number>(a.length);
  const total = weightA + weightB || 1;
  for (let i = 0; i < a.length; i++) out[i] = (a[i]! * weightA + b[i]! * weightB) / total;
  return normalizeVec(out);
}

function clusterCompositeText(c: ArticleCluster): string {
  const rep = c.articles[0]!;
  const entities = (c.entities ?? extractNamedEntities(`${rep.title} ${rep.leadParagraphs.slice(0, 220)}`)).slice(0, 10);
  const entStr = entities.length ? ` | ${entities.join(', ')}` : '';
  return `${rep.title}${entStr} | ${(rep.leadParagraphs || '').slice(0, 380)}`.slice(0, 700);
}

function newest(c: ArticleCluster): number {
  return Math.max(...c.articles.map((a) => Date.parse(a.publishedAt) || 0));
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!process.env.OPENAI_API_KEY || !texts.length) return [];
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += 512) {
    const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: texts.slice(i, i + 512) });
    vectors.push(...res.data.map((d) => normalizeVec(d.embedding)));
  }
  return vectors;
}

/**
 * Agrupación aglomerativa con centroide y guardrail de entidades (reemplaza Union-Find transitivo).
 * Exportada también como función pura (`clusterVectorsByCentroid`) para pruebas unitarias deterministas.
 */
export function clusterVectorsByCentroid(
  clusters: ArticleCluster[],
  vectors: number[][],
  {
    strongThreshold = STRONG_MERGE_THRESHOLD,
    guardedThreshold = SEMANTIC_MERGE_THRESHOLD,
  }: { strongThreshold?: number; guardedThreshold?: number } = {},
): { clusters: ArticleCluster[]; merges: number } {
  interface Group {
    cluster: ArticleCluster;
    centroid: number[];
    entities: string[];
    newestMs: number;
  }

  const groups: Group[] = clusters.map((c, i) => ({
    cluster: { ...c, articles: [...c.articles] },
    centroid: normalizeVec(vectors[i]!),
    entities: c.entities ?? extractNamedEntities(`${c.articles[0]!.title} ${c.articles[0]!.leadParagraphs.slice(0, 220)}`),
    newestMs: newest(c),
  }));

  // Evaluamos pares candidatos ordenados del más parecido al menos parecido.
  const pairs: Array<[number, number, number]> = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (Math.abs(groups[i]!.newestMs - groups[j]!.newestMs) > MAX_GAP_MS) continue;
      const s = cosine(groups[i]!.centroid, groups[j]!.centroid);
      if (s >= guardedThreshold) pairs.push([s, i, j]);
    }
  }
  pairs.sort((a, b) => b[0] - a[0]);

  const alive = new Array<boolean>(groups.length).fill(true);
  const owner = groups.map((_, i) => i);
  const rootOf = (i: number): number => (owner[i] === i ? i : (owner[i] = rootOf(owner[i]!)));

  let merges = 0;
  for (const [, i, j] of pairs) {
    const a = rootOf(i);
    const b = rootOf(j);
    if (a === b || !alive[a] || !alive[b]) continue;
    const ga = groups[a]!;
    const gb = groups[b]!;
    if (ga.cluster.articles.length + gb.cluster.articles.length > MAX_MERGED_ARTICLES) continue;
    if (Math.abs(ga.newestMs - gb.newestMs) > MAX_GAP_MS) continue;

    // Recalcula similitud ACTUAL entre centroides (impide deriva transitiva A~B~C).
    const sim = cosine(ga.centroid, gb.centroid);
    if (sim < guardedThreshold) continue;
    if (sim < strongThreshold) {
      // Zona gris (0.68–0.79): exige al menos 1 entidad nombrada compartida.
      const shared = countSharedEntities(ga.entities, gb.entities);
      if (shared < 1) continue;
    }

    const [keep, drop] = ga.cluster.articles.length >= gb.cluster.articles.length ? [a, b] : [b, a];
    const gk = groups[keep]!;
    const gd = groups[drop]!;
    gk.centroid = mergeCentroids(gk.centroid, gk.cluster.articles.length, gd.centroid, gd.cluster.articles.length);
    gk.cluster.articles.push(...gd.cluster.articles);
    if (gk.cluster.primaryGeo !== gd.cluster.primaryGeo) gk.cluster.primaryGeo = 'AMBOS';
    gk.entities = [...new Set([...gk.entities, ...gd.entities])].slice(0, 28);
    gk.newestMs = Math.max(gk.newestMs, gd.newestMs);
    owner[drop] = keep;
    alive[drop] = false;
    merges++;
  }

  const merged = groups
    .filter((_, i) => alive[i])
    .map((g) => ({
      ...g.cluster,
      entities: g.entities,
      embedding: g.centroid,
    }));

  merged.sort((x, y) => {
    const gDiff = distinctMediaGroups(y) - distinctMediaGroups(x);
    if (gDiff !== 0) return gDiff;
    const oDiff = distinctOutlets(y) - distinctOutlets(x);
    if (oDiff !== 0) return oDiff;
    return y.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0) - x.articles.reduce((s, a) => s + (a.priorityWeight || 1), 0);
  });

  return { clusters: merged, merges };
}

/** Fusiona clústeres del mismo hecho en varios medios o idiomas sin mezclar sucesos distintos. */
export async function mergeClustersSemantically(
  clusters: ArticleCluster[],
  { threshold = SEMANTIC_MERGE_THRESHOLD }: { threshold?: number } = {},
): Promise<{ clusters: ArticleCluster[]; merges: number }> {
  if (!process.env.OPENAI_API_KEY || clusters.length < 2) return { clusters, merges: 0 };
  const vectors = await embedTexts(clusters.map(clusterCompositeText));
  if (vectors.length !== clusters.length) return { clusters, merges: 0 };
  return clusterVectorsByCentroid(clusters, vectors, { guardedThreshold: threshold });
}

export interface PublishedStub {
  id: string;
  headlineEs: string;
  deckSummaryEs: string;
  editionDate?: string;
}

/**
 * Capa 4 (previa a la síntesis): detecta qué clústeres ya fueron publicados en las últimas 48–72 h.
 * Evita re-escribir noticias de ayer sin evolución nueva y ahorra tokens LLM.
 */
export async function matchClustersAgainstPublished(
  clusters: ArticleCluster[],
  published: PublishedStub[],
  { strongThreshold = 0.78, guardedThreshold = 0.70 }: { strongThreshold?: number; guardedThreshold?: number } = {},
): Promise<Map<number, { dossierIndex: number; score: number }>> {
  const matches = new Map<number, { dossierIndex: number; score: number }>();
  if (!process.env.OPENAI_API_KEY || !clusters.length || !published.length) return matches;

  const missingClusterIdx: number[] = [];
  clusters.forEach((c, i) => {
    if (!c.embedding?.length) missingClusterIdx.push(i);
  });
  const pubTexts = published.map((d) => `${d.headlineEs} | ${extractNamedEntities(d.headlineEs).join(', ')} | ${d.deckSummaryEs.slice(0, 320)}`.slice(0, 650));
  const extraClusterTexts = missingClusterIdx.map((i) => clusterCompositeText(clusters[i]!));

  const allVecs = await embedTexts([...pubTexts, ...extraClusterTexts]);
  const pubVecs = allVecs.slice(0, pubTexts.length);
  const extraVecs = allVecs.slice(pubTexts.length);
  missingClusterIdx.forEach((ci, k) => {
    clusters[ci]!.embedding = extraVecs[k];
  });
  const pubEntities = published.map((d) => extractNamedEntities(`${d.headlineEs} ${d.deckSummaryEs}`));

  for (let ci = 0; ci < clusters.length; ci++) {
    const cVec = clusters[ci]!.embedding;
    if (!cVec) continue;
    const cEnt = clusters[ci]!.entities ?? extractNamedEntities(clusters[ci]!.articles[0]!.title);
    let bestIdx = -1;
    let bestScore = 0;
    for (let pi = 0; pi < pubVecs.length; pi++) {
      const s = cosine(cVec, pubVecs[pi]!);
      if (s < guardedThreshold) continue;
      if (s < strongThreshold && countSharedEntities(cEnt, pubEntities[pi]!) < 1) continue;
      if (s > bestScore) {
        bestScore = s;
        bestIdx = pi;
      }
    }
    if (bestIdx >= 0) matches.set(ci, { dossierIndex: bestIdx, score: bestScore });
  }
  return matches;
}

/**
 * Red de seguridad post-síntesis (v2.0): elimina cualquier duplicado residual entre notas redactadas
 * por modelos distintos (umbral fuerte 0.72, o 0.66–0.72 con ≥2 entidades compartidas).
 */
export async function dedupeDossiers<
  T extends { id: string; headlineEs: string; deckSummaryEs: string; storyTier?: 'A' | 'B' | 'C'; sourceMatrix: Array<{ url: string; outletName: string }> },
>(
  dossiers: T[],
  threshold = 0.72,
): Promise<{ dossiers: T[]; removed: number }> {
  if (!process.env.OPENAI_API_KEY || dossiers.length < 2) return { dossiers, removed: 0 };
  const vectors = await embedTexts(dossiers.map((d) => `${d.headlineEs}. ${d.deckSummaryEs}`.slice(0, 600)));
  if (vectors.length !== dossiers.length) return { dossiers, removed: 0 };
  const entities = dossiers.map((d) => extractNamedEntities(`${d.headlineEs} ${d.deckSummaryEs}`));
  const tierRank = (d: T) => (d.storyTier === 'A' ? 3 : d.storyTier === 'B' ? 2 : 1);
  const strength = (d: T) => new Set(d.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size * 10 + tierRank(d);
  const dropped = new Set<number>();
  const merged = dossiers.map((d) => ({ ...d, sourceMatrix: [...d.sourceMatrix] }));

  for (let i = 0; i < dossiers.length; i++) {
    if (dropped.has(i)) continue;
    for (let j = i + 1; j < dossiers.length; j++) {
      if (dropped.has(j)) continue;
      const s = cosine(vectors[i]!, vectors[j]!);
      const isDup = s >= threshold || (s >= 0.66 && countSharedEntities(entities[i]!, entities[j]!) >= 2);
      if (!isDup) continue;
      const [keep, drop] = strength(merged[i]!) >= strength(merged[j]!) ? [i, j] : [j, i];
      const urls = new Set(merged[keep]!.sourceMatrix.map((src) => src.url));
      merged[keep]!.sourceMatrix.push(...merged[drop]!.sourceMatrix.filter((src) => !urls.has(src.url)));
      dropped.add(drop);
      if (drop === i) break;
    }
  }
  return { dossiers: merged.filter((_, i) => !dropped.has(i)), removed: dropped.size };
}

/** Verifica si una nota nueva del pulso ya existe en la edición de hoy (o en lo recién creado en este pulso). */
export async function findDuplicateDossier(
  candidate: { headlineEs: string; deckSummaryEs: string },
  pool: Array<{ headlineEs: string; deckSummaryEs: string }>,
  threshold = 0.72,
): Promise<number> {
  if (!process.env.OPENAI_API_KEY || !pool.length) return -1;
  const text = (d: { headlineEs: string; deckSummaryEs: string }) => `${d.headlineEs}. ${d.deckSummaryEs}`.slice(0, 600);
  const vectors = await embedTexts([text(candidate), ...pool.map(text)]);
  if (vectors.length !== pool.length + 1) return -1;
  const [first, ...rest] = vectors;
  const candEnt = extractNamedEntities(text(candidate));
  let best = -1;
  let bestScore = 0;
  rest.forEach((v, i) => {
    const s = cosine(first!, v);
    const matches = s >= threshold || (s >= 0.66 && countSharedEntities(candEnt, extractNamedEntities(text(pool[i]!))) >= 2);
    if (matches && s > bestScore) {
      best = i;
      bestScore = s;
    }
  });
  return best;
}
