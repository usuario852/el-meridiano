/**
 * Quiosco de portadas impresas (MD #5 §2.4). Kiosko.net publica cada portada en una ruta fija por
 * fecha (`img.kiosko.net/YYYY/MM/DD/<pais>/<diario>.750.jpg`). La página HTML ya no expone
 * `img#portada` a clientes sin JavaScript, así que se consulta la imagen directamente y se verifica
 * que sea un JPEG real de más de 20 KB.
 */
import type { EditionMasterPayload } from '@/types/meridiano';
import { todayIsoLima } from '@/lib/lima-time';
import { fetchWithTimeout, type RunLog } from '@/lib/net';

const KIOSK_OUTLETS = [
  { outletName: 'Gestión', country: 'Perú', path: 'pe/pe_gestion' },
  { outletName: 'El Comercio', country: 'Perú', path: 'pe/pe_comercio' },
  { outletName: 'La República', country: 'Perú', path: 'pe/pe_republica' },
  { outletName: 'El País', country: 'España', path: 'es/elpais' },
  { outletName: 'Financial Times', country: 'Reino Unido', path: 'uk/ft_uk' },
  { outletName: 'The Wall Street Journal', country: 'EE. UU.', path: 'us/wsj' },
];

async function verifiedCoverUrl(path: string, isoDate: string): Promise<string | null> {
  const url = `https://img.kiosko.net/${isoDate.replace(/-/g, '/')}/${path}.750.jpg`;
  const res = await fetchWithTimeout(url, { headers: { Referer: 'https://es.kiosko.net/' } });
  if (res.status !== 200) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isJpeg && buf.length > 20_000 ? res.url : null;
}

export async function collectKioskCovers(log: RunLog): Promise<EditionMasterPayload['kioskCovers']> {
  const today = todayIsoLima();
  const results = await Promise.allSettled(KIOSK_OUTLETS.map((o) => verifiedCoverUrl(o.path, today)));
  const covers: EditionMasterPayload['kioskCovers'] = [];
  results.forEach((r, i) => {
    const outlet = KIOSK_OUTLETS[i]!;
    if (r.status === 'rejected') return log.warn(`Kiosko ${outlet.outletName}`, r.reason);
    if (!r.value) return log.info(`Kiosko ${outlet.outletName}: sin portada publicada para ${today}`);
    // El titular de tapa no está disponible como texto en Kiosko.net: se deja vacío en vez de inventarlo.
    covers.push({ outletName: outlet.outletName, country: outlet.country, coverImageUrl: r.value, mainHeadline: '' });
  });
  return covers;
}
