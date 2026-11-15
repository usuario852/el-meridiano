/**
 * Clima de Lima para el Masthead. La spec no fija proveedor; se usa Open-Meteo (sin clave, datos de
 * servicios meteorológicos nacionales) en el centro de Lima.
 */
import type { EditionMasterPayload } from '@/types/meridiano';
import { fetchJson } from '@/lib/net';

// Códigos WMO → texto en español (https://open-meteo.com/en/docs, "WMO Weather interpretation codes").
const WMO_ES: Record<number, string> = {
  0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Cielo cubierto',
  45: 'Neblina', 48: 'Neblina con escarcha', 51: 'Garúa ligera', 53: 'Garúa', 55: 'Garúa intensa',
  61: 'Lluvia ligera', 63: 'Lluvia', 65: 'Lluvia intensa', 80: 'Chubascos ligeros', 81: 'Chubascos',
  82: 'Chubascos intensos', 95: 'Tormenta',
};

export async function collectLimaWeather(): Promise<EditionMasterPayload['limaWeather']> {
  const data = await fetchJson<{
    current: { temperature_2m: number; weather_code: number };
    daily: { uv_index_max: number[] };
  }>(
    'https://api.open-meteo.com/v1/forecast?latitude=-12.0464&longitude=-77.0428&current=temperature_2m,weather_code&daily=uv_index_max&timezone=America%2FLima&forecast_days=1',
  );
  return {
    tempC: Math.round(data.current.temperature_2m),
    conditionText: WMO_ES[data.current.weather_code] ?? 'Sin descripción',
    uvIndex: Math.round(data.daily.uv_index_max[0] ?? 0),
  };
}
