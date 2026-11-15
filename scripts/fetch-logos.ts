/**
 * scripts/fetch-logos.ts — Descargador y verificador de logos oficiales (MD #5 / MD #7).
 *
 * Estrategia por entidad, en orden:
 *   1. ESPN (solo clubes de Liga 1): escudo PNG transparente oficial.
 *   2. Wikidata P154 ("logo image") o P94 ("coat of arms") → archivo en Wikimedia Commons.
 *      Si es SVG se guarda el original y además un render PNG de 500px (tamaño estándar de
 *      miniatura de Wikimedia), para que existan `/logos/x.svg` y `/logos/x.png`.
 *      Cortesía con Wikimedia: las URLs se resuelven en lote vía API, las descargas van en serie
 *      y un `retry-after` largo corta el intento en vez de insistir.
 *   3. Icono declarado por el sitio oficial (`apple-touch-icon` o `icon` SVG).
 *   4. Servicio de favicons de Google a 256px (último recurso, marcado como calidad baja).
 *
 * Cada archivo se valida por bytes mágicos (PNG/JPEG/WEBP/GIF/SVG) y tamaño mínimo.
 * El resultado queda en `public/logos/manifest.json` (fuente y URL de origen de cada logo),
 * que se escribe tras cada logo: una nueva corrida solo descarga lo que falta.
 *
 * Uso: npx tsx scripts/fetch-logos.ts           (completa lo que falte)
 *      npx tsx scripts/fetch-logos.ts --force   (vuelve a descargar todo)
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';

const OUT_DIR = path.join(process.cwd(), 'public', 'logos');
const CLUBS_DIR = path.join(OUT_DIR, 'clubs');
const TIMEOUT_MS = 8000;
const USER_AGENT = 'ElMeridiano-LogoFetcher/1.0 (personal news dashboard; node fetch)';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

type LogoGroup = 'BANCA_REGULADORES' | 'PRENSA' | 'DEPORTES' | 'CULTURA';

interface LogoTarget {
  slug: string;
  name: string;
  group: LogoGroup;
  wiki?: { site: 'enwiki' | 'eswiki'; title: string };
  domain?: string;
  required?: boolean;
}

interface SavedLogo {
  name: string;
  group: LogoGroup | 'CLUB_LIGA_1';
  files: { svg?: string; png?: string; jpg?: string; webp?: string; gif?: string };
  primary: string;
  source: 'ESPN' | 'WIKIMEDIA_COMMONS' | 'SITE_ICON' | 'GOOGLE_FAVICON';
  sourceUrl: string;
  lowResolution?: boolean;
}

const TARGETS: LogoTarget[] = [
  // Banca, BCRP y reguladores
  { slug: 'bcp', name: 'BCP (Banco de Crédito del Perú)', group: 'BANCA_REGULADORES', wiki: { site: 'enwiki', title: 'Banco de Crédito del Perú' }, domain: 'viabcp.com', required: true },
  { slug: 'credicorp', name: 'Credicorp', group: 'BANCA_REGULADORES', wiki: { site: 'enwiki', title: 'Credicorp' }, domain: 'grupocredicorp.com' },
  { slug: 'bbva', name: 'BBVA Perú', group: 'BANCA_REGULADORES', wiki: { site: 'enwiki', title: 'BBVA' }, domain: 'bbva.pe', required: true },
  { slug: 'interbank', name: 'Interbank', group: 'BANCA_REGULADORES', wiki: { site: 'eswiki', title: 'Interbank' }, domain: 'interbank.pe', required: true },
  { slug: 'scotiabank', name: 'Scotiabank Perú', group: 'BANCA_REGULADORES', wiki: { site: 'enwiki', title: 'Scotiabank' }, domain: 'scotiabank.com.pe', required: true },
  { slug: 'bcrp', name: 'Banco Central de Reserva del Perú', group: 'BANCA_REGULADORES', wiki: { site: 'enwiki', title: 'Central Reserve Bank of Peru' }, domain: 'bcrp.gob.pe', required: true },
  { slug: 'sbs', name: 'Superintendencia de Banca, Seguros y AFP', group: 'BANCA_REGULADORES', wiki: { site: 'eswiki', title: 'Superintendencia de Banca, Seguros y AFP' }, domain: 'sbs.gob.pe' },
  { slug: 'smv', name: 'Superintendencia del Mercado de Valores', group: 'BANCA_REGULADORES', wiki: { site: 'eswiki', title: 'Superintendencia del Mercado de Valores' }, domain: 'smv.gob.pe' },

  // Prensa (whitelist MD #1 §3.1)
  { slug: 'bloomberg-linea', name: 'Bloomberg Línea', group: 'PRENSA', wiki: { site: 'eswiki', title: 'Bloomberg Línea' }, domain: 'bloomberglinea.com' },
  { slug: 'bloomberg', name: 'Bloomberg', group: 'PRENSA', wiki: { site: 'enwiki', title: 'Bloomberg News' }, domain: 'bloomberg.com' },
  { slug: 'gestion', name: 'Gestión', group: 'PRENSA', wiki: { site: 'eswiki', title: 'Gestión (diario)' }, domain: 'gestion.pe' },
  { slug: 'el-comercio', name: 'El Comercio', group: 'PRENSA', wiki: { site: 'eswiki', title: 'El Comercio (Perú)' }, domain: 'elcomercio.pe' },
  { slug: 'semana-economica', name: 'Semana Económica', group: 'PRENSA', domain: 'semanaeconomica.com' },
  { slug: 'la-republica', name: 'La República', group: 'PRENSA', wiki: { site: 'eswiki', title: 'La República (Perú)' }, domain: 'larepublica.pe' },
  { slug: 'caretas', name: 'Caretas', group: 'PRENSA', wiki: { site: 'eswiki', title: 'Caretas' }, domain: 'caretas.pe' },
  { slug: 'rpp', name: 'RPP Noticias', group: 'PRENSA', wiki: { site: 'eswiki', title: 'RPP Noticias' }, domain: 'rpp.pe' },
  { slug: 'ojopublico', name: 'OjoPúblico', group: 'PRENSA', wiki: { site: 'eswiki', title: 'OjoPúblico' }, domain: 'ojo-publico.com' },
  { slug: 'idl-reporteros', name: 'IDL-Reporteros', group: 'PRENSA', wiki: { site: 'eswiki', title: 'IDL-Reporteros' }, domain: 'idl-reporteros.pe' },
  { slug: 'rumbo-minero', name: 'Rumbo Minero', group: 'PRENSA', domain: 'rumbominero.com' },
  { slug: 'energiminas', name: 'Energiminas', group: 'PRENSA', domain: 'energiminas.com' },
  { slug: 'the-economist', name: 'The Economist', group: 'PRENSA', wiki: { site: 'enwiki', title: 'The Economist' }, domain: 'economist.com' },
  { slug: 'the-guardian', name: 'The Guardian', group: 'PRENSA', wiki: { site: 'enwiki', title: 'The Guardian' }, domain: 'theguardian.com' },
  { slug: 'el-pais', name: 'El País', group: 'PRENSA', wiki: { site: 'enwiki', title: 'El País' }, domain: 'elpais.com' },
  { slug: 'reuters', name: 'Reuters', group: 'PRENSA', wiki: { site: 'enwiki', title: 'Reuters' }, domain: 'reuters.com' },
  { slug: 'ft', name: 'Financial Times', group: 'PRENSA', wiki: { site: 'enwiki', title: 'Financial Times' }, domain: 'ft.com' },
  { slug: 'wsj', name: 'The Wall Street Journal', group: 'PRENSA', wiki: { site: 'enwiki', title: 'The Wall Street Journal' }, domain: 'wsj.com' },
  { slug: 'cnbc', name: 'CNBC', group: 'PRENSA', wiki: { site: 'enwiki', title: 'CNBC' }, domain: 'cnbc.com' },
  { slug: 'df-chile', name: 'Diario Financiero (Chile)', group: 'PRENSA', wiki: { site: 'eswiki', title: 'Diario Financiero' }, domain: 'df.cl' },
  { slug: 'el-economista-mx', name: 'El Economista (México)', group: 'PRENSA', domain: 'eleconomista.com.mx' },
  { slug: 'el-financiero-mx', name: 'El Financiero (México)', group: 'PRENSA', domain: 'elfinanciero.com.mx' },
  { slug: 'valor-economico', name: 'Valor Econômico', group: 'PRENSA', domain: 'valor.globo.com' },
  { slug: 'portafolio', name: 'Portafolio (Colombia)', group: 'PRENSA', domain: 'portafolio.co' },
  { slug: 'la-nacion-ar', name: 'La Nación (Argentina)', group: 'PRENSA', wiki: { site: 'enwiki', title: 'La Nación (Argentina)' }, domain: 'lanacion.com.ar' },
  { slug: 'ambito', name: 'Ámbito', group: 'PRENSA', domain: 'ambito.com' },
  { slug: 'techcrunch', name: 'TechCrunch', group: 'PRENSA', wiki: { site: 'enwiki', title: 'TechCrunch' }, domain: 'techcrunch.com' },
  { slug: 'the-verge', name: 'The Verge', group: 'PRENSA', wiki: { site: 'enwiki', title: 'The Verge' }, domain: 'theverge.com' },
  { slug: 'wired', name: 'Wired', group: 'PRENSA', wiki: { site: 'enwiki', title: 'Wired (magazine)' }, domain: 'wired.com' },
  { slug: 'arstechnica', name: 'Ars Technica', group: 'PRENSA', wiki: { site: 'enwiki', title: 'Ars Technica' }, domain: 'arstechnica.com' },
  { slug: 'mit-technology-review', name: 'MIT Technology Review', group: 'PRENSA', wiki: { site: 'enwiki', title: 'MIT Technology Review' }, domain: 'technologyreview.com' },
  { slug: 'xataka', name: 'Xataka', group: 'PRENSA', domain: 'xataka.com' },

  // Deportes y esports
  { slug: 'espn', name: 'ESPN', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'ESPN' }, domain: 'espn.com' },
  { slug: 'ovacion', name: 'Ovación', group: 'DEPORTES', domain: 'ovacion.pe' },
  { slug: 'libero', name: 'Líbero', group: 'DEPORTES', domain: 'libero.pe' },
  { slug: 'depor', name: 'Depor', group: 'DEPORTES', domain: 'depor.com' },
  { slug: 'marca', name: 'Marca', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Marca (newspaper)' }, domain: 'marca.com' },
  { slug: 'as', name: 'As', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'AS (newspaper)' }, domain: 'as.com' },
  { slug: 'dot-esports', name: 'Dot Esports', group: 'DEPORTES', domain: 'dotesports.com' },
  { slug: 'sheep-esports', name: 'Sheep Esports', group: 'DEPORTES', domain: 'sheepesports.com' },
  { slug: 'pandascore', name: 'PandaScore', group: 'DEPORTES', domain: 'pandascore.co' },
  { slug: 'openf1', name: 'OpenF1', group: 'DEPORTES', domain: 'openf1.org' },
  { slug: 'alianza-lima', name: 'Alianza Lima', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Club Alianza Lima' }, domain: 'alianzalima.pe', required: true },
  { slug: 'seleccion-peru', name: 'Selección Peruana de Fútbol', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Peru national football team' } },
  { slug: 'liga-1', name: 'Liga 1 Perú', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Liga 1 (Peru)' } },
  { slug: 'champions-league', name: 'UEFA Champions League', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'UEFA Champions League' } },
  { slug: 'libertadores', name: 'Copa Libertadores', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Copa Libertadores' } },
  { slug: 'premier-league', name: 'Premier League', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Premier League' } },
  { slug: 'laliga', name: 'LaLiga', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'La Liga' } },
  { slug: 'serie-a', name: 'Serie A', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Serie A' } },
  { slug: 'bundesliga', name: 'Bundesliga', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Bundesliga' } },
  { slug: 'liga-argentina', name: 'Liga Profesional Argentina', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Argentine Primera División' } },
  { slug: 'nba', name: 'NBA', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'National Basketball Association' } },
  { slug: 'atp', name: 'ATP Tour', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'ATP Tour' } },
  { slug: 'f1', name: 'Fórmula 1', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Formula One' } },
  { slug: 'ufc', name: 'UFC', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Ultimate Fighting Championship' } },
  { slug: 'lol', name: 'League of Legends', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'League of Legends' } },
  { slug: 'cs2', name: 'Counter-Strike 2', group: 'DEPORTES', wiki: { site: 'enwiki', title: 'Counter-Strike 2' } },

  // Cultura
  { slug: 'variety', name: 'Variety', group: 'CULTURA', wiki: { site: 'enwiki', title: 'Variety (magazine)' }, domain: 'variety.com' },
  { slug: 'rolling-stone', name: 'Rolling Stone', group: 'CULTURA', wiki: { site: 'enwiki', title: 'Rolling Stone' }, domain: 'rollingstone.com' },
  { slug: 'pitchfork', name: 'Pitchfork', group: 'CULTURA', wiki: { site: 'enwiki', title: 'Pitchfork (website)' }, domain: 'pitchfork.com' },
  { slug: 'vogue', name: 'Vogue', group: 'CULTURA', wiki: { site: 'enwiki', title: 'Vogue (magazine)' }, domain: 'vogue.com' },
  { slug: 'gq', name: 'GQ', group: 'CULTURA', wiki: { site: 'enwiki', title: 'GQ' }, domain: 'gq.com' },
  { slug: 'tmdb', name: 'TMDB', group: 'CULTURA', wiki: { site: 'enwiki', title: 'The Movie Database' }, domain: 'themoviedb.org' },
  { slug: 'teleticket', name: 'Teleticket', group: 'CULTURA', domain: 'teleticket.com.pe' },
  { slug: 'joinnus', name: 'Joinnus', group: 'CULTURA', domain: 'joinnus.com' },
  { slug: 'mali', name: 'MALI — Museo de Arte de Lima', group: 'CULTURA', wiki: { site: 'eswiki', title: 'Museo de Arte de Lima' }, domain: 'mali.pe' },
  { slug: 'gran-teatro-nacional', name: 'Gran Teatro Nacional', group: 'CULTURA', wiki: { site: 'eswiki', title: 'Gran Teatro Nacional del Perú' }, domain: 'granteatronacional.pe' },
];

// ---------------------------------------------------------------------------
// Utilidades de red y validación
// ---------------------------------------------------------------------------

type ImageKind = 'svg' | 'png' | 'jpg' | 'webp' | 'gif';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithTimeout(url: string, init: RequestInit = {}, retries = 3): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) },
    });
    if (res.status !== 429 || attempt >= retries) return res;
    const retryAfter = Number.parseInt(res.headers.get('retry-after') ?? '', 10);
    // Un bloqueo largo no se resuelve insistiendo: se pasa a la siguiente fuente.
    if (Number.isFinite(retryAfter) && retryAfter > 20) return res;
    await sleep(Number.isFinite(retryAfter) ? retryAfter * 1000 : 2500 * (attempt + 1));
  }
}

/** Serializa las descargas de Wikimedia (sus servidores limitan ráfagas paralelas). */
let wikimediaQueue: Promise<unknown> = Promise.resolve();
function throughWikimediaQueue<T>(task: () => Promise<T>): Promise<T> {
  const run = wikimediaQueue.then(task, task);
  wikimediaQueue = run.then(
    () => sleep(400),
    () => sleep(400),
  );
  return run;
}

function detectImageKind(buf: Buffer): ImageKind | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') return 'gif';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 2048)).toLowerCase();
  if (head.includes('<svg')) return 'svg';
  return null;
}

const MIN_BYTES: Record<ImageKind, number> = { svg: 300, png: 1200, jpg: 1500, webp: 1000, gif: 1200 };

async function downloadImage(url: string, ua = USER_AGENT): Promise<{ buf: Buffer; kind: ImageKind }> {
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': ua, Accept: 'image/*,*/*;q=0.5' } });
  if (res.status !== 200) throw new Error(`HTTP ${res.status} en ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const kind = detectImageKind(buf);
  if (!kind) throw new Error(`No es una imagen válida: ${url}`);
  if (buf.length < MIN_BYTES[kind]) throw new Error(`Imagen demasiado pequeña (${buf.length} B): ${url}`);
  return { buf, kind };
}

async function saveImage(dir: string, slug: string, img: { buf: Buffer; kind: ImageKind }): Promise<string> {
  const file = `${slug}.${img.kind}`;
  await writeFile(path.join(dir, file), img.buf);
  const rel = path.relative(path.join(process.cwd(), 'public'), path.join(dir, file)).split(path.sep).join('/');
  return `/${rel}`;
}

// ---------------------------------------------------------------------------
// Fuente 2: Wikidata P154 / P94 → Wikimedia Commons
// ---------------------------------------------------------------------------

type WikiRef = NonNullable<LogoTarget['wiki']>;
type WikidataClaims = Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } }; rank?: string }>>;

/** Archivo de logo en Commons por referencia `site:title` (null = la entidad no declara logo). */
const wikidataLogoFiles = new Map<string, string | null>();

function pickLogoFile(claims: WikidataClaims | undefined): string | null {
  for (const prop of ['P154', 'P94']) {
    const list = claims?.[prop];
    if (!list?.length) continue;
    const chosen = list.find((c) => c.rank === 'preferred') ?? list.find((c) => c.rank !== 'deprecated');
    const value = chosen?.mainsnak?.datavalue?.value;
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

/** Resuelve todas las referencias con una petición por wiki (máx. 50 títulos por petición). */
async function prefetchWikidataLogos(refs: WikiRef[]): Promise<void> {
  const bySite = new Map<string, string[]>();
  for (const ref of refs) bySite.set(ref.site, [...(bySite.get(ref.site) ?? []), ref.title]);

  for (const [site, titles] of bySite) {
    for (let i = 0; i < titles.length; i += 50) {
      const chunk = titles.slice(i, i + 50);
      const url =
        'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims%7Csitelinks&redirects=yes' +
        `&sitefilter=${site}&sites=${site}&titles=${encodeURIComponent(chunk.join('|'))}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`);
      const json = (await res.json()) as {
        entities?: Record<string, { missing?: string; claims?: WikidataClaims; sitelinks?: Record<string, { title: string }> }>;
      };
      for (const entity of Object.values(json.entities ?? {})) {
        if (entity.missing !== undefined) continue;
        const linked = entity.sitelinks?.[site]?.title;
        if (linked) wikidataLogoFiles.set(`${site}:${linked}`, pickLogoFile(entity.claims));
      }
      await sleep(600);
    }
  }
}

const WIKIMEDIA_THUMB_WIDTH = 500; // Tamaño estándar (https://w.wiki/GHai)
const commonsFiles = new Map<string, { originalUrl: string; thumbUrl?: string; mime: string }>();

/** Resuelve URLs directas (original + miniatura) de todos los archivos con una petición por cada 50. */
async function prefetchCommonsUrls(fileNames: string[]): Promise<void> {
  for (let i = 0; i < fileNames.length; i += 50) {
    const chunk = fileNames.slice(i, i + 50);
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url%7Cmime' +
      `&iiurlwidth=${WIKIMEDIA_THUMB_WIDTH}&titles=${encodeURIComponent(chunk.map((f) => `File:${f}`).join('|'))}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`Commons API HTTP ${res.status}`);
    const json = (await res.json()) as {
      query?: {
        normalized?: Array<{ from: string; to: string }>;
        pages?: Record<string, { title: string; imageinfo?: Array<{ url: string; thumburl?: string; mime: string }> }>;
      };
    };
    const byTitle = new Map<string, { url: string; thumburl?: string; mime: string }>();
    for (const page of Object.values(json.query?.pages ?? {})) {
      if (page.imageinfo?.[0]) byTitle.set(page.title, page.imageinfo[0]);
    }
    for (const fileName of chunk) {
      const requested = `File:${fileName}`;
      const normalized = json.query?.normalized?.find((n) => n.from === requested)?.to ?? requested;
      const info = byTitle.get(normalized);
      if (info) commonsFiles.set(fileName, { originalUrl: info.url, thumbUrl: info.thumburl, mime: info.mime });
    }
    await sleep(600);
  }
}

async function fromWikimedia(target: LogoTarget): Promise<SavedLogo | null> {
  if (!target.wiki) return null;
  const fileName = wikidataLogoFiles.get(`${target.wiki.site}:${target.wiki.title}`);
  if (!fileName) return null;
  const info = commonsFiles.get(fileName);
  if (!info) return null;

  const files: SavedLogo['files'] = {};
  if (info.mime === 'image/svg+xml') {
    // Primero la miniatura PNG estándar (Wikimedia la sirve desde caché); el SVG original es un extra.
    if (info.thumbUrl) {
      const png = await throughWikimediaQueue(() => downloadImage(info.thumbUrl!));
      files[png.kind] = await saveImage(OUT_DIR, target.slug, png);
    }
    try {
      const svg = await throughWikimediaQueue(() => downloadImage(info.originalUrl));
      files[svg.kind] = await saveImage(OUT_DIR, target.slug, svg);
    } catch (err) {
      if (!Object.keys(files).length) throw err;
    }
  } else {
    // Raster: la miniatura de 500px (o el original si es más pequeño) basta para la UI.
    const img = await throughWikimediaQueue(() => downloadImage(info.thumbUrl ?? info.originalUrl));
    files[img.kind] = await saveImage(OUT_DIR, target.slug, img);
  }
  return {
    name: target.name,
    group: target.group,
    files,
    primary: files.svg ?? files.png ?? Object.values(files)[0]!,
    source: 'WIKIMEDIA_COMMONS',
    sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName.replace(/ /g, '_'))}`,
  };
}

// ---------------------------------------------------------------------------
// Fuentes 3 y 4: icono del sitio oficial y favicon de Google
// ---------------------------------------------------------------------------

async function fromSiteIcon(target: LogoTarget): Promise<SavedLogo | null> {
  if (!target.domain) return null;
  const homepage = `https://${target.domain}/`;
  const res = await fetchWithTimeout(homepage, { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' } });
  if (!res.ok) return null;
  const $ = cheerio.load(await res.text());
  const base = res.url || homepage;

  const candidates: Array<{ href: string; score: number }> = [];
  $('link[rel]').each((_, el) => {
    const rel = ($(el).attr('rel') ?? '').toLowerCase();
    const href = $(el).attr('href');
    if (!href) return;
    const type = ($(el).attr('type') ?? '').toLowerCase();
    const sizes = ($(el).attr('sizes') ?? '').toLowerCase();
    const size = Number.parseInt(sizes.split('x')[0] ?? '', 10) || 0;
    if (rel.includes('icon') && (type.includes('svg') || href.toLowerCase().endsWith('.svg'))) candidates.push({ href, score: 10_000 });
    else if (rel.includes('apple-touch-icon')) candidates.push({ href, score: 5_000 + size });
    else if (rel.split(/\s+/).includes('icon') && size >= 96) candidates.push({ href, score: size });
  });
  candidates.sort((a, b) => b.score - a.score);

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate.href, base).toString();
      const img = await downloadImage(url, BROWSER_UA);
      const saved = await saveImage(OUT_DIR, target.slug, img);
      return { name: target.name, group: target.group, files: { [img.kind]: saved }, primary: saved, source: 'SITE_ICON', sourceUrl: url };
    } catch {
      // Probar el siguiente candidato.
    }
  }
  return null;
}

async function fromGoogleFavicon(target: LogoTarget): Promise<SavedLogo | null> {
  if (!target.domain) return null;
  const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(target.domain)}&sz=256`;
  const img = await downloadImage(url);
  const saved = await saveImage(OUT_DIR, target.slug, img);
  return { name: target.name, group: target.group, files: { [img.kind]: saved }, primary: saved, source: 'GOOGLE_FAVICON', sourceUrl: url, lowResolution: true };
}

// ---------------------------------------------------------------------------
// Fuente 1: escudos ESPN de Liga 1
// ---------------------------------------------------------------------------

interface EspnTeam {
  team: { id: string; slug?: string; abbreviation?: string; displayName: string; logos?: Array<{ href: string; rel?: string[] }> };
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function fetchLiga1Crests(): Promise<Record<string, SavedLogo>> {
  // El CDN de ESPN (Akamai) rechaza user-agents que no son de navegador.
  const res = await fetchWithTimeout('https://site.api.espn.com/apis/site/v2/sports/soccer/per.1/teams', {
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`ESPN HTTP ${res.status}`);
  const json = (await res.json()) as { sports?: Array<{ leagues?: Array<{ teams?: EspnTeam[] }> }> };
  const teams = json.sports?.[0]?.leagues?.[0]?.teams ?? [];
  const out: Record<string, SavedLogo> = {};

  const results = await Promise.allSettled(
    teams.map(async ({ team }) => {
      const logo = team.logos?.find((l) => l.rel?.includes('default')) ?? team.logos?.[0];
      if (!logo) throw new Error(`Sin escudo en ESPN: ${team.displayName}`);
      const slug = slugify(team.displayName);
      const img = await downloadImage(logo.href, BROWSER_UA);
      const saved = await saveImage(CLUBS_DIR, slug, img);
      out[slug] = { name: team.displayName, group: 'CLUB_LIGA_1', files: { [img.kind]: saved }, primary: saved, source: 'ESPN', sourceUrl: logo.href };
    }),
  );
  for (const r of results) if (r.status === 'rejected') console.warn(`  ⚠ ${String(r.reason)}`);
  return out;
}

// ---------------------------------------------------------------------------
// Orquestación
// ---------------------------------------------------------------------------

async function resolveTarget(target: LogoTarget): Promise<SavedLogo> {
  const errors: string[] = [];
  for (const strategy of [fromWikimedia, fromSiteIcon, fromGoogleFavicon]) {
    try {
      const saved = await strategy(target);
      if (saved) return saved;
    } catch (err) {
      errors.push(`${strategy.name}: ${(err as Error).message}`);
    }
  }
  throw new Error(`${target.slug} — sin logo válido (${errors.join(' | ') || 'ninguna fuente disponible'})`);
}

async function runPool<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await worker(items[index]!) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
  return results;
}

interface LogoManifest {
  generatedAt: string;
  logos: Record<string, SavedLogo>;
  clubs: Record<string, SavedLogo>;
  failures: string[];
}

const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

async function loadManifest(force: boolean): Promise<LogoManifest> {
  const empty: LogoManifest = { generatedAt: new Date().toISOString(), logos: {}, clubs: {}, failures: [] };
  if (force || !existsSync(MANIFEST_PATH)) return empty;
  try {
    const previous = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) as LogoManifest;
    const stillOnDisk = (entry: SavedLogo) => existsSync(path.join(process.cwd(), 'public', entry.primary));
    return {
      ...empty,
      logos: Object.fromEntries(Object.entries(previous.logos ?? {}).filter(([, e]) => stillOnDisk(e))),
      clubs: Object.fromEntries(Object.entries(previous.clubs ?? {}).filter(([, e]) => stillOnDisk(e))),
    };
  } catch {
    return empty;
  }
}

/** Escritura serializada del manifiesto tras cada logo resuelto. */
let manifestWrite: Promise<void> = Promise.resolve();
function persistManifest(manifest: LogoManifest): Promise<void> {
  manifestWrite = manifestWrite.then(() =>
    writeFile(MANIFEST_PATH, JSON.stringify({ ...manifest, generatedAt: new Date().toISOString() }, null, 2) + '\n'),
  );
  return manifestWrite;
}

async function main() {
  const force = process.argv.includes('--force');
  await mkdir(CLUBS_DIR, { recursive: true });
  const manifest = await loadManifest(force);
  const pending = TARGETS.filter((t) => !manifest.logos[t.slug]);
  console.log(
    `Logos en ${OUT_DIR}: ${TARGETS.length - pending.length} ya presentes, ${pending.length} por descargar${force ? ' (--force)' : ''}.`,
  );

  if (pending.some((t) => t.wiki)) {
    try {
      await prefetchWikidataLogos(pending.flatMap((t) => (t.wiki ? [t.wiki] : [])));
      await prefetchCommonsUrls([...new Set([...wikidataLogoFiles.values()].filter((f): f is string => Boolean(f)))]);
      console.log(`  Wikidata: ${[...wikidataLogoFiles.values()].filter(Boolean).length} entidades con logo declarado`);
    } catch (err) {
      console.warn(`  ⚠ Wikidata/Commons no disponible, se usarán iconos de sitio: ${(err as Error).message}`);
    }
  }

  const needClubs = Object.keys(manifest.clubs).length === 0;
  const [targetResults, clubsResult] = await Promise.all([
    runPool(pending, 4, async (target) => {
      const saved = await resolveTarget(target);
      manifest.logos[target.slug] = saved;
      await persistManifest(manifest);
      console.log(`  ✓ ${target.slug.padEnd(24)} ${saved.source.padEnd(18)} ${Object.values(saved.files).join(', ')}`);
      return saved;
    }),
    needClubs
      ? fetchLiga1Crests().then(
          (v) => ({ ok: true as const, v }),
          (e: Error) => ({ ok: false as const, e }),
        )
      : Promise.resolve({ ok: true as const, v: manifest.clubs }),
  ]);

  targetResults.forEach((r) => {
    if (r.status === 'rejected') {
      const message = String((r.reason as Error).message ?? r.reason);
      manifest.failures.push(message);
      console.warn(`  ✗ ${message}`);
    }
  });

  if (clubsResult.ok) manifest.clubs = clubsResult.v;
  else manifest.failures.push(`Escudos Liga 1 (ESPN): ${clubsResult.e.message}`);
  console.log(`  ✓ ${Object.keys(manifest.clubs).length} escudos de Liga 1 desde ESPN`);

  // El escudo ESPN de Alianza Lima es PNG transparente: es la versión preferida.
  const alianzaEspn = manifest.clubs['alianza-lima'];
  if (alianzaEspn && manifest.logos['alianza-lima']?.source !== 'ESPN') {
    const img = await downloadImage(alianzaEspn.sourceUrl, BROWSER_UA);
    const saved = await saveImage(OUT_DIR, 'alianza-lima', img);
    manifest.logos['alianza-lima'] = {
      ...alianzaEspn,
      name: 'Alianza Lima',
      group: 'DEPORTES',
      files: { ...(manifest.logos['alianza-lima']?.files ?? {}), [img.kind]: saved },
      primary: saved,
    };
    manifest.failures = manifest.failures.filter((f) => !f.startsWith('alianza-lima'));
  }

  await persistManifest(manifest);

  const missingRequired = TARGETS.filter((t) => t.required && !manifest.logos[t.slug]).map((t) => t.slug);
  console.log(
    `\nResumen: ${Object.keys(manifest.logos).length}/${TARGETS.length} logos, ${Object.keys(manifest.clubs).length} escudos, ${manifest.failures.length} fallos.`,
  );
  if (missingRequired.length) {
    console.error(`Faltan logos obligatorios: ${missingRequired.join(', ')}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
