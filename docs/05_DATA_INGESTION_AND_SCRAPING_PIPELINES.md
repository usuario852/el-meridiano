# 05 — PIPELINES DE INGESTA, ENDPOINTS OFICIALES Y MOTOR DE DEDUPLICACIÓN MATEMÁTICA
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Especificación técnica exacta para los recolectores de datos de backend (`scripts/ingest-master.ts`, `scripts/delta-pulse.ts` y `scripts/fetch-logos.ts`).
**Regla de Resiliencia (Zero Single Point of Failure):** Toda llamada externa debe ejecutarse mediante `Promise.allSettled` con un `AbortSignal.timeout(8000)`. Ninguna caída parcial de un diario o API externa puede abortar la publicación de las 06:45 AM ni los pulsos de cada 2 horas.

---

> **[ERRATA v1.2 · 2026-11-15] Fuentes verificadas contra la realidad por Claude Code.** Donde este doc y la tabla siguiente difieran, **manda la tabla** (es lo que hoy funciona en `src/lib/collectors/`).
>
> | # | Tema | Lo que vale ahora |
> | :--- | :--- | :--- |
> | 1 | Códigos BCRP | Euro venta `PD04648PD`; EMBIG Perú `PD04709XD`. La tasa de referencia mensual `PD04722MM` va en una **petición aparte** (la API no mezcla series diarias y mensuales). Días `n.d.` se saltan. |
> | 2 | Bancos en la BVL | Yahoo Finance ya no sirve para `*.LM`. Fuente oficial: API de la BVL (`POST dataondemand.bvl.com.pe/v1/stock-quote/market`, `GET /v1/issuers/stock/{nemonico}`). Su historial llega con 1 día de rezago: se añade la última sesión. Yahoo queda para NYSE, índices, commodities y cripto. |
> | 3 | IFS en la BVL | Cotiza en **US$**: `bvlCurrency: 'USD'` y `bvlPricePen` convertido al TC venta BCRP (doc 01). |
> | 5 | Tasas SBS | `www.sbs.gob.pe` falla en Node (cadena TLS incompleta): se lee vía `r.jina.ai` con un reintento. "Depósito a plazo 360d" = columna **181–360 días** (MN y ME); hipotecaria = "Préstamos hipotecarios para vivienda" (MN). |
> | 6 | Hechos de importancia SMV | **Sin fuente consultable todavía** (`SIMV/Frm_HechosDeImportancia` responde 500). `latestSmvFiling` queda vacío y la banda SMV se oculta. Pendiente abierto: investigar el endpoint de "Hechos de Importancia" de la BVL desde la pestaña Red del navegador. |
> | 7 | RSS | Se siguen redirecciones 301 (Gestión y El Comercio pasaron a `/arc/outboundfeeds/...`). OjoPúblico no tiene RSS (404) y el feed `category/peru` de Bloomberg Línea viene vacío: ambos quedan como aviso por corrida hasta tener URL válida. |
> | 8 | Quiosco | Kiosko.net ya no expone `img#portada` sin JavaScript. Imagen directa `img.kiosko.net/AAAA/MM/DD/<pais>/<diario>.750.jpg`, validada como JPEG > 20 KB. `mainHeadline` queda vacío: **nunca se inventa**. En la UI la miniatura muestra solo la imagen y el nombre del diario. |
> | 10 | Clústeres | `clusterRawArticles` se mantiene literal, pero lo que va a síntesis se ordena primero por **número de medios distintos** y luego por peso (`rankClustersForSynthesis`): un hecho de 3 medios gana a 4 notas SEO de uno solo. |
> | 11 | Pulso Delta | "Prioridad alta" = peso de fuente **≥ 1.9** (Bloomberg Línea, The Economist Finance). |
> | 16 | Clima de Lima | Open-Meteo (sin clave). |
> | 17 | Videos de YouTube | **No implementado** hasta tener la lista de channel IDs oficiales y `YOUTUBE_API_KEY`. |

## 1. MATRIZ DE CONECTORES FINANCIEROS, BCRP, SBS, SMV Y LOS 4 BANCOS

### 1.1 API Oficial del Banco Central de Reserva del Perú (BCRPData)
No requiere API Key. Devuelve series estadísticas oficiales en formato JSON.
* **Endpoint Base:** `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/[CODIGOS_SERIES]/json`
* **Series Obligatorias a Consultar en Una Sola Petición:**
  * `PD04637PD`: Tipo de cambio interbancario — Compra (S/ por USD).
  * `PD04638PD`: Tipo de cambio interbancario — Venta (S/ por USD).
  * `PD04645PD`: Euro (S/ por EUR).
  * `PD04722MM`: Tasa de Interés de Referencia de la Política Monetaria del BCRP (%).
  * `PD04704XD`: Riesgo País EMBI+ Perú (puntos básicos).
  * `PN01271PM`: Inflación Mensual Lima Metropolitana (%).
* **URL Exacta de Consulta:**
  `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04637PD-PD04638PD-PD04645PD-PD04722MM-PD04704XD/json`

### 1.2 API Oficial de la Reserva Federal de EE. UU. (`FRED API`)
Usa la variable `process.env.FRED_API_KEY`.
* **Series Obligatorias:**
  * `FEDFUNDS`: Tasa efectiva de la Reserva Federal (`https://api.stlouisfed.org/fred/series/observations?series_id=FEDFUNDS&api_key=${FRED_API_KEY}&file_type=json&sort_order=desc&limit=5`).
  * `DGS10`: Rendimiento del Bono del Tesoro de EE. UU. a 10 años (`series_id=DGS10`).
  * `CPIAUCSL`: Índice de Precios al Consumidor de EE. UU. (`series_id=CPIAUCSL`).

### 1.3 Los 4 Grandes Bancos Peruanos (Doble Lectura NYSE + BVL + SBS + SMV)
Para garantizar que **BCP, BBVA, Interbank y Scotiabank** jamás tengan datos vacíos ni gráficas con huecos (`null`), el recolector combina `yahoo-finance2`, `Finnhub API`, tasas de la SBS y Hechos de Importancia de la SMV:

| Banco | Ticker NYSE (Liquidez 1s) | Ticker BVL Lima (Soles) | Respaldo Múltiplos (`Finnhub`) |
| :--- | :--- | :--- | :--- |
| **BCP (Credicorp Ltd.)** | `BAP` | `CREDITC1.LM` | `/stock/metric?symbol=BAP&metric=all` |
| **Interbank (IFS)** | `IFS` | `IFS.LM` | `/stock/metric?symbol=IFS&metric=all` |
| **BBVA Perú** | — (matriz `BBVA`, solo referencia) | `BBVAC1.LM` | Múltiplos desde BVL + EEFF SMV (**no** Finnhub `BBVA`, que es la matriz española) |
| **Scotiabank Perú** | — (matriz `BNS`, solo referencia) | `SCOTIAC1.LM` | Múltiplos desde BVL + EEFF SMV (**no** Finnhub `BNS`, que es la matriz canadiense) |

> **[ERRATA v1.1]**
> * BBVA Perú y Scotiabank Perú no cotizan en NYSE. `nyseIsParentCompany = true`, y la matriz se muestra solo como referencia gris.
> * `BAP` (NYSE) es **Credicorp** (holding) y `CREDITC1` (BVL) es **Banco de Crédito del Perú** (subsidiaria): son valores distintos. La fila se rotula "BCP · Credicorp" y nunca se convierte uno en el otro.

* **Lógica de Resiliencia para Acciones Locales BVL (`*.LM`):**
  1. Consultar `yahooFinance.quote(bvlTicker)` y `yahooFinance.chart(bvlTicker, { period1, interval })` para construir las series `1D`, `1W`, `1M`, `1Y` (**[ERRATA v1.1]** antes usaba `nyseTicker`, que para BBVA y Scotiabank graficaba la matriz extranjera). `BAP` e `IFS` agregan además su serie NYSE.
  2. Si `bvlPricePen` devuelve `null` o `0` por baja liquidez matutina, mantener el último cierre válido de `editions.markets_snapshot` y marcar **`isStaleFallback: true`** (**[ERRATA v1.1]** antes decía `false`). **Prohibido** derivar el precio BVL desde NYSE × tipo de cambio: no son el mismo valor (ver nota de la tabla).
* **Extractor de Tasas Reales SBS y Hechos de Importancia SMV:**
  * Consultar el portal de datos abiertos/tablas públicas de tasas promedio de la SBS (o vía `https://r.jina.ai/https://www.sbs.gob.pe/app/pp/EstadisticasSAEEPortal/Paginas/TIActivaTipoCreditoEmpresa.aspx`) para poblar `sbsRates` (`termDepositPen360d`, `termDepositUsd360d`, `mortgageAvgPen`).
  * Consultar el feed de **Hechos de Importancia de la SMV** filtrando las palabras clave `["BANCO DE CREDITO", "CREDICORP", "BBVA PERU", "INTERBANK", "IFS", "SCOTIABANK PERU"]` para poblar `latestSmvFiling`.

### 1.4 Commodities, Índices Globales y Cripto (Solo BTC y ETH)
Consultar en un único bloque paralelo de `yahooFinance.quote()` y `.chart()`:
* **Índices:** `^GSPC` (S&P 500), `^IXIC` (Nasdaq), `^DJI` (Dow Jones), `EPU` (iShares MSCI Peru ETF / Proxy BVL en tiempo real), `^TNX` (Bono 10Y).
* **Metales (Clave para Perú):** `GC=F` (Oro), `SI=F` (Plata), `HG=F` (Cobre), `ZNC=F` (Zinc), `LIT` (Litio ETF).
* **Energía y Agricultura:** `CL=F` (Petróleo WTI), `BZ=F` (Petróleo Brent), `NG=F` (Gas Natural), `ZW=F` (Trigo), `ZC=F` (Maíz), `ZS=F` (Soya).
* **Criptomonedas (Estrictamente solo estas 2):** `BTC-USD` (Bitcoin) y `ETH-USD` (Ethereum).

---

## 2. CATÁLOGO DE ENDPOINTS DE PRENSA Y EXTRACCIÓN PROFUNDA

### 2.1 Fuentes RSS / Atom / API Verificadas (`src/config/news-sources.ts`)
El recolector itera sobre este arreglo oficial, descartando automáticamente cualquier dominio en la Lista Negra (`infobae`, `trome`, `ojo`, `panamericana`, `latina`, `atv`, `americatv`):

```typescript
// src/config/news-sources.ts
export interface NewsFeedConfig {
  outletName: string;
  logoSlug: string;
  rssUrl: string;
  defaultGeo: 'PERU' | 'MUNDO' | 'AMBOS';
  defaultCategory: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
  lang: 'ES' | 'EN';
  priorityWeight: number; // 1.0 a 2.0 (Bloomberg Línea tiene 2.0)
  isPaywall: boolean;
}

export const OFFICIAL_NEWS_FEEDS: NewsFeedConfig[] = [
  // PRIORIDAD #1: EJE BLOOMBERG LÍNEA
  { outletName: 'Bloomberg Línea', logoSlug: '/logos/bloomberg-linea.png', rssUrl: 'https://www.bloomberglinea.com/arc/outboundfeeds/rss/?outputType=xml', defaultGeo: 'AMBOS', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 2.0, isPaywall: false },
  { outletName: 'Bloomberg Línea Perú', logoSlug: '/logos/bloomberg-linea.png', rssUrl: 'https://www.bloomberglinea.com/arc/outboundfeeds/rss/category/peru/?outputType=xml', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 2.0, isPaywall: false },

  // PRENSA ECONÓMICA Y POLÍTICA PERUANA
  { outletName: 'Gestión', logoSlug: '/logos/gestion.png', rssUrl: 'https://gestion.pe/arcio/rss/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'El Comercio (Economía)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arcio/rss/category/economia/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.5, isPaywall: true },
  { outletName: 'El Comercio (Política)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arcio/rss/category/politica/', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: true },
  { outletName: 'La República (Política)', logoSlug: '/logos/la-republica.png', rssUrl: 'https://larepublica.pe/rss/politica.xml', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'La República (Economía)', logoSlug: '/logos/la-republica.png', rssUrl: 'https://larepublica.pe/rss/economia.xml', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'RPP Noticias', logoSlug: '/logos/rpp.png', rssUrl: 'https://rpp.pe/feed/economia', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'OjoPúblico', logoSlug: '/logos/ojopublico.png', rssUrl: 'https://ojo-publico.com/rss.xml', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'Rumbo Minero', logoSlug: '/logos/rumbo-minero.png', rssUrl: 'https://www.rumbominero.com/feed/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },

  // PRENSA GLOBAL Y REGIONAL DE ÉLITE
  { outletName: 'The Economist (Finance)', logoSlug: '/logos/the-economist.svg', rssUrl: 'https://www.economist.com/finance-and-economics/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.9, isPaywall: true },
  { outletName: 'The Economist (Americas)', logoSlug: '/logos/the-economist.svg', rssUrl: 'https://www.economist.com/the-americas/rss.xml', defaultGeo: 'AMBOS', defaultCategory: 'POLITICA', lang: 'EN', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'El País (Internacional)', logoSlug: '/logos/el-pais.svg', rssUrl: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.7, isPaywall: true },
  { outletName: 'El País (Economía)', logoSlug: '/logos/el-pais.svg', rssUrl: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.6, isPaywall: true },
  { outletName: 'Financial Times', logoSlug: '/logos/ft.svg', rssUrl: 'https://www.ft.com/rss/home/international', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'CNBC Markets', logoSlug: '/logos/cnbc.svg', rssUrl: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'Diario Financiero (Chile)', logoSlug: '/logos/df-chile.png', rssUrl: 'https://www.df.cl/noticias/site/list/port/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: true },

  // TECNOLOGÍA INTEGRADA EN ECONOMÍA Y GEOPOLÍTICA
  { outletName: 'TechCrunch', logoSlug: '/logos/techcrunch.svg', rssUrl: 'https://techcrunch.com/feed/', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'Ars Technica', logoSlug: '/logos/arstechnica.svg', rssUrl: 'https://feeds.arstechnica.com/arstechnica/index', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'Xataka', logoSlug: '/logos/xataka.png', rssUrl: 'https://www.xataka.com/feedburner.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.2, isPaywall: false },

  // CULTURA, CINE Y MÚSICA GLOBAL
  { outletName: 'Variety', logoSlug: '/logos/variety.svg', rssUrl: 'https://variety.com/feed/', defaultGeo: 'MUNDO', defaultCategory: 'CULTURA', lang: 'EN', priorityWeight: 1.2, isPaywall: false },
  { outletName: 'Rolling Stone', logoSlug: '/logos/rolling-stone.svg', rssUrl: 'https://www.rollingstone.com/music/music-news/feed/', defaultGeo: 'MUNDO', defaultCategory: 'CULTURA', lang: 'EN', priorityWeight: 1.1, isPaywall: false }
];
```

### 2.2 Conector Nativo de *The Guardian Open Platform API*
Usa `process.env.GUARDIAN_API_KEY`. Devuelve el cuerpo completo del artículo (`show-fields=bodyText,trailText,thumbnail,byline`):
* **Endpoint Exacto:**
  `https://content.guardianapis.com/search?section=world|business|technology&show-fields=headline,trailText,bodyText,thumbnail&page-size=15&api-key=${GUARDIAN_API_KEY}`

### 2.3 Extractor Profundo de Metadatos y Validador de Fotografía HD (`extractVerifiedArticleData`)
Cuando un ítem RSS trae poco texto o carece de imagen en el XML, el recolector visita la URL original y aplica 3 capas de extracción:

1. **Extracción de `application/ld+json` y OpenGraph con `cheerio`:**
   * Busca `<script type="application/ld+json">` de tipo `NewsArticle` o `ReportageNewsArticle` para obtener `articleBody`, `image.url`, `datePublished` y `author`.
   * Extrae `meta[property="og:image"]` y los primeros 5 párrafos `<article p>`.
2. **Fallback con `r.jina.ai` (Para sitios con renderizado dinámico complejo):**
   * Si `cheerio` obtiene menos de 250 caracteres de texto útil, realiza un `fetch('https://r.jina.ai/' + articleUrl, { headers: { 'Accept': 'application/json' } })` que devuelve el artículo limpio en Markdown sin anuncios ni menús.
3. **Validación Estricta de Fotografía Periodística Real (`validateRealPressPhoto`):**
   * Antes de aceptar una `og:image`, verifica que:
     * La URL no contenga palabras de imagen genérica (`"logo"`, `"default"`, `"placeholder"`, `"avatar"`, `"1x1"`).
     * Una petición `fetch(imageUrl, { method: 'HEAD' })` devuelva `status === 200` y un `content-length` **mayor a `15,000` bytes (15 KB)** (descartando íconos borrosos o miniaturas rotas).
   * Si la foto no pasa la prueba, asigna automáticamente `assetType: 'PURE_TYPOGRAPHIC_FALLBACK'` para que la UI renderice la lámina tipográfica de *The Economist*.

### 2.4 Captura del Quiosco Visual de Portadas Impresas (`Kiosko.net`)
A las 06:15 AM, el recolector extrae las imágenes reales de las primeras planas impresas del día desde las rutas estructuradas de *Kiosko.net*:
* **Perú:** `https://es.kiosko.net/pe/np/pe_gestion.html`, `pe_comercio.html`, `pe_republica.html`.
* **Mundo:** `https://es.kiosko.net/es/np/elpais.html`, `https://es.kiosko.net/uk/np/ft_uk.html`, `https://es.kiosko.net/us/np/wsj.html`.
* Extrae el `src` de `img#portada` (`https://img.kiosko.net/YYYY/MM/DD/pe/pe_gestion.750.jpg`) y verifica `status === 200`.

---

## 3. CONECTORES DE DEPORTES (ALIANZA LIMA, LIGAS, F1, UFC, ESPORTS) Y CULTURA LIMA

### 3.1 Fútbol, NBA, Tenis y UFC (`ESPN Hidden Public API` — Costo $0.00, Sin API Key)
Endpoints JSON directos que devuelven marcadores, escudos oficiales en PNG transparente, estado del partido y estadísticas:
* **Liga 1 Perú (Con filtro especial para Alianza Lima):**
  `https://site.api.espn.com/apis/site/v2/sports/soccer/per.1/scoreboard`
  `https://site.api.espn.com/apis/v2/sports/soccer/per.1/standings`
* **Copa Libertadores:** `.../sports/soccer/conmebol.libertadores/scoreboard`
* **UEFA Champions League:** `.../sports/soccer/uefa.champions/scoreboard`
* **Premier League / LaLiga / Serie A / Bundesliga / Liga Argentina:**
  `eng.1` | `esp.1` | `ita.1` | `ger.1` | `arg.1`
* **NBA:** `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard`
* **Tenis ATP / WTA:** `https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard`
* **UFC (MMA):** `https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard`

### 3.2 Fórmula 1 (`OpenF1 API` + `Ergast/Jolpica F1 API` — Costo $0.00)
* **Última sesión y posiciones:** `https://api.openf1.org/v1/sessions?year=2026` y `https://api.jolpi.ca/ergast/f1/current/last/results.json` + `/driverStandings.json`.

### 3.3 Esports Tier-1: League of Legends y CS2 (`PandaScore API`)
Usa `process.env.PANDASCORE_API_KEY`.
* **League of Legends (Worlds, MSI, LCK, LEC, LPL):**
  `https://api.pandascore.co/lol/matches/running?token=${PANDASCORE_API_KEY}` y `/lol/matches/past?per_page=8` (filtrando ligas `tier === 's'` o `tier === 'a'`).
* **Counter-Strike 2 (Majors / S-Tier):**
  `https://api.pandascore.co/csgo/matches/past?per_page=5&token=${PANDASCORE_API_KEY}`.

### 3.4 Videos Oficiales (`YouTube Data API v3`) y Cartelera Cultural de Lima (`TMDB` + Scrapers)
* **YouTube Highlights:** Busca únicamente en canales verificados (*L1 MAX, ESPN Fans, UEFA, NBA, FORMULA 1, UFC, LCK Global, Bloomberg Television*) videos subidos en las últimas 24h (`publishedAfter`) y comprueba `status.embeddable` mediante `videos.list(part='status')`.
* **Cine en Cartelera Peruana (`TMDB API`):**
  `https://api.themoviedb.org/3/movie/now_playing?api_key=${TMDB_API_KEY}&language=es-PE&region=PE`
* **Conciertos Confirmados en Lima:**
  Extracción vía `r.jina.ai` o `cheerio` de las portadas de eventos de `teleticket.com.pe` (categoría Conciertos) y `joinnus.com`, más agenda de exposiciones del `mali.pe` y `granteatronacional.pe`.

---

## 4. ALGORITMO DE PRE-AGRUPACIÓN Y DEDUPLICACIÓN MATEMÁTICA EN NODE.JS (COSTO $0.00)

Antes de llamar a OpenAI, el script agrupa localmente los ~150 artículos crudos en **Clústeres de Hechos Únicos** para ahorrar un 75% de tokens y asegurar que cada dossier tenga de 2 a 6 fuentes reales:

```typescript
// src/lib/news-clusterer.ts
import crypto from 'crypto';

const STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'en', 'un', 'una', 'por', 'para', 'con', 'ante', 'sobre',
  'tras', 'que', 'se', 'su', 'al', 'como', 'mas', 'pero', 'the', 'of', 'in', 'to', 'and', 'for', 'on', 'with'
]);

export function extractSignificantTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Quita tildes para comparar limpio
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

export function clusterRawArticles(rawArticles: any[], similarityThreshold = 0.28) {
  const clusters: Array<{
    clusterHash: string;
    primaryGeo: 'PERU' | 'MUNDO' | 'AMBOS';
    primaryCategory: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
    articles: any[];
  }> = [];

  for (const article of rawArticles) {
    let matchedCluster = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      const rep = cluster.articles[0];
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
      const sortedCoreTokens = [...extractSignificantTokens(article.title)].sort().slice(0, 6).join('-');
      const clusterHash = crypto.createHash('sha256').update(sortedCoreTokens).digest('hex').slice(0, 16);
      clusters.push({
        clusterHash,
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
```

---

## 5. LÓGICA DIFERENCIAL DEL PULSO DELTA CADA 2 HORAS (`scripts/delta-pulse.ts`)

Cuando corre el script ligero a las **09:00, 11:00, 13:00, 15:00, 17:00, 19:00 y 21:00 (Hora Lima)**:
1. **Paso 1 ($0.00 IA):** Actualiza en Supabase el objeto `editions.markets_snapshot` (precios en vivo de los 4 bancos, dólar BCRP, bolsas, commodities, BTC/ETH) y `editions.sports_hub` (marcadores en vivo de Alianza Lima, Liga 1, Champions, NBA, F1, UFC).
2. **Paso 2 (Detección de Novedad Pura):**
   * Descarga únicamente los ítems RSS publicados en los **últimos 125 minutos**.
   * Compara sus tokens contra los `dossiers` que ya existen hoy en Supabase:
     * **Caso A (Ya existe y no aporta cifras nuevas):** Se ignora (`0 tokens` gastados).
     * **Caso B (Evolución importante de un dossier existente de hoy):** Envía solo ese ítem a OpenAI para actualizar el dossier con `is_intraday_update: true`, `pulse_hour: '13:00'` y el texto de 2 líneas `what_changed_today_banner`.
     * **Caso C (Noticia urgente 100% nueva con al menos 2 medios o prioridad alta):** Genera un nuevo dossier y lo inserta arriba con el sello `[ÚLTIMA HORA — 13:00 PM]`.
3. **Paso 3:** Dispara un `POST` al webhook `/api/revalidate` de Vercel para refrescar la caché estática al instante.