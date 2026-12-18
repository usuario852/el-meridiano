// src/lib/news-clusterer.ts — Capas 1 y 2 de deduplicación: SimHash 64-bit, entidades/siglas y agrupación léxica ($0).
import crypto from 'crypto';
import type { DossierCategory, GeographyScope } from '@/types/meridiano';

export interface RawArticle {
  outletName: string;
  logoSlug: string;
  url: string;
  title: string;
  leadParagraphs: string;
  publishedAt: string; // ISO
  imageUrl?: string;
  lang: 'ES' | 'EN' | 'PT';
  defaultGeo: GeographyScope;
  defaultCategory: DossierCategory;
  priorityWeight: number;
  isPaywall: boolean;
  /** v2.0: conglomerado editorial para medir corroboración independiente real. */
  mediaGroup?: string;
  /** v2.0: autoridad del medio (60–100). */
  authority?: number;
  /** v2.0: palabras clave provenientes de News Sitemaps o RSS. */
  keywords?: string[];
}

export interface ArticleCluster {
  clusterHash: string;
  primaryGeo: GeographyScope;
  primaryCategory: DossierCategory;
  articles: RawArticle[];
  /** v2.0: entidades/siglas extraídas del clúster (guardrail anti-Frankenstein). */
  entities?: string[];
  /** v2.0: puntaje global calibrado (0–100) calculado en importance.ts y preservado hasta portada. */
  editorialScore?: number;
  /** v2.0: coincide con titular de portada impresa del día. */
  inPrintFrontPage?: boolean;
  /** v2.0: vector centroide normalizado (1536 dims) para dedupe contra DB / pgvector. */
  embedding?: number[];
}

// Stopwords periodísticas ES / EN / PT: palabras genéricas que generan falsos choques léxicos.
const STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'en', 'un', 'una', 'unos', 'unas', 'por', 'para', 'con', 'ante', 'sobre', 'mediante',
  'tras', 'que', 'se', 'su', 'sus', 'al', 'como', 'mas', 'pero', 'esta', 'este', 'estos', 'estas', 'ese', 'esa',
  'son', 'fue', 'fueron', 'sera', 'seran', 'sido', 'esta', 'estan', 'tiene', 'tienen', 'desde', 'hasta', 'entre',
  'segun', 'hace', 'contra', 'donde', 'cuando', 'quien', 'quienes', 'cual', 'cuales', 'todo', 'todos', 'toda',
  'todas', 'otro', 'otra', 'otros', 'otras', 'muy', 'bien', 'solo', 'tambien', 'aunque', 'mientras', 'durante',
  'despues', 'antes', 'ahora', 'hoy', 'ayer', 'manana', 'dijo', 'afirmo', 'senalo', 'indico', 'aseguro', 'explico',
  'anuncio', 'informo', 'reporto', 'advirtio', 'pidio', 'puede', 'pueden', 'podria', 'podrian', 'debe', 'deben',
  'nuevo', 'nueva', 'nuevos', 'nuevas', 'mayor', 'menor', 'gran', 'parte', 'caso', 'anos', 'meses', 'dias', 'horas',
  'millones', 'miles', 'ciento', 'pais', 'paises', 'mundo', 'noticia', 'noticias', 'ultimo', 'ultima', 'ultimas',
  'the', 'of', 'in', 'to', 'and', 'for', 'on', 'with', 'that', 'this', 'from', 'have', 'has', 'had', 'will', 'would',
  'could', 'should', 'after', 'before', 'over', 'under', 'into', 'about', 'their', 'they', 'them', 'there', 'where',
  'which', 'while', 'when', 'what', 'says', 'said', 'told', 'more', 'most', 'some', 'than', 'then', 'also', 'just',
  'been', 'being', 'were', 'amid', 'news', 'report', 'reports', 'year', 'years', 'today', 'says', 'new', 'first',
  'pelo', 'pela', 'pelos', 'pelas', 'mais', 'como', 'para', 'entre', 'sobre', 'apos', 'diz', 'disse', 'pode',
]);

/** Siglas de 2–3 letras de alto valor periodístico que nunca deben descartarse por longitud. */
const KEY_SHORT_TOKENS = new Set([
  'bcp', 'bvl', 'sbs', 'smv', 'mef', 'igp', 'pcm', 'jne', 'jnj', 'tc', 'pj', 'afp', 'onp', 'igv', 'pbi', 'pib',
  'ipc', 'uit', 'ruc', 'fed', 'fmi', 'bce', 'onu', 'oea', 'ue', 'g20', 'g7', 'ia', 'ai', 'f1', 'nba', 'ufc', 'atp',
  'cs2', 'lol', 'btc', 'eth', 'pen', 'usd', 'eur', 'wti', 'glp', 'oxi', 'mtc', 'mp', 'ftc', 'sec', 'oms', 'who',
  'bbva', 'ifs', 'bap', 'bns', 'usa', 'uk', 'cn', 'pe', 'cl', 'co', 'ar', 'br', 'mx', 'ec', 've', 'bo', 'uy',
]);

const ENTITY_STOP = new Set([
  'El', 'La', 'Los', 'Las', 'Un', 'Una', 'En', 'De', 'Del', 'Al', 'Por', 'Para', 'Con', 'Sin', 'Sobre', 'Tras',
  'Ante', 'Bajo', 'Entre', 'Desde', 'Hasta', 'Hacia', 'Según', 'Como', 'Más', 'Pero', 'Porque', 'Cuando', 'Donde',
  'Que', 'Quién', 'Qué', 'Cómo', 'Cuál', 'Este', 'Esta', 'Estos', 'Estas', 'Ese', 'Esa', 'Hoy', 'Ayer', 'Mañana',
  'The', 'And', 'For', 'With', 'From', 'That', 'This', 'After', 'Over', 'Into', 'Amid', 'Why', 'How', 'What', 'Who',
  'New', 'Breaking', 'Live', 'Update', 'Opinion', 'Analysis', 'Editorial', 'Video', 'Foto', 'Fotos', 'Última',
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo',
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre',
  'Perú', 'Peru', 'Lima', 'Mundo', 'Gobierno', 'Estado', 'País', 'Nacional', 'Internacional',
]);

function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Extrae tokens significativos preservando siglas críticas de 2–3 letras (BCP, BVL, MEF, SBS, AFP, IA, F1...)
 * y cifras numéricas distintivas.
 */
export function extractSignificantTokens(text: string): Set<string> {
  const clean = stripDiacritics(text).toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const out = new Set<string>();
  for (const word of clean.split(/\s+/)) {
    if (!word) continue;
    if (KEY_SHORT_TOKENS.has(word)) {
      out.add(word);
      continue;
    }
    // Cifras de ≥2 dígitos (excepto años 19xx/20xx que son ruido transversal).
    if (/^\d{2,}$/.test(word) && !/^(19|20)\d{2}$/.test(word)) {
      out.add(word);
      continue;
    }
    if (word.length >= 4 && !STOPWORDS.has(word)) {
      out.add(word);
    }
  }
  return out;
}

/**
 * Extrae entidades nombradas ligeras (siglas en mayúscula, nombres propios multi-palabra y cifras con unidad)
 * para el guardrail anti-Frankenstein en la agrupación semántica ($0, determinista).
 */
export function extractNamedEntities(text: string): string[] {
  const entities = new Set<string>();
  // 1. Siglas en mayúsculas de 2–6 caracteres (BCRP, BCP, MEF, JNJ, FTC, UEFA, OPEP, etc.)
  for (const m of text.matchAll(/\b[A-ZÁÉÍÓÚÑ]{2,6}(?:\d{1,2})?\b/g)) {
    const raw = m[0]!;
    if (ENTITY_STOP.has(raw)) continue;
    const norm = stripDiacritics(raw).toLowerCase();
    if (norm.length >= 2 && !STOPWORDS.has(norm)) entities.add(norm);
  }
  // 2. Nombres propios capitalizados dentro de la oración (1 a 3 palabras)
  for (const m of text.matchAll(/(?:^|[\s«"'(¿¡,:;—–-])([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}(?:\s+(?:de|del|la|las|los)?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}){0,2})/g)) {
    const phrase = m[1]!.trim();
    if (ENTITY_STOP.has(phrase)) continue;
    const norm = stripDiacritics(phrase).toLowerCase();
    if (norm.length >= 4 && !STOPWORDS.has(norm)) {
      entities.add(norm);
      // También añade apellidos/palabras principales de ≥4 letras dentro de frases de 2+ palabras.
      const parts = norm.split(/\s+/).filter((p) => p.length >= 4 && !STOPWORDS.has(p));
      if (parts.length > 1) parts.forEach((p) => entities.add(p));
    }
  }
  // 3. Cifras distintivas con %, montos o marcadores (ej. 50.2%, 415-5, 2,600)
  for (const m of text.matchAll(/\b\d+(?:[.,]\d+)?%|\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{2,3}-\d{1,3}\b/g)) {
    entities.add(m[0]!.replace(/,/g, ''));
  }
  return [...entities].slice(0, 24);
}

/** Cantidad de entidades compartidas entre dos conjuntos (permite coincidencia por sub-token clave). */
export function countSharedEntities(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let shared = 0;
  for (const e of a) {
    if (setB.has(e)) shared++;
  }
  return shared;
}

// ---------------------------------------------------------------------------
// Capa 2: SimHash 64-bit para detección instantánea de cables sindicados ($0)
// ---------------------------------------------------------------------------
const tokenHashCache = new Map<string, bigint>();

function hash64(token: string): bigint {
  let cached = tokenHashCache.get(token);
  if (cached !== undefined) return cached;
  const buf = crypto.createHash('sha256').update(token).digest();
  cached = buf.readBigUInt64BE(0);
  if (tokenHashCache.size < 20_000) tokenHashCache.set(token, cached);
  return cached;
}

export function computeSimHash64(text: string): bigint {
  const tokens = [...extractSignificantTokens(text)];
  if (!tokens.length) return BigInt(0);
  const weights = new Int32Array(64);
  for (const t of tokens) {
    const h = hash64(t);
    const w = KEY_SHORT_TOKENS.has(t) || /\d/.test(t) ? 2 : 1;
    for (let bit = 0; bit < 64; bit++) {
      if ((h >> BigInt(bit)) & BigInt(1)) weights[bit]! += w;
      else weights[bit]! -= w;
    }
  }
  let fp = BigInt(0);
  for (let bit = 0; bit < 64; bit++) {
    if (weights[bit]! > 0) fp |= BigInt(1) << BigInt(bit);
  }
  return fp;
}

export function hammingDistance64(a: bigint, b: bigint): number {
  let x = a ^ b;
  let count = 0;
  while (x > BigInt(0)) {
    x &= x - BigInt(1);
    count++;
  }
  return count;
}

// Similitud de Jaccard ponderada por titular, cuerpo y entidades nombradas
function setJaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter || 1;
  return inter / union;
}

export function computeArticleSimilarity(titleA: string, bodyA: string, titleB: string, bodyB: string): number {
  const tokensTitleA = extractSignificantTokens(titleA);
  const tokensTitleB = extractSignificantTokens(titleB);
  const hasBodies = bodyA.trim().length > 40 && bodyB.trim().length > 40;
  if (!hasBodies) return setJaccard(tokensTitleA, tokensTitleB);
  const tokensBodyA = extractSignificantTokens(`${titleA} ${bodyA.slice(0, 450)}`);
  const tokensBodyB = extractSignificantTokens(`${titleB} ${bodyB.slice(0, 450)}`);
  return 0.65 * setJaccard(tokensTitleA, tokensTitleB) + 0.35 * setJaccard(tokensBodyA, tokensBodyB);
}

/** Hash semántico estable de un titular: 6 tokens significativos ordenados → sha256 (16 hex). */
export function semanticHashForTitle(title: string): string {
  const sortedCoreTokens = [...extractSignificantTokens(title)].sort().slice(0, 6).join('-');
  return crypto.createHash('sha256').update(sortedCoreTokens).digest('hex').slice(0, 16);
}

const MAX_CLUSTER_ARTICLES = 12;
const MAX_LEXICAL_GAP_MS = 36 * 3_600_000;

interface PrecomputedArticle {
  article: RawArticle;
  timeMs: number;
  simHash: bigint;
  titleTokens: Set<string>;
  bodyTokens: Set<string>;
  hasBody: boolean;
}

export function clusterRawArticles(rawArticles: RawArticle[], similarityThreshold = 0.30): ArticleCluster[] {
  const clusters: ArticleCluster[] = [];
  const clusterReps: PrecomputedArticle[][] = [];
  // Índice invertido token → índices de clústeres candidatos (reduce O(N²) a casi O(N) en 2,000+ artículos).
  const inverted = new Map<string, number[]>();

  for (const article of rawArticles) {
    const timeMs = Date.parse(article.publishedAt) || Date.now();
    const titleTokens = extractSignificantTokens(article.title);
    const hasBody = (article.leadParagraphs?.trim().length ?? 0) > 40;
    const bodyTokens = hasBody ? extractSignificantTokens(`${article.title} ${article.leadParagraphs.slice(0, 450)}`) : titleTokens;
    const simHash = computeSimHash64(`${article.title} ${article.leadParagraphs.slice(0, 350)}`);
    const prep: PrecomputedArticle = { article, timeMs, simHash, titleTokens, bodyTokens, hasBody };

    // Solo inspecciona clústeres que comparten al menos 1 token significativo del titular.
    const candidateIds = new Set<number>();
    for (const tok of titleTokens) {
      const list = inverted.get(tok);
      if (list) for (const ci of list) candidateIds.add(ci);
    }

    let matchedIndex = -1;
    let bestScore = 0;

    for (const ci of candidateIds) {
      const cluster = clusters[ci]!;
      if (cluster.articles.length >= MAX_CLUSTER_ARTICLES) continue;
      const reps = clusterReps[ci]!;
      const repTime = reps[0]!.timeMs;
      if (Math.abs(timeMs - repTime) > MAX_LEXICAL_GAP_MS) continue;

      // Capa 2 rápida: clon sindicado por SimHash (Hamming ≤ 3 en ventana de 24 h).
      if (Math.abs(timeMs - repTime) <= 24 * 3_600_000) {
        const isClone = reps.some((r) => r.simHash !== BigInt(0) && simHash !== BigInt(0) && hammingDistance64(simHash, r.simHash) <= 3);
        if (isClone) {
          matchedIndex = ci;
          bestScore = 1;
          break;
        }
      }

      let localBest = 0;
      for (const r of reps) {
        const tSim = setJaccard(titleTokens, r.titleTokens);
        const s = hasBody && r.hasBody ? 0.65 * tSim + 0.35 * setJaccard(bodyTokens, r.bodyTokens) : tSim;
        if (s > localBest) localBest = s;
      }
      if (localBest >= similarityThreshold && localBest > bestScore) {
        bestScore = localBest;
        matchedIndex = ci;
      }
    }

    if (matchedIndex >= 0) {
      const target = clusters[matchedIndex]!;
      target.articles.push(article);
      if (clusterReps[matchedIndex]!.length < 3) {
        clusterReps[matchedIndex]!.push(prep);
        for (const tok of titleTokens) {
          const list = inverted.get(tok);
          if (list) {
            if (!list.includes(matchedIndex)) list.push(matchedIndex);
          } else {
            inverted.set(tok, [matchedIndex]);
          }
        }
      }
      if (target.primaryGeo !== article.defaultGeo) target.primaryGeo = 'AMBOS';
    } else {
      const idx = clusters.length;
      clusters.push({
        clusterHash: semanticHashForTitle(article.title),
        primaryGeo: article.defaultGeo,
        primaryCategory: article.defaultCategory,
        articles: [article],
      });
      clusterReps.push([prep]);
      for (const tok of titleTokens) {
        const list = inverted.get(tok);
        if (list) list.push(idx);
        else inverted.set(tok, [idx]);
      }
    }
  }

  for (const c of clusters) {
    const sample = c.articles.slice(0, 4).map((a) => `${a.title} ${a.leadParagraphs.slice(0, 220)}`).join(' ');
    c.entities = extractNamedEntities(sample);
  }

  // Orden inicial: grupos independientes → medios distintos → autoridad/peso acumulado.
  return clusters.sort((a, b) => {
    const gDiff = distinctMediaGroups(b) - distinctMediaGroups(a);
    if (gDiff !== 0) return gDiff;
    const oDiff = distinctOutlets(b) - distinctOutlets(a);
    if (oDiff !== 0) return oDiff;
    const weightA = a.articles.reduce((sum, item) => sum + (item.priorityWeight || 1), 0);
    const weightB = b.articles.reduce((sum, item) => sum + (item.priorityWeight || 1), 0);
    return weightB - weightA;
  });
}

/** Número de medios distintos dentro de un clúster (sin sufijo de sección). */
export function distinctOutlets(cluster: ArticleCluster): number {
  return new Set(cluster.articles.map((a) => a.outletName.replace(/\s*\(.*\)$/, ''))).size;
}

/** Número de grupos editoriales independientes (evita inflar con filiales del mismo grupo). */
export function distinctMediaGroups(cluster: ArticleCluster): number {
  return new Set(cluster.articles.map((a) => a.mediaGroup || a.outletName.replace(/\s*\(.*\)$/, '').toLowerCase())).size;
}
