/**
 * Recolector de prensa (MD #5 §2): RSS/Atom de la whitelist, Guardian Open Platform y extractor
 * profundo con validación de fotografía periodística real (>15 KB).
 */
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import { OFFICIAL_NEWS_FEEDS, isBlacklistedUrl, type NewsFeedConfig } from '@/config/news-sources';
import type { RawArticle } from '@/lib/news-clusterer';
import { resolveLogoPath } from '@/lib/logos';
import { fetchJson, fetchText, fetchViaJina, fetchWithTimeout, type RunLog } from '@/lib/net';

type FeedItem = {
  title?: string;
  link?: string;
  isoDate?: string;
  pubDate?: string;
  contentSnippet?: string;
  content?: string;
  summary?: string;
  enclosure?: { url?: string; type?: string };
  mediaContent?: Array<{ $?: { url?: string; medium?: string } }>;
  mediaThumbnail?: { $?: { url?: string } };
};

const parser: Parser<Record<string, unknown>, FeedItem> = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
});

function stripHtml(html: string): string {
  return cheerio.load(`<div>${html}</div>`)('div').text().replace(/\s+/g, ' ').trim();
}

function itemImage(item: FeedItem): string | undefined {
  const media = item.mediaContent?.find((m) => m.$?.url && (m.$.medium ?? 'image') === 'image')?.$?.url;
  if (media) return media;
  if (item.enclosure?.url && (item.enclosure.type ?? 'image').startsWith('image')) return item.enclosure.url;
  return item.mediaThumbnail?.$?.url;
}

function toRawArticle(feed: NewsFeedConfig, item: FeedItem): RawArticle | null {
  const url = item.link?.trim();
  // Google News (medios sin RSS propio) añade « - Medio» al titular y no trae bajada útil.
  const viaGoogleNews = feed.rssUrl.includes('news.google.com');
  const rawTitle = item.title?.replace(/\s+/g, ' ').trim();
  const title = viaGoogleNews ? rawTitle?.replace(/\s+-\s+[^-]+$/, '') : rawTitle;
  const published = item.isoDate ?? item.pubDate;
  if (!url || !title || !published || isBlacklistedUrl(url)) return null;
  const publishedAt = new Date(published);
  if (Number.isNaN(publishedAt.getTime())) return null;
  const lead = viaGoogleNews ? '' : item.contentSnippet?.trim() || stripHtml(item.content ?? item.summary ?? '');
  return {
    outletName: feed.outletName,
    logoSlug: resolveLogoPath(feed.logoSlug) ?? feed.logoSlug,
    url,
    title,
    leadParagraphs: lead.slice(0, 1600),
    publishedAt: publishedAt.toISOString(),
    imageUrl: itemImage(item),
    lang: feed.lang,
    defaultGeo: feed.defaultGeo,
    defaultCategory: feed.defaultCategory,
    priorityWeight: feed.priorityWeight,
    isPaywall: feed.isPaywall,
  };
}

async function fetchFeed(feed: NewsFeedConfig): Promise<RawArticle[]> {
  const xml = await fetchText(feed.rssUrl, { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } }, 15_000);
  const parsed = await parser.parseString(xml);
  return parsed.items.map((item) => toRawArticle(feed, item)).filter((a): a is RawArticle => a !== null);
}

interface GuardianResult {
  webUrl: string;
  webPublicationDate: string;
  sectionId: string;
  fields?: { headline?: string; trailText?: string; bodyText?: string; thumbnail?: string };
}

async function fetchGuardian(): Promise<RawArticle[]> {
  const key = process.env.GUARDIAN_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ response: { results: GuardianResult[] } }>(
    `https://content.guardianapis.com/search?section=world|business|technology&show-fields=headline,trailText,bodyText,thumbnail&page-size=15&api-key=${key}`,
  );
  return data.response.results.map((r) => ({
    outletName: 'The Guardian',
    logoSlug: resolveLogoPath('/logos/the-guardian.svg') ?? '/logos/the-guardian.svg',
    url: r.webUrl,
    title: r.fields?.headline ?? '',
    leadParagraphs: (r.fields?.bodyText ?? stripHtml(r.fields?.trailText ?? '')).slice(0, 1600),
    publishedAt: new Date(r.webPublicationDate).toISOString(),
    imageUrl: r.fields?.thumbnail,
    lang: 'EN' as const,
    defaultGeo: 'MUNDO' as const,
    defaultCategory: r.sectionId === 'world' ? ('POLITICA' as const) : ('ECONOMIA' as const),
    priorityWeight: 1.7,
    isPaywall: false,
  }));
}

export interface PressCollectorResult {
  articles: RawArticle[];
  feedStats: Array<{ outletName: string; items: number; error?: string }>;
}

/** Descarga todos los feeds en paralelo y devuelve los artículos publicados en la ventana indicada. */
export async function collectPress({ sinceMinutes, log }: { sinceMinutes: number; log: RunLog }): Promise<PressCollectorResult> {
  const cutoff = Date.now() - sinceMinutes * 60_000;
  const results = await Promise.allSettled([...OFFICIAL_NEWS_FEEDS.map(fetchFeed), fetchGuardian()]);
  const feedStats: PressCollectorResult['feedStats'] = [];
  const seen = new Set<string>();
  const articles: RawArticle[] = [];

  results.forEach((result, index) => {
    const outletName = OFFICIAL_NEWS_FEEDS[index]?.outletName ?? 'The Guardian (API)';
    if (result.status === 'rejected') {
      log.warn(`RSS ${outletName}`, result.reason);
      feedStats.push({ outletName, items: 0, error: String((result.reason as Error).message ?? result.reason) });
      return;
    }
    const fresh = result.value.filter((a) => Date.parse(a.publishedAt) >= cutoff);
    feedStats.push({ outletName, items: fresh.length });
    for (const article of fresh) {
      const key = article.url.split('?')[0]!;
      if (seen.has(key)) continue;
      seen.add(key);
      articles.push(article);
    }
  });

  articles.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { articles, feedStats };
}

// ---------------------------------------------------------------------------
// §2.3 Extractor profundo y validador de fotografía periodística
// ---------------------------------------------------------------------------

const GENERIC_IMAGE_WORDS = ['logo', 'default', 'placeholder', 'avatar', '1x1'];

/** Acepta una foto solo si no es genérica y pesa más de 15 KB (HEAD, o GET si el servidor no informa tamaño). */
export async function validateRealPressPhoto(imageUrl: string | undefined): Promise<boolean> {
  if (!imageUrl || !/^https?:\/\//.test(imageUrl)) return false;
  const lower = imageUrl.toLowerCase();
  if (GENERIC_IMAGE_WORDS.some((w) => lower.includes(w))) return false;
  try {
    const head = await fetchWithTimeout(imageUrl, { method: 'HEAD' });
    if (head.status === 200) {
      const length = Number.parseInt(head.headers.get('content-length') ?? '', 10);
      if (Number.isFinite(length)) return length > 15_000 && (head.headers.get('content-type') ?? 'image/').startsWith('image/');
    }
    const res = await fetchWithTimeout(imageUrl);
    if (res.status !== 200 || !(res.headers.get('content-type') ?? '').startsWith('image/')) return false;
    return (await res.arrayBuffer()).byteLength > 15_000;
  } catch {
    return false;
  }
}

export interface VerifiedArticleData {
  bodyText: string;
  imageUrl?: string;
  author?: string;
}

/** Capa 1: ld+json NewsArticle + OpenGraph + primeros párrafos; capa 2: r.jina.ai si hay < 250 caracteres. */
export async function extractVerifiedArticleData(articleUrl: string): Promise<VerifiedArticleData> {
  let bodyText = '';
  let imageUrl: string | undefined;
  let author: string | undefined;
  try {
    const $ = cheerio.load(await fetchText(articleUrl, { headers: { Accept: 'text/html' } }));
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const raw = JSON.parse($(el).text()) as unknown;
        const nodes = (Array.isArray(raw) ? raw : [raw]).flatMap((n) => ((n as { '@graph'?: unknown[] })['@graph'] ?? [n]) as Record<string, unknown>[]);
        for (const node of nodes) {
          const type = String(node['@type'] ?? '');
          if (!/NewsArticle|ReportageNewsArticle|Article/.test(type)) continue;
          if (!bodyText && typeof node.articleBody === 'string') bodyText = node.articleBody;
          const img = node.image as string | { url?: string } | Array<string | { url?: string }> | undefined;
          const first = Array.isArray(img) ? img[0] : img;
          if (!imageUrl && first) imageUrl = typeof first === 'string' ? first : first.url;
          const a = node.author as { name?: string } | Array<{ name?: string }> | undefined;
          if (!author && a) author = Array.isArray(a) ? a[0]?.name : a.name;
        }
      } catch {
        // ld+json mal formado en el sitio de origen: se ignora ese bloque.
      }
    });
    imageUrl ??= $('meta[property="og:image"]').attr('content') ?? undefined;
    if (bodyText.length < 250) {
      bodyText = $('article p')
        .slice(0, 5)
        .map((_, p) => $(p).text().trim())
        .get()
        .filter(Boolean)
        .join('\n\n');
    }
  } catch {
    // Sitio caído o con bloqueo: se intenta con r.jina.ai.
  }
  if (bodyText.length < 250) {
    try {
      const markdown = await fetchViaJina(articleUrl);
      const content = markdown.split('Markdown Content:')[1] ?? markdown;
      const paragraphs = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 80 && !l.startsWith('!') && !l.startsWith('[') && !l.startsWith('*'));
      if (paragraphs.join(' ').length > bodyText.length) bodyText = paragraphs.slice(0, 6).join('\n\n');
    } catch {
      // Sin texto adicional: el dossier se sintetiza con el resumen del RSS.
    }
  }
  return { bodyText: bodyText.slice(0, 4000), imageUrl, author };
}
