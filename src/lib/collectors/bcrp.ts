/**
 * Series diarias del BCRP (tipo de cambio, euro y EMBIG Perú).
 *
 * El 30/12/2026 la API del BCRP cambió el orden de las columnas cuando se piden varias series en una
 * misma URL, y El Meridiano, que leía por posición, publicó el euro como «dólar compra». Por eso:
 *  - cada serie se pide en su propia URL (una sola columna: no hay orden que confundir), y
 *  - ningún tipo de cambio se publica si no pasa `isCoherentFx` (compra ≈ venta, euro en su banda).
 */
import type { HistoricalDataPoint, MarketsSnapshot } from '@/types/meridiano';
import { daysAgoIsoLima, todayIsoLima } from '@/lib/lima-time';
import { fetchJson, round } from '@/lib/net';

export interface BcrpResponse {
  config: { series: Array<{ name: string }> };
  periods: Array<{ name: string; values: string[] }>;
}

export interface BcrpDaily {
  buyPen: number;
  sellPen: number;
  euroPen: number;
  embiPeruBps: number;
  /** Fecha de la última observación del EMBIG: la serie puede quedarse sin actualizar. */
  embiLastDate: string;
  usdPenHistory: HistoricalDataPoint[];
  eurPenHistory: HistoricalDataPoint[];
  usdLastDate: string;
  eurLastDate: string;
}

export type FxTriple = Pick<MarketsSnapshot['bcrpOfficialFx'], 'buyPen' | 'sellPen' | 'euroPen'>;

export const BCRP_SERIES = {
  usdBuy: 'PD04637PD',
  usdSell: 'PD04638PD',
  euroSell: 'PD04648PD',
  embiPeru: 'PD04709XD',
  referenceRate: 'PD04722MM',
} as const;

const BCRP_API = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api';

const BCRP_MONTHS: Record<string, string> = {
  Ene: '01', Feb: '02', Mar: '03', Abr: '04', May: '05', Jun: '06',
  Jul: '07', Ago: '08', Set: '09', Sep: '09', Oct: '10', Nov: '11', Dic: '12',
};

/** '13.Nov.26' → '2026-11-13' */
export function bcrpDayToIso(name: string): string | null {
  const m = /^(\d{2})\.(\w{3})\.(\d{2})$/.exec(name);
  if (!m) return null;
  const month = BCRP_MONTHS[m[2]!];
  return month ? `20${m[3]}-${month}-${m[1]}` : null;
}

export function parseBcrpValue(raw: string | undefined): number | null {
  if (!raw || raw === 'n.d.') return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

/** Una respuesta de UNA serie → puntos diarios ordenados. Rechaza respuestas con más de una columna. */
export function parseSingleSeries(data: BcrpResponse): HistoricalDataPoint[] {
  const columns = Math.max(data.config?.series?.length ?? 1, ...data.periods.map((p) => p.values.length));
  if (columns > 1) throw new Error(`BCRP devolvió ${columns} columnas para una sola serie`);
  return data.periods
    .flatMap((p) => {
      const time = bcrpDayToIso(p.name);
      const value = parseBcrpValue(p.values[0]);
      return time && value !== null ? [{ time, value: round(value, 4) }] : [];
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Compra y venta del dólar difieren en céntimos, y el euro ha valido entre 0.95 y 1.45 dólares en la última década.
 * Un trío fuera de esos márgenes es un dato mal leído, no una noticia.
 */
export function isCoherentFx({ buyPen, sellPen, euroPen }: FxTriple): boolean {
  if (![buyPen, sellPen, euroPen].every((n) => Number.isFinite(n) && n > 0)) return false;
  if (sellPen < buyPen - 0.005 || (sellPen - buyPen) / sellPen > 0.03) return false;
  const eurUsd = euroPen / sellPen;
  // Euro y dólar pueden rozar la paridad, pero no ser el mismo número con tres decimales.
  return eurUsd > 0.95 && eurUsd < 1.45 && Math.abs(euroPen - buyPen) > 0.004;
}

/** Repara respaldos guardados con euro y dólar compra intercambiados; null si no hay forma segura. */
export function repairFx<T extends FxTriple>(fx: T): T | null {
  if (isCoherentFx(fx)) return fx;
  const swapped = { ...fx, buyPen: fx.euroPen, euroPen: fx.buyPen };
  return isCoherentFx(swapped) ? swapped : null;
}

async function fetchSeries(code: string): Promise<HistoricalDataPoint[]> {
  const url = `${BCRP_API}/${code}/json/${daysAgoIsoLima(370)}/${todayIsoLima()}`;
  const points = parseSingleSeries(await fetchJson<BcrpResponse>(url, {}, 20_000));
  if (!points.length) throw new Error(`BCRP ${code} sin valores válidos`);
  return points;
}

export async function fetchBcrpDaily(): Promise<BcrpDaily> {
  const [buy, sell, euro, embi] = await Promise.all([
    fetchSeries(BCRP_SERIES.usdBuy),
    fetchSeries(BCRP_SERIES.usdSell),
    fetchSeries(BCRP_SERIES.euroSell),
    fetchSeries(BCRP_SERIES.embiPeru),
  ]);
  const fx: FxTriple = {
    buyPen: round(buy.at(-1)!.value, 3),
    sellPen: round(sell.at(-1)!.value, 3),
    euroPen: round(euro.at(-1)!.value, 3),
  };
  if (!isCoherentFx(fx)) {
    throw new Error(`BCRP: tipo de cambio incoherente (compra ${fx.buyPen}, venta ${fx.sellPen}, euro ${fx.euroPen}); no se publica`);
  }
  return {
    ...fx,
    embiPeruBps: Math.round(embi.at(-1)!.value),
    embiLastDate: embi.at(-1)!.time,
    usdPenHistory: sell,
    eurPenHistory: euro,
    usdLastDate: sell.at(-1)!.time,
    eurLastDate: euro.at(-1)!.time,
  };
}

export async function fetchBcrpReferenceRate(): Promise<number> {
  const now = new Date();
  const from = `${now.getUTCFullYear() - 1}-${now.getUTCMonth() + 1}`;
  const to = `${now.getUTCFullYear()}-${now.getUTCMonth() + 1}`;
  const data = await fetchJson<BcrpResponse>(`${BCRP_API}/${BCRP_SERIES.referenceRate}/json/${from}/${to}`, {}, 20_000);
  const last = [...data.periods].reverse().map((p) => parseBcrpValue(p.values[0])).find((v) => v !== null);
  if (last == null) throw new Error('BCRP sin tasa de referencia (PD04722MM)');
  return last;
}
