/**
 * Recolector financiero (MD #5 §1): BCRP, FRED, BVL, Yahoo Finance, Finnhub y SBS.
 *
 * Correcciones respecto a la spec v1.1, verificadas contra las APIs reales el 15/11/2026:
 *  - BCRP: `PD04645PD` es "TC Cierre Compra 01:30 PM" y `PD04704XD` es "Oro Londres". El euro es
 *    `PD04648PD` (venta) y el EMBIG Perú es `PD04709XD`. La tasa de referencia `PD04722MM` es mensual
 *    y se consulta aparte (la API no mezcla frecuencias en una petición).
 *  - BVL: Yahoo Finance ya no devuelve cotizaciones para `*.LM`. Se usa la API oficial de la BVL
 *    (dataondemand.bvl.com.pe), la misma que alimenta bvl.com.pe.
 *  - FRED: sin `FRED_API_KEY` se usa el CSV público oficial (fredgraph.csv), que no requiere clave.
 */
import YahooFinance from 'yahoo-finance2';
import type {
  HistoricalDataPoint,
  MarketAssetQuote,
  MarketsSnapshot,
  PeruvianBankCard,
  PriceCauseEventMarker,
} from '@/types/meridiano';
import { clockLima, daysAgoIsoLima, todayIsoLima } from '@/lib/lima-time';
import { logoForSlug } from '@/lib/logos';
import { fetchJson, fetchText, fetchViaJina, round, type RunLog } from '@/lib/net';
import { fetchSmvFilings } from '@/lib/collectors/smv-filings';

type History = MarketAssetQuote['history'];

const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

// ---------------------------------------------------------------------------
// BCRP
// ---------------------------------------------------------------------------

interface BcrpResponse {
  config: { series: Array<{ name: string }> };
  periods: Array<{ name: string; values: string[] }>;
}

const BCRP_MONTHS: Record<string, string> = {
  Ene: '01', Feb: '02', Mar: '03', Abr: '04', May: '05', Jun: '06',
  Jul: '07', Ago: '08', Set: '09', Sep: '09', Oct: '10', Nov: '11', Dic: '12',
};

/** '13.Nov.26' → '2026-11-13' */
function bcrpDayToIso(name: string): string | null {
  const m = /^(\d{2})\.(\w{3})\.(\d{2})$/.exec(name);
  if (!m) return null;
  const month = BCRP_MONTHS[m[2]!];
  return month ? `20${m[3]}-${month}-${m[1]}` : null;
}

function parseBcrpValue(raw: string | undefined): number | null {
  if (!raw || raw === 'n.d.') return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

interface BcrpDaily {
  buyPen: number;
  sellPen: number;
  euroPen: number;
  embiPeruBps: number;
  usdPenHistory: HistoricalDataPoint[];
  eurPenHistory: HistoricalDataPoint[];
  usdLastDate: string;
  eurLastDate: string;
}

const BCRP_DAILY_SERIES = ['PD04637PD', 'PD04638PD', 'PD04648PD', 'PD04709XD'] as const;

async function fetchBcrpDaily(): Promise<BcrpDaily> {
  const url = `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/${BCRP_DAILY_SERIES.join('-')}/json/${daysAgoIsoLima(370)}/${todayIsoLima()}`;
  const data = await fetchJson<BcrpResponse>(url, {}, 20_000);
  const rows = data.periods
    .map((p) => ({ date: bcrpDayToIso(p.name), values: p.values.map(parseBcrpValue) }))
    .filter((r): r is { date: string; values: (number | null)[] } => r.date !== null);

  const lastValid = (index: number) => [...rows].reverse().find((r) => r.values[index] !== null);
  const buy = lastValid(0);
  const sell = lastValid(1);
  const euro = lastValid(2);
  const embi = lastValid(3);
  if (!buy || !sell || !euro || !embi) throw new Error('BCRP sin valores válidos para TC, euro o EMBIG');

  const series = (index: number): HistoricalDataPoint[] =>
    rows.filter((r) => r.values[index] !== null).map((r) => ({ time: r.date, value: round(r.values[index]!, 4) }));

  return {
    buyPen: round(buy.values[0]!, 3),
    sellPen: round(sell.values[1]!, 3),
    euroPen: round(euro.values[2]!, 3),
    embiPeruBps: Math.round(embi.values[3]!),
    usdPenHistory: series(1),
    eurPenHistory: series(2),
    usdLastDate: sell.date,
    eurLastDate: euro.date,
  };
}

async function fetchBcrpReferenceRate(): Promise<number> {
  const now = new Date();
  const from = `${now.getUTCFullYear() - 1}-${now.getUTCMonth() + 1}`;
  const to = `${now.getUTCFullYear()}-${now.getUTCMonth() + 1}`;
  const data = await fetchJson<BcrpResponse>(
    `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04722MM/json/${from}/${to}`,
    {},
    20_000,
  );
  const last = [...data.periods].reverse().map((p) => parseBcrpValue(p.values[0])).find((v) => v !== null);
  if (last == null) throw new Error('BCRP sin tasa de referencia (PD04722MM)');
  return last;
}

// ---------------------------------------------------------------------------
// FRED
// ---------------------------------------------------------------------------

async function fetchFredLatest(seriesId: 'FEDFUNDS' | 'DGS10'): Promise<number> {
  const key = process.env.FRED_API_KEY;
  if (key) {
    const data = await fetchJson<{ observations: Array<{ value: string }> }>(
      `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${key}&file_type=json&sort_order=desc&limit=10`,
    );
    const v = data.observations.map((o) => Number.parseFloat(o.value)).find(Number.isFinite);
    if (v !== undefined) return v;
  }
  // CSV público oficial de FRED: no requiere clave.
  const csv = await fetchText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}`, {}, 20_000);
  const values = csv
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => Number.parseFloat(line.split(',')[1] ?? ''))
    .filter(Number.isFinite);
  const last = values.at(-1);
  if (last === undefined) throw new Error(`FRED ${seriesId} sin observaciones`);
  return last;
}

// ---------------------------------------------------------------------------
// Yahoo Finance: activos globales e historiales
// ---------------------------------------------------------------------------

interface AssetSpec {
  symbol: string;
  name: string;
  category: MarketAssetQuote['category'];
  unit: string;
}

/** MD #5 §1.4 (índices, metales, energía, agro y solo BTC/ETH). */
export const GLOBAL_ASSETS: AssetSpec[] = [
  { symbol: 'EPU', name: 'iShares MSCI Peru (proxy BVL)', category: 'INDEX_PERU', unit: 'USD' },
  { symbol: '^GSPC', name: 'S&P 500', category: 'INDEX_US', unit: 'pts' },
  { symbol: '^IXIC', name: 'Nasdaq', category: 'INDEX_US', unit: 'pts' },
  { symbol: '^DJI', name: 'Dow Jones', category: 'INDEX_US', unit: 'pts' },
  { symbol: '^TNX', name: 'Bono EE. UU. 10A', category: 'BONDS_MACRO', unit: '%' },
  { symbol: 'GC=F', name: 'Oro', category: 'METALS', unit: 'USD/oz' },
  { symbol: 'SI=F', name: 'Plata', category: 'METALS', unit: 'USD/oz' },
  { symbol: 'HG=F', name: 'Cobre', category: 'METALS', unit: 'USD/lb' },
  { symbol: 'ZNC=F', name: 'Zinc', category: 'METALS', unit: 'USD/t' },
  { symbol: 'LIT', name: 'Litio (ETF)', category: 'METALS', unit: 'USD' },
  { symbol: 'CL=F', name: 'Petróleo WTI', category: 'ENERGY', unit: 'USD/bbl' },
  { symbol: 'BZ=F', name: 'Petróleo Brent', category: 'ENERGY', unit: 'USD/bbl' },
  { symbol: 'NG=F', name: 'Gas Natural', category: 'ENERGY', unit: 'USD/MMBtu' },
  { symbol: 'ZW=F', name: 'Trigo', category: 'AGRI', unit: 'USc/bu' },
  { symbol: 'ZC=F', name: 'Maíz', category: 'AGRI', unit: 'USc/bu' },
  { symbol: 'ZS=F', name: 'Soya', category: 'AGRI', unit: 'USc/bu' },
  { symbol: 'BTC-USD', name: 'Bitcoin', category: 'CRYPTO', unit: 'USD' },
  { symbol: 'ETH-USD', name: 'Ethereum', category: 'CRYPTO', unit: 'USD' },
];

interface ChartQuote {
  date: Date;
  close: number | null;
}

async function yahooChart(symbol: string, period1: Date, interval: '15m' | '1d'): Promise<ChartQuote[]> {
  const result = (await yahoo.chart(symbol, { period1, interval }, { validateResult: false })) as { quotes?: ChartQuote[] };
  return (result.quotes ?? []).filter((q) => q.close != null && Number.isFinite(q.close));
}

function dailyPoints(quotes: ChartQuote[]): HistoricalDataPoint[] {
  return quotes.map((q) => ({ time: q.date.toISOString().slice(0, 10), value: round(q.close!, 4) }));
}

/** Construye 1W/1M/1Y desde la serie diaria de un año, y 1D desde la intradía de la última sesión. */
function buildHistory(daily: HistoricalDataPoint[], intraday: ChartQuote[]): History {
  const lastSessionDay = intraday.at(-1)?.date.toISOString().slice(0, 10);
  const oneDay = intraday
    .filter((q) => q.date.toISOString().slice(0, 10) === lastSessionDay)
    .map((q) => ({ time: String(Math.floor(q.date.getTime() / 1000)), value: round(q.close!, 4) }));
  return { '1D': oneDay, '1W': daily.slice(-5), '1M': daily.slice(-22), '1Y': daily };
}

async function fetchYahooAsset(spec: AssetSpec, markers: PriceCauseEventMarker[]): Promise<MarketAssetQuote> {
  const [quote, daily, intraday] = await Promise.all([
    yahoo.quote(spec.symbol) as Promise<{
      regularMarketPrice?: number;
      regularMarketChange?: number;
      regularMarketChangePercent?: number;
      regularMarketTime?: Date;
    }>,
    yahooChart(spec.symbol, new Date(Date.now() - 370 * 86_400_000), '1d'),
    yahooChart(spec.symbol, new Date(Date.now() - 4 * 86_400_000), '15m'),
  ]);
  if (quote.regularMarketPrice == null) throw new Error(`Yahoo sin precio para ${spec.symbol}`);
  return {
    symbol: spec.symbol,
    name: spec.name,
    category: spec.category,
    price: round(quote.regularMarketPrice, 4),
    unit: spec.unit,
    changeAbsolute: round(quote.regularMarketChange ?? 0, 4),
    changePercent: round(quote.regularMarketChangePercent ?? 0, 2),
    updatedAtLima: clockLima(quote.regularMarketTime ?? new Date()),
    history: buildHistory(dailyPoints(daily), intraday),
    eventMarkers: markers.filter((m) => m.ticker === spec.symbol),
  };
}

function fxAsset(
  symbol: 'USD/PEN' | 'EUR/PEN',
  name: string,
  price: number,
  history: HistoricalDataPoint[],
  intraday: ChartQuote[],
  markers: PriceCauseEventMarker[],
  lastDate: string,
): MarketAssetQuote {
  const previous = history.at(-2)?.value ?? price;
  return {
    symbol,
    name,
    category: 'FX',
    price,
    unit: 'S/',
    changeAbsolute: round(price - previous, 4),
    changePercent: previous ? round(((price - previous) / previous) * 100, 2) : 0,
    updatedAtLima: `Cierre BCRP ${lastDate}`,
    history: buildHistory(history.slice(-260), intraday),
    eventMarkers: markers.filter((m) => m.ticker === symbol),
  };
}

// ---------------------------------------------------------------------------
// Los 4 Grandes Bancos Peruanos (BVL + NYSE + SBS)
// ---------------------------------------------------------------------------

interface BankSpec {
  bankCode: PeruvianBankCard['bankCode'];
  displayName: string;
  logoSlug: string;
  nyseTicker: string;
  nyseIsParentCompany: boolean;
  bvlNemonico: string;
  sbsName: string;
}

const BANKS: BankSpec[] = [
  // BAP (NYSE) es Credicorp (holding); CREDITC1 (BVL) es Banco de Crédito del Perú. Nunca se convierten.
  { bankCode: 'BCP', displayName: 'BCP · Credicorp', logoSlug: 'bcp', nyseTicker: 'BAP', nyseIsParentCompany: false, bvlNemonico: 'CREDITC1', sbsName: 'Crédito' },
  { bankCode: 'BBVA', displayName: 'BBVA Perú', logoSlug: 'bbva', nyseTicker: 'BBVA', nyseIsParentCompany: true, bvlNemonico: 'BBVAC1', sbsName: 'BBVA' },
  { bankCode: 'INTERBANK', displayName: 'Interbank (IFS)', logoSlug: 'interbank', nyseTicker: 'IFS', nyseIsParentCompany: false, bvlNemonico: 'IFS', sbsName: 'Interbank' },
  { bankCode: 'SCOTIABANK', displayName: 'Scotiabank Perú', logoSlug: 'scotiabank', nyseTicker: 'BNS', nyseIsParentCompany: true, bvlNemonico: 'SCOTIAC1', sbsName: 'Scotiabank' },
];

const BVL_HEADERS = { Origin: 'https://www.bvl.com.pe', Referer: 'https://www.bvl.com.pe/' };

interface BvlMarketRow {
  nemonico: string;
  last: number | null;
  previous: number | null;
  percentageChange: number | null;
  currency: string;
  lastDate: string;
}

interface BvlHistoryRow {
  date: string;
  close: number | null;
  yesterdayClose: number | null;
}

async function fetchBvlMarket(): Promise<BvlMarketRow[]> {
  const data = await fetchJson<{ content?: BvlMarketRow[] } | BvlMarketRow[]>(
    'https://dataondemand.bvl.com.pe/v1/stock-quote/market',
    {
      method: 'POST',
      headers: { ...BVL_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sector: '', today: true, companyCode: '', inputCompany: '' }),
    },
    15_000,
  );
  return Array.isArray(data) ? data : (data.content ?? []);
}

async function fetchBvlHistory(nemonico: string): Promise<BvlHistoryRow[]> {
  const rows = await fetchJson<BvlHistoryRow[]>(
    `https://dataondemand.bvl.com.pe/v1/issuers/stock/${nemonico}?startDate=${daysAgoIsoLima(370)}&endDate=${todayIsoLima()}`,
    { headers: BVL_HEADERS },
    15_000,
  );
  return rows.filter((r) => r.close != null && r.close > 0).sort((a, b) => a.date.localeCompare(b.date));
}

/** Tasas SBS (MD #5 §1.3) vía r.jina.ai: tablas en Markdown, últimos 30 días útiles. */
interface SbsRates {
  asOf: string;
  byBank: Record<string, PeruvianBankCard['sbsRates']>;
}

interface MarkdownTable {
  header: string[];
  rows: string[][];
  labels: string[];
}

function parseSbsMarkdownTables(markdown: string): MarkdownTable[] {
  const lines = markdown.split('\n');
  const tables: MarkdownTable[] = [];
  let current: MarkdownTable | null = null;
  for (const line of lines) {
    if (line.startsWith('Tasa Anual')) {
      current = { header: line.split('|').map((c) => c.trim()), rows: [], labels: [] };
      tables.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      // Filas de datos: números o "-" (sin dato). Una fila solo de "-" es un banco sin operaciones y
      // se conserva para no desalinear filas y etiquetas. El separador "| --- |" no pasa el filtro.
      if (cells.every((c) => /^(-?\d+(\.\d+)?|-)$/.test(c))) current.rows.push(cells);
      continue;
    }
    // Las etiquetas de fila siguen a la tabla. Las categorías en negrita (**Hipotecarios**) también
    // tienen fila propia, así que se conservan; solo se descartan viñetas ("*   ") y enlaces.
    const label = line.trim();
    if (label && !/^\*\s/.test(label) && !label.startsWith('[')) current.labels.push(label.replace(/\*\*/g, ''));
  }
  return tables;
}

const num = (cell: string | undefined): number | null => {
  const n = Number.parseFloat(cell ?? '');
  return Number.isFinite(n) ? n : null;
};

/** r.jina.ai a veces devuelve la página a medio renderizar: un reintento tras 3 s. */
async function fetchSbsRatesWithRetry(): Promise<SbsRates> {
  try {
    return await fetchSbsRates();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    return fetchSbsRates();
  }
}

async function fetchSbsRates(): Promise<SbsRates> {
  const base = 'https://www.sbs.gob.pe/app/pp/EstadisticasSAEEPortal/Paginas';
  const [passiveMd, activeMd] = await Promise.all([
    fetchViaJina(`${base}/TIPasivaDepositoEmpresa.aspx?tip=B`),
    fetchViaJina(`${base}/TIActivaTipoCreditoEmpresa.aspx?tip=B`),
  ]);
  const asOf = /al (\d{2}\/\d{2}\/\d{4})/.exec(passiveMd)?.[1] ?? '';
  const passive = parseSbsMarkdownTables(passiveMd);
  const active = parseSbsMarkdownTables(activeMd);
  // Pasivas: tabla 0 = Moneda Nacional, tabla 2 = Moneda Extranjera. Columnas:
  // [Ahorro, Plazo ≤30, 31-90, 91-180, 181-360, >360, Plazo promedio, CTS] → 181-360 días = índice 4.
  const pen = passive[0];
  const usd = passive[2];
  // Activas: tabla 0 = Moneda Nacional; bancos en columnas, tipos de crédito en filas.
  const credit = active[0];
  if (!pen || !usd || !credit) throw new Error('SBS: estructura de tablas inesperada');
  if (credit.rows.length !== credit.labels.length || pen.rows.length !== pen.labels.length || usd.rows.length !== usd.labels.length) {
    throw new Error('SBS: filas y etiquetas no coinciden; la página cambió de estructura');
  }
  const mortgageRow = credit.rows[credit.labels.indexOf('Préstamos hipotecarios para vivienda')];
  if (!mortgageRow) throw new Error('SBS: no se encontró la fila de préstamos hipotecarios');

  const byBank: SbsRates['byBank'] = {};
  for (const bank of BANKS) {
    const penRow = pen.rows[pen.labels.indexOf(bank.sbsName)];
    const usdRow = usd.rows[usd.labels.indexOf(bank.sbsName)];
    const mortgageCol = credit.header.slice(1).indexOf(bank.sbsName);
    const termPen = num(penRow?.[4]);
    const termUsd = num(usdRow?.[4]);
    const mortgage = mortgageCol >= 0 ? num(mortgageRow[mortgageCol]) : null;
    if (termPen === null || termUsd === null || mortgage === null) throw new Error(`SBS: tasas incompletas para ${bank.sbsName}`);
    byBank[bank.bankCode] = { termDepositPen360d: termPen, termDepositUsd360d: termUsd, mortgageAvgPen: mortgage };
  }
  return { asOf, byBank };
}

async function fetchFinnhubRoe(symbol: string): Promise<number | null> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) return null;
  const data = await fetchJson<{ metric?: Record<string, number | null> }>(
    `https://finnhub.io/api/v1/stock/metric?symbol=${symbol}&metric=all&token=${key}`,
  );
  const roe = data.metric?.roeTTM ?? data.metric?.roeRfy ?? null;
  return roe == null ? null : round(roe, 2);
}

async function buildBankCard(
  spec: BankSpec,
  market: BvlMarketRow[],
  sbs: SbsRates['byBank'][string],
  usdPenSell: number,
  previous: PeruvianBankCard | undefined,
  markers: PriceCauseEventMarker[],
  log: RunLog,
): Promise<PeruvianBankCard> {
  const [historyResult, nyseResult, roeResult] = await Promise.allSettled([
    fetchBvlHistory(spec.bvlNemonico),
    yahoo.quote(spec.nyseTicker) as Promise<{
      regularMarketPrice?: number;
      regularMarketChangePercent?: number;
      trailingPE?: number;
      dividendYield?: number;
      trailingAnnualDividendYield?: number;
    }>,
    spec.nyseIsParentCompany ? Promise.resolve(null) : fetchFinnhubRoe(spec.nyseTicker),
  ]);

  const history = historyResult.status === 'fulfilled' ? historyResult.value : [];
  if (historyResult.status === 'rejected') log.warn(`BVL historial ${spec.bvlNemonico}`, historyResult.reason);
  const nyse = nyseResult.status === 'fulfilled' ? nyseResult.value : null;
  if (nyseResult.status === 'rejected') log.warn(`NYSE ${spec.nyseTicker}`, nyseResult.reason);
  if (roeResult.status === 'rejected') log.warn(`Finnhub ROE ${spec.nyseTicker}`, roeResult.reason);

  // IFS cotiza en la BVL en dólares (US$). El contrato solo admite `bvlPricePen`, así que se expresa
  // en soles con el TC venta BCRP del día: es el mismo valor, solo cambia la moneda de lectura.
  const toPen = (value: number, currency: string) => (currency.includes('US') ? value * usdPenSell : value);

  const today = market.find((row) => row.nemonico === spec.bvlNemonico && row.last != null && row.last > 0);
  let bvlPricePen: number;
  let bvlChangePercent: number;
  let isStaleFallback = false;
  if (today) {
    bvlPricePen = toPen(today.last!, today.currency);
    bvlChangePercent = today.percentageChange ?? 0;
  } else if (history.length) {
    // Sin negociación en la última sesión: último cierre válido, marcado como respaldo (ERRATA v1.1).
    const last = history.at(-1)!;
    const currency = spec.bvlNemonico === 'IFS' ? 'US$' : 'S/';
    bvlPricePen = toPen(last.close!, currency);
    bvlChangePercent = last.yesterdayClose ? ((last.close! - last.yesterdayClose) / last.yesterdayClose) * 100 : 0;
    isStaleFallback = true;
  } else if (previous) {
    bvlPricePen = previous.bvlPricePen;
    bvlChangePercent = previous.bvlChangePercent;
    isStaleFallback = true;
  } else {
    throw new Error(`Sin precio BVL para ${spec.bvlNemonico} ni edición previa`);
  }

  const daily: HistoricalDataPoint[] = history.map((r) => ({
    time: r.date,
    value: round(toPen(r.close!, spec.bvlNemonico === 'IFS' ? 'US$' : 'S/'), 4),
  }));
  // El historial de la BVL se publica con un día de rezago: se añade la sesión más reciente.
  const todayDate = today?.lastDate.slice(0, 10);
  if (today && todayDate && (!daily.length || todayDate > daily.at(-1)!.time)) {
    daily.push({ time: todayDate, value: round(bvlPricePen, 4) });
  }

  const yieldRaw = nyse?.dividendYield ?? (nyse?.trailingAnnualDividendYield != null ? nyse.trailingAnnualDividendYield * 100 : undefined);

  return {
    bankCode: spec.bankCode,
    displayName: spec.displayName,
    logoPath: logoForSlug(spec.logoSlug) ?? `/logos/${spec.logoSlug}.png`,
    nyseTicker: spec.nyseTicker,
    nysePriceUsd: nyse?.regularMarketPrice != null ? round(nyse.regularMarketPrice, 2) : null,
    nyseChangePercent: nyse?.regularMarketChangePercent != null ? round(nyse.regularMarketChangePercent, 2) : null,
    nyseIsParentCompany: spec.nyseIsParentCompany,
    bvlTicker: `${spec.bvlNemonico}.LM`,
    bvlPricePen: round(bvlPricePen, 3),
    // ERRATA v1.2 (pendiente #3): moneda original de la cotización BVL. IFS se negocia en US$.
    bvlCurrency: spec.bvlNemonico === 'IFS' ? 'USD' : 'PEN',
    bvlChangePercent: round(bvlChangePercent, 2),
    // Múltiplos de la matriz extranjera NO se muestran para BBVA/Scotiabank (ERRATA v1.1).
    peRatio: !spec.nyseIsParentCompany && nyse?.trailingPE != null ? round(nyse.trailingPE, 1) : null,
    dividendYieldPercent: !spec.nyseIsParentCompany && yieldRaw != null ? round(yieldRaw, 2) : null,
    roePercent: roeResult.status === 'fulfilled' ? roeResult.value : null,
    sbsRates: sbs,
    latestSmvFiling: previous?.latestSmvFiling,
    history: {
      '1D': daily.slice(-2),
      '1W': daily.slice(-5),
      '1M': daily.slice(-22),
      '1Y': daily,
    },
    // ERRATA v1.2 (pendiente #4): marcadores Causa-Efecto también para los 4 bancos.
    eventMarkers: markers.filter((m) => m.ticker === spec.nyseTicker || m.ticker === spec.bvlNemonico || m.ticker === `${spec.bvlNemonico}.LM`),
    isStaleFallback,
  };
}

// ---------------------------------------------------------------------------
// Snapshot completo
// ---------------------------------------------------------------------------

export interface MarketsCollectorInput {
  previous?: MarketsSnapshot | null;
  eventMarkers?: PriceCauseEventMarker[];
  log: RunLog;
  /** Las tasas SBS son promedios de 30 días útiles: el Pulso Delta reutiliza las de la mañana. */
  refreshSbs?: boolean;
}

export interface MarketsCollectorResult {
  snapshot: MarketsSnapshot;
  sbsAsOf: string | null;
}

export async function collectMarkets({ previous, eventMarkers = [], log, refreshSbs = true }: MarketsCollectorInput): Promise<MarketsCollectorResult> {
  const [bcrpR, refRateR, fedR, us10yR, bvlMarketR, sbsR, penIntradayR, eurIntradayR] = await Promise.allSettled([
    fetchBcrpDaily(),
    fetchBcrpReferenceRate(),
    fetchFredLatest('FEDFUNDS'),
    fetchFredLatest('DGS10'),
    fetchBvlMarket(),
    refreshSbs || !previous ? fetchSbsRatesWithRetry() : Promise.reject(new Error('omitido en el pulso: se reutilizan las tasas de la mañana')),
    yahooChart('PEN=X', new Date(Date.now() - 4 * 86_400_000), '15m'),
    yahooChart('EURPEN=X', new Date(Date.now() - 4 * 86_400_000), '15m'),
  ]);

  const prevFx = previous?.bcrpOfficialFx;
  const pick = <T>(r: PromiseSettledResult<T>, scope: string, fallback: T | undefined): T => {
    if (r.status === 'fulfilled') return r.value;
    log.warn(scope, r.reason);
    if (fallback === undefined) throw new Error(`${scope}: sin dato ni respaldo de la edición previa`);
    return fallback;
  };

  const prevUsd = previous?.assets.find((a) => a.symbol === 'USD/PEN');
  const prevEur = previous?.assets.find((a) => a.symbol === 'EUR/PEN');
  const fallbackBcrp: BcrpDaily | undefined = prevFx
    ? {
        buyPen: prevFx.buyPen,
        sellPen: prevFx.sellPen,
        euroPen: prevFx.euroPen,
        embiPeruBps: prevFx.peruEmbiSpreadBps,
        usdPenHistory: prevUsd?.history['1Y'] ?? [],
        eurPenHistory: prevEur?.history['1Y'] ?? [],
        usdLastDate: prevUsd?.history['1Y'].at(-1)?.time ?? todayIsoLima(),
        eurLastDate: prevEur?.history['1Y'].at(-1)?.time ?? todayIsoLima(),
      }
    : undefined;

  const bcrp = pick(bcrpR, 'BCRP diario', fallbackBcrp);
  const bcrpOfficialFx: MarketsSnapshot['bcrpOfficialFx'] = {
    buyPen: bcrp.buyPen,
    sellPen: bcrp.sellPen,
    euroPen: bcrp.euroPen,
    bcrpReferenceRatePercent: pick(refRateR, 'BCRP tasa de referencia', prevFx?.bcrpReferenceRatePercent),
    fedFundsRatePercent: pick(fedR, 'FRED FEDFUNDS', prevFx?.fedFundsRatePercent),
    peruEmbiSpreadBps: bcrp.embiPeruBps,
    us10YBondYieldPercent: pick(us10yR, 'FRED DGS10', prevFx?.us10YBondYieldPercent),
  };

  const bvlMarket = bvlMarketR.status === 'fulfilled' ? bvlMarketR.value : [];
  if (bvlMarketR.status === 'rejected') log.warn('BVL mercado', bvlMarketR.reason);

  let sbsAsOf: string | null = null;
  let sbsByBank: SbsRates['byBank'] = {};
  if (sbsR.status === 'fulfilled') {
    sbsAsOf = sbsR.value.asOf;
    sbsByBank = sbsR.value.byBank;
  } else if (refreshSbs || !previous) {
    log.warn('SBS tasas', sbsR.reason);
  }

  // Hechos de importancia SMV (Apify, opcional): en paralelo, nunca bloquea las tarjetas.
  const smvPromise = fetchSmvFilings(log).catch((err: unknown) => {
    log.warn('SMV hechos de importancia', err);
    return {} as Awaited<ReturnType<typeof fetchSmvFilings>>;
  });

  const builtBanks = await Promise.all(
    BANKS.map(async (spec) => {
      const prevCard = previous?.peruvianBigFourBanks.find((b) => b.bankCode === spec.bankCode);
      const sbs = sbsByBank[spec.bankCode] ?? prevCard?.sbsRates;
      if (!sbs) throw new Error(`SBS sin tasas para ${spec.bankCode} ni edición previa`);
      return buildBankCard(spec, bvlMarket, sbs, bcrpOfficialFx.sellPen, prevCard, eventMarkers, log);
    }),
  );
  const smv = await smvPromise;
  const banks = builtBanks.map((card) => (smv[card.bankCode] ? { ...card, latestSmvFiling: smv[card.bankCode] } : card));

  const penIntraday = penIntradayR.status === 'fulfilled' ? penIntradayR.value : [];
  const eurIntraday = eurIntradayR.status === 'fulfilled' ? eurIntradayR.value : [];
  const assetResults = await Promise.allSettled(GLOBAL_ASSETS.map((spec) => fetchYahooAsset(spec, eventMarkers)));
  const assets: MarketAssetQuote[] = [
    fxAsset('USD/PEN', 'Dólar BCRP (venta)', bcrpOfficialFx.sellPen, bcrp.usdPenHistory, penIntraday, eventMarkers, bcrp.usdLastDate),
    fxAsset('EUR/PEN', 'Euro BCRP (venta)', bcrpOfficialFx.euroPen, bcrp.eurPenHistory, eurIntraday, eventMarkers, bcrp.eurLastDate),
  ];
  assetResults.forEach((r, i) => {
    const spec = GLOBAL_ASSETS[i]!;
    if (r.status === 'fulfilled') {
      assets.push(r.value);
      return;
    }
    log.warn(`Yahoo ${spec.symbol}`, r.reason);
    const prevAsset = previous?.assets.find((a) => a.symbol === spec.symbol);
    if (prevAsset) assets.push(prevAsset);
  });

  return { snapshot: { bcrpOfficialFx, peruvianBigFourBanks: banks, assets }, sbsAsOf };
}
