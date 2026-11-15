// src/lib/news-clusterer.ts — Pre-agrupación y deduplicación matemática (MD #5 §4). Costo $0.00.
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
  lang: 'ES' | 'EN';
  defaultGeo: GeographyScope;
  defaultCategory: DossierCategory;
  priorityWeight: number;
  isPaywall: boolean;
}

export interface ArticleCluster {
  clusterHash: string;
  primaryGeo: GeographyScope;
  primaryCategory: DossierCategory;
  articles: RawArticle[];
}

const STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'en', 'un', 'una', 'por', 'para', 'con', 'ante', 'sobre',
  'tras', 'que', 'se', 'su', 'al', 'como', 'mas', 'pero', 'the', 'of', 'in', 'to', 'and', 'for', 'on', 'with'
]);

export function extractSignificantTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // Quita tildes para comparar limpio
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 3 && !STOPWORDS.has(word))
  );
}

// Similitud de Jaccard ponderada por entidades propias y cifras
export function computeArticleSimilarity(titleA: string, bodyA: string, titleB: string, bodyB: string): number {
  const tokensTitleA = extractSignificantTokens(titleA);
  const tokensTitleB = extractSignificantTokens(titleB);
  const tokensBodyA = extractSignificantTokens(titleA + ' ' + bodyA.slice(0, 400));
  const tokensBodyB = extractSignificantTokens(titleB + ' ' + bodyB.slice(0, 400));

  const intersectionTitle = [...tokensTitleA].filter(x => tokensTitleB.has(x)).length;
  const unionTitle = new Set([...tokensTitleA, ...tokensTitleB]).size || 1;

  const intersectionBody = [...tokensBodyA].filter(x => tokensBodyB.has(x)).length;
  const unionBody = new Set([...tokensBodyA, ...tokensBodyB]).size || 1;

  return (0.65 * (intersectionTitle / unionTitle)) + (0.35 * (intersectionBody / unionBody));
}

/** Hash semántico estable de un titular: 6 tokens significativos ordenados → sha256 (16 hex). */
export function semanticHashForTitle(title: string): string {
  const sortedCoreTokens = [...extractSignificantTokens(title)].sort().slice(0, 6).join('-');
  return crypto.createHash('sha256').update(sortedCoreTokens).digest('hex').slice(0, 16);
}

export function clusterRawArticles(rawArticles: RawArticle[], similarityThreshold = 0.28): ArticleCluster[] {
  const clusters: ArticleCluster[] = [];

  for (const article of rawArticles) {
    let matchedCluster: ArticleCluster | null = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      const rep = cluster.articles[0]!;
      const score = computeArticleSimilarity(
        article.title, article.leadParagraphs || '',
        rep.title, rep.leadParagraphs || ''
      );
      if (score >= similarityThreshold && score > bestScore) {
        bestScore = score;
        matchedCluster = cluster;
      }
    }

    if (matchedCluster) {
      matchedCluster.articles.push(article);
      // Si un clúster mezcla medios de Perú y del Mundo, se marca como 'AMBOS'
      if (matchedCluster.primaryGeo !== article.defaultGeo) {
        matchedCluster.primaryGeo = 'AMBOS';
      }
    } else {
      clusters.push({
        clusterHash: semanticHashForTitle(article.title),
        primaryGeo: article.defaultGeo,
        primaryCategory: article.defaultCategory,
        articles: [article]
      });
    }
  }

  // Ordenar clústeres por cantidad de medios que cubren la noticia * peso de prioridad (Bloomberg Línea primero)
  return clusters.sort((a, b) => {
    const weightA = a.articles.reduce((sum, item) => sum + (item.priorityWeight || 1), 0);
    const weightB = b.articles.reduce((sum, item) => sum + (item.priorityWeight || 1), 0);
    return weightB - weightA;
  });
}

/** Número de medios distintos dentro de un clúster (no artículos: un medio puede aportar dos notas). */
export function distinctOutlets(cluster: ArticleCluster): number {
  return new Set(cluster.articles.map((a) => a.outletName.replace(/\s*\(.*\)$/, ''))).size;
}
