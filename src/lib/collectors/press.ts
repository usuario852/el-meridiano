/**
 * Recolector de prensa v2.0 (MD #5 §2):
 * - Soporta RSS/Atom directos + Google News Sitemaps (`news-sitemap.xml`) + Guardian Open Platform.
 * - Normaliza URLs (sin parámetros tracking), corrige fechas en el futuro y descarta ruido SEO/viral.
 * - Decodifica URLs de redirección de Google News (`CBMi...`) para obtener la URL real del medio.
 * - Extractor local en 3 capas: JSON-LD/OG → `@mozilla/readability` + `linkedom` ($0, sin límites)
 *   → `r.jina.ai` con presupuesto estricto por corrida (evita 429).
 */
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { OFFICIAL_NEWS_FEEDS, isBlacklistedUrl, isLowValueArticle, type NewsFeedConfig } from '@/config/news-sources';
import type { RawArticle } from '@/lib/news-clusterer';
import type { DossierCategory, GeographyScope } from '@/types/meridiano';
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

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ocid', 'ncid', 'cmpid', 'ref', 'outputtype', 's', 'taid',
];

/** Normaliza una URL quitando parámetros de seguimiento, hash y barras finales redundantes. */
export function canonicalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.includes(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        u.searchParams.delete(key);
      }
    }
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
    return u.toString();
  } catch {
    return raw.trim();
  }
}

/**
 * Corrige fechas en el futuro (ej. feeds ArcXP de El Comercio que etiquetan hora Lima como +0000).
 * Si la fecha supera ahora + 15 min, prueba restar 5 h; si sigue en futuro, ajusta a `now`.
 */
export function sanitizePublishedAt(raw: string, nowMs = Date.now()): string | null {
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  if (ms <= nowMs + 15 * 60_000) return new Date(ms).toISOString();
  const shifted = ms - 5 * 3_600_000;
  if (shifted <= nowMs + 15 * 60_000 && shifted >= nowMs - 72 * 3_600_000) return new Date(shifted).toISOString();
  return new Date(nowMs).toISOString();
}

/** Refina categoría y geografía a partir de la ruta de la URL en medios multi-sección. */
function inferMetaFromUrl(url: string, feed: NewsFeedConfig): { geo: GeographyScope; category: DossierCategory } {
  const path = url.toLowerCase();
  let geo: GeographyScope = feed.defaultGeo;
  let category: DossierCategory = feed.defaultCategory;

  if (/\/(deportes|deporte-total|futbol|liga-1|seleccion|tenis|f1|nba|ufc)\//.test(path)) category = 'DEPORTES';
  else if (/\/(economia|finanzas|mercados|negocios|empresas|tu-dinero|mineria|bolsa|banca|tecnologia|tech|ia)\//.test(path)) category = 'ECONOMIA';
  else if (/\/(ciencia|salud|cultura|cine|musica|arte|espectaculos|entretenimiento|libros|estilo)\//.test(path)) category = 'CULTURA';
  else if (/\/(politica|congreso|justicia|peru|lima|regiones|sociedad|actualidad|mundo|internacional)\//.test(path)) category = 'POLITICA';

  if (/\/(mundo|internacional|estados-unidos|europa|asia|medio-oriente|argentina|chile|colombia|mexico|brasil|ecuador|venezuela)\//.test(path)) {
    geo = 'MUNDO';
  } else if (/\/(peru|lima|politica-peru|regiones|latinoamerica\/peru)\//.test(path)) {
    geo = 'PERU';
  }
  return { geo, category };
}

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
  const rawUrl = item.link?.trim();
  const viaGoogleNews = feed.rssUrl.includes('news.google.com');
  const rawTitle = item.title?.replace(/\s+/g, ' ').trim();
  const title = viaGoogleNews ? rawTitle?.replace(/\s+-\s+[^-]+$/, '').trim() : rawTitle;
  const published = item.isoDate ?? item.pubDate;
  if (!rawUrl || !title || !published) return null;
  const url = viaGoogleNews ? rawUrl : canonicalizeUrl(rawUrl);
  if (feed.urlMustInclude && !url.toLowerCase().includes(feed.urlMustInclude.toLowerCase())) return null;
  if (isBlacklistedUrl(url) || isLowValueArticle(title, url)) return null;
  const publishedAt = sanitizePublishedAt(published);
  if (!publishedAt) return null;
  const lead = viaGoogleNews ? '' : item.contentSnippet?.trim() || stripHtml(item.content ?? item.summary ?? '');
  const { geo, category } = viaGoogleNews ? { geo: feed.defaultGeo, category: feed.defaultCategory } : inferMetaFromUrl(url, feed);
  return {
    outletName: feed.outletName,
    logoSlug: resolveLogoPath(feed.logoSlug) ?? '',
    url,
    title,
    leadParagraphs: lead.slice(0, 1600),
    publishedAt,
    imageUrl: itemImage(item),
    lang: feed.lang,
    defaultGeo: geo,
    defaultCategory: category,
    priorityWeight: feed.priorityWeight,
    isPaywall: feed.isPaywall,
    mediaGroup: feed.mediaGroup,
    authority: feed.authority,
  };
}

/** Parser de Google News Sitemaps (`<urlset><url><loc>...</loc><news:news>...</news:news></url></urlset>`). */
export function parseNewsSitemap(xml: string, feed: NewsFeedConfig): RawArticle[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const out: RawArticle[] = [];
  $('url').each((_, el) => {
    const node = $(el);
    const rawUrl = node.find('loc').first().text().trim();
    const title = (node.find('news\\:title').first().text() || node.find('title').first().text()).replace(/\s+/g, ' ').trim();
    const published =
      node.find('news\\:publication_date').first().text().trim() ||
      node.find('publication_date').first().text().trim() ||
      node.find('lastmod').first().text().trim();
    if (!rawUrl || !title || !published) return;
    const url = canonicalizeUrl(rawUrl);
    if (feed.urlMustInclude && !url.toLowerCase().includes(feed.urlMustInclude.toLowerCase())) return;
    if (isBlacklistedUrl(url) || isLowValueArticle(title, url)) return;
    const publishedAt = sanitizePublishedAt(published);
    if (!publishedAt) return;
    const imageUrl = node.find('image\\:loc').first().text().trim() || undefined;
    const rawKw = node.find('news\\:keywords').first().text().trim();
    const keywords = rawKw ? rawKw.split(',').map((k) => k.trim()).filter(Boolean).slice(0, 8) : undefined;
    const { geo, category } = inferMetaFromUrl(url, feed);
    out.push({
      outletName: feed.outletName,
      logoSlug: resolveLogoPath(feed.logoSlug) ?? '',
      url,
      title,
      leadParagraphs: '',
      publishedAt,
      imageUrl,
      lang: feed.lang,
      defaultGeo: geo,
      defaultCategory: category,
      priorityWeight: feed.priorityWeight,
      isPaywall: feed.isPaywall,
      mediaGroup: feed.mediaGroup,
      authority: feed.authority,
      keywords,
    });
  });
  return out;
}

/** Respaldo tolerante con Cheerio para feeds RSS con XML mal formado (ej. `<` sin escapar en Convoca). */
function parseTolerantRss(xml: string, feed: NewsFeedConfig): RawArticle[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const out: RawArticle[] = [];
  $('item, entry').each((_, el) => {
    const node = $(el);
    const title = node.find('title').first().text().trim();
    const link = node.find('link').first().text().trim() || node.find('link').first().attr('href')?.trim();
    const pubDate =
      node.find('pubDate').first().text().trim() ||
      node.find('published').first().text().trim() ||
      node.find('updated').first().text().trim();
    const summary = node.find('description').first().text().trim() || node.find('summary').first().text().trim();
    const raw = toRawArticle(feed, { title, link, pubDate, summary });
    if (raw) out.push(raw);
  });
  return out;
}

async function fetchFeed(feed: NewsFeedConfig): Promise<RawArticle[]> {
  const rawXml = await fetchText(feed.rssUrl, { headers: { Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' } }, 15_000);
  if (feed.kind === 'news-sitemap') return parseNewsSitemap(rawXml, feed);
  const xml = rawXml.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;');
  try {
    const parsed = await parser.parseString(xml);
    return parsed.items.map((item) => toRawArticle(feed, item)).filter((a): a is RawArticle => a !== null);
  } catch {
    const fallback = parseTolerantRss(rawXml, feed);
    if (fallback.length) return fallback;
    throw new Error('XML RSS inválido');
  }
}

interface GuardianResult {
  webUrl: string;
  webPublicationDate: string;
  sectionId: string;
  fields?: { headline?: string; trailText?: string; bodyText?: string; thumbnail?: string };
}

function guardianCategory(sectionId: string): DossierCategory {
  if (sectionId === 'sport' || sectionId === 'football') return 'DEPORTES';
  if (sectionId === 'culture' || sectionId === 'science' || sectionId === 'environment') return 'CULTURA';
  if (sectionId === 'business' || sectionId === 'technology') return 'ECONOMIA';
  return 'POLITICA';
}

async function fetchGuardian(): Promise<RawArticle[]> {
  const key = process.env.GUARDIAN_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ response: { results: GuardianResult[] } }>(
    `https://content.guardianapis.com/search?section=world|business|technology|science|sport|culture|environment&show-fields=headline,trailText,bodyText,thumbnail&page-size=40&order-by=newest&api-key=${key}`,
  );
  return data.response.results
    .map((r): RawArticle | null => {
      const title = r.fields?.headline?.trim() ?? '';
      const url = canonicalizeUrl(r.webUrl);
      if (!title || isLowValueArticle(title, url)) return null;
      return {
        outletName: 'The Guardian',
        logoSlug: resolveLogoPath('/logos/the-guardian.svg') ?? '/logos/the-guardian.svg',
        url,
        title,
        leadParagraphs: (r.fields?.bodyText ?? stripHtml(r.fields?.trailText ?? '')).slice(0, 6000),
        publishedAt: new Date(r.webPublicationDate).toISOString(),
        imageUrl: r.fields?.thumbnail,
        lang: 'EN',
        defaultGeo: 'MUNDO',
        defaultCategory: guardianCategory(r.sectionId),
        priorityWeight: 1.7,
        isPaywall: false,
        mediaGroup: 'guardian',
        authority: 92,
      };
    })
    .filter((a): a is RawArticle => a !== null);
}

export interface PressCollectorResult {
  articles: RawArticle[];
  feedStats: Array<{ outletName: string; items: number; error?: string }>;
}

/** Descarga todos los feeds y sitemaps en paralelo y devuelve artículos frescos sin duplicados de URL. */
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
      const key = canonicalizeUrl(article.url);
      if (seen.has(key)) continue;
      seen.add(key);
      articles.push(article);
    }
  });

  articles.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { articles, feedStats };
}

// ---------------------------------------------------------------------------
// Decodificador de URLs ofuscadas de Google News (`CBMi...` / `batchexecute`)
// ---------------------------------------------------------------------------
const decodedGoogleCache = new Map<string, string>();

/** Intenta decodificar una URL de Google News hacia el enlace canónico real del medio. */
export async function decodeGoogleNewsUrl(url: string): Promise<string> {
  if (!url.includes('news.google.com/')) return url;
  const cached = decodedGoogleCache.get(url);
  if (cached) return cached;

  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'articles' || p === 'read');
    const token = idx >= 0 ? parts[idx + 1] : undefined;
    if (!token) return url;

    // Intento 1 (0 ms, offline): tokens antiguos que incrustan la URL directa en Base64/protobuf.
    try {
      const raw = Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
      const m = /https?:\/\/[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=%-]+/.exec(raw);
      if (m && !m[0].includes('news.google.com') && !token.startsWith('AU_yqL')) {
        const clean = canonicalizeUrl(m[0].replace(/[^\x21-\x7e]+.*$/, ''));
        decodedGoogleCache.set(url, clean);
        return clean;
      }
    } catch {
      // Sigue al protocolo batchexecute.
    }

    // Intento 2: RPC batchexecute de Google News (para tokens modernos CBMi / AU_yqL).
    const pageHtml = await fetchText(`https://news.google.com/articles/${token}`, {
      headers: {
        Accept: 'text/html',
        Cookie: 'SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVzIAEaBgiA_LyaBg',
      },
    }, 8_000);
    const sg = /data-n-a-sg="([^"]+)"/.exec(pageHtml)?.[1];
    const ts = /data-n-a-ts="([^"]+)"/.exec(pageHtml)?.[1];
    if (!sg || !ts) return url;

    const payload = [
      'garturlreq',
      [['X', 'X', ['X', 'X'], null, null, 1, 1, 'PE:es-419', null, 1, null, null, null, null, null, 0, 1], 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
      token,
      Number(ts),
      sg,
    ];
    const body = `f.req=${encodeURIComponent(JSON.stringify([[['Fbv4je', JSON.stringify(payload), null, 'generic']]]))}`;
    const rpcRes = await fetchText('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body,
    }, 8_000);
    const jsonLine = rpcRes.split('\n').find((l) => l.includes('garturlres'));
    if (jsonLine) {
      const outer = JSON.parse(jsonLine) as unknown[][];
      const inner = JSON.parse(String(outer[0]?.[2] ?? '[]')) as unknown[];
      const resolved = typeof inner[1] === 'string' && inner[1].startsWith('http') ? canonicalizeUrl(inner[1]) : null;
      if (resolved && !resolved.includes('news.google.com')) {
        decodedGoogleCache.set(url, resolved);
        return resolved;
      }
    }
  } catch {
    // Si Google News limita la decodificación, se conserva el enlace original.
  }
  decodedGoogleCache.set(url, url);
  return url;
}

// ---------------------------------------------------------------------------
// §2.3 Extractor profundo en 3 capas (JSON-LD/OG → Readability local → Jina acotado)
// ---------------------------------------------------------------------------
const GENERIC_IMAGE_WORDS = ['logo', 'default', 'placeholder', 'avatar', '1x1', 'favicon', 'lh3.googleusercontent.com/J6_coFbogxhRI9iM864NL'];

/** Acepta una foto solo si no es genérica y pesa más de 15 KB (HEAD, o GET si el servidor no informa tamaño). */
export async function validateRealPressPhoto(imageUrl: string | undefined): Promise<boolean> {
  if (!imageUrl || !/^https?:\/\//.test(imageUrl)) return false;
  const lower = imageUrl.toLowerCase();
  if (GENERIC_IMAGE_WORDS.some((w) => lower.includes(w))) return false;
  try {
    const head = await fetchWithTimeout(imageUrl, { method: 'HEAD' }, 6_000);
    if (head.status === 200) {
      const length = Number.parseInt(head.headers.get('content-length') ?? '', 10);
      if (Number.isFinite(length)) return length > 15_000 && (head.headers.get('content-type') ?? 'image/').startsWith('image/');
    }
    const res = await fetchWithTimeout(imageUrl, {}, 8_000);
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
  resolvedUrl: string;
  isPaywallDetected?: boolean;
}

/** Presupuesto estricto por proceso para `r.jina.ai` (evita 429 en plan gratuito de 20 rpm). */
let jinaCallsUsed = 0;
const MAX_JINA_CALLS_PER_RUN = 12;

export function resetExtractorBudgets(): void {
  jinaCallsUsed = 0;
}

function cleanProse(text: string): string {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 35 && !/^(suscr[ií]bete|inicia sesi[oó]n|compartir|leer tambi[eé]n|te puede interesar|publicidad|copyright|todos los derechos)/i.test(line))
    .join('\n\n')
    .slice(0, 6500);
}

/**
 * Extrae el texto real del artículo y su foto:
 * 1) Resuelve Google News (`CBMi...`) a la URL real del medio.
 * 2) Parsea JSON-LD (`NewsArticle`) + OpenGraph.
 * 3) Ejecuta `@mozilla/readability` + `linkedom` localmente ($0, ~5 ms, sin rate limit).
 * 4) Solo como último recurso en fuentes abiertas (si `allowJina`), consulta `r.jina.ai` dentro del cupo.
 */
export async function extractVerifiedArticleData(
  articleUrl: string,
  { isPaywall = false, allowJina = false }: { isPaywall?: boolean; allowJina?: boolean } = {},
): Promise<VerifiedArticleData> {
  const resolvedUrl = await decodeGoogleNewsUrl(articleUrl);
  if (isBlacklistedUrl(resolvedUrl)) {
    return { bodyText: '', resolvedUrl, isPaywallDetected: false };
  }

  let bodyText = '';
  let imageUrl: string | undefined;
  let author: string | undefined;
  let isPaywallDetected = isPaywall;

  try {
    const html = await fetchText(
      resolvedUrl,
      { headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8' } },
      10_000,
    );
    const $ = cheerio.load(html);

    // Capa 1: JSON-LD + OpenGraph
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const raw = JSON.parse($(el).text()) as unknown;
        const nodes = (Array.isArray(raw) ? raw : [raw]).flatMap((n) => ((n as { '@graph'?: unknown[] })['@graph'] ?? [n]) as Record<string, unknown>[]);
        for (const node of nodes) {
          const type = String(node['@type'] ?? '');
          if (!/NewsArticle|ReportageNewsArticle|Article/.test(type)) continue;
          if (node.isAccessibleForFree === false || node.isAccessibleForFree === 'False') isPaywallDetected = true;
          if (!bodyText && typeof node.articleBody === 'string') bodyText = node.articleBody;
          const img = node.image as string | { url?: string } | Array<string | { url?: string }> | undefined;
          const first = Array.isArray(img) ? img[0] : img;
          if (!imageUrl && first) imageUrl = typeof first === 'string' ? first : first.url;
          const a = node.author as { name?: string } | Array<{ name?: string }> | undefined;
          if (!author && a) author = Array.isArray(a) ? a[0]?.name : a.name;
        }
      } catch {
        // Bloque JSON-LD mal formado: se ignora.
      }
    });

    imageUrl ??=
      $('meta[property="og:image"]').attr('content') ??
      $('meta[name="twitter:image"]').attr('content') ??
      undefined;
    const ogDesc = ($('meta[property="og:description"]').attr('content') ?? $('meta[name="description"]').attr('content') ?? '').trim();

    // Capa 2: @mozilla/readability + linkedom (local, $0, respeta muros de pago)
    if (bodyText.length < 450 && !isPaywallDetected) {
      try {
        const { document } = parseHTML(html);
        const parsed = new Readability(document as unknown as Document).parse();
        const text = parsed?.textContent ? cleanProse(parsed.textContent) : '';
        if (text.length > bodyText.length) bodyText = text;
      } catch {
        // Fallback ligero a párrafos semánticos si linkedom falla en HTML corrupto.
      }
    }

    if (bodyText.length < 300) {
      const selectorText = cleanProse(
        $('article p, [itemprop="articleBody"] p, main p')
          .slice(0, isPaywallDetected ? 4 : 14)
          .map((_, p) => $(p).text().trim())
          .get()
          .join('\n'),
      );
      if (selectorText.length > bodyText.length) bodyText = selectorText;
    }

    // Muro de pago: nunca evadir; solo conservar la parte pública (descripción + bajada visible).
    if (isPaywallDetected && bodyText.length > 1400) {
      bodyText = bodyText.slice(0, 1400);
    }
    if (bodyText.length < ogDesc.length) bodyText = ogDesc;
  } catch {
    // Sitio caído o bloqueado: si aplica, intenta Capa 3 acotada.
  }

  // Capa 3: r.jina.ai solo bajo presupuesto estricto y solo en medios abiertos.
  if (allowJina && !isPaywallDetected && bodyText.length < 300 && jinaCallsUsed < MAX_JINA_CALLS_PER_RUN && !resolvedUrl.includes('news.google.com')) {
    jinaCallsUsed++;
    try {
      const markdown = await fetchViaJina(resolvedUrl);
      const content = markdown.split('Markdown Content:')[1] ?? markdown;
      const paragraphs = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 70 && !l.startsWith('!') && !l.startsWith('#') && !l.startsWith('*') && !/^\[.*\]\(http/.test(l));
      const text = cleanProse(paragraphs.slice(0, 12).join('\n'));
      if (text.length > bodyText.length) bodyText = text;
    } catch {
      // Sin texto adicional: el dossier usa el resumen disponible.
    }
  }

  return { bodyText: cleanProse(bodyText), imageUrl, author, resolvedUrl, isPaywallDetected };
}
