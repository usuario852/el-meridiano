/**
 * Cartelera cultural de Lima (MD #5 §3.4): TMDB (clave), Teleticket y MALI vía r.jina.ai (sin clave).
 */
import type { LimaCultureEvent } from '@/types/meridiano';
import { fetchJson, fetchViaJina, type RunLog } from '@/lib/net';

async function fetchTmdbNowPlaying(): Promise<LimaCultureEvent[]> {
  const key = process.env.TMDB_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{
    results: Array<{ id: number; title: string; release_date?: string; poster_path?: string | null; vote_average?: number; popularity?: number }>;
  }>(`https://api.themoviedb.org/3/movie/now_playing?api_key=${key}&language=es-PE&region=PE`);
  const top = data.results.filter((m) => m.poster_path).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)).slice(0, 3);
  // El director requiere una llamada de créditos por película.
  const credits = await Promise.allSettled(
    top.map((m) => fetchJson<{ crew: Array<{ job: string; name: string }> }>(`https://api.themoviedb.org/3/movie/${m.id}/credits?api_key=${key}`)),
  );
  return top.map((m, i) => {
    const c = credits[i];
    const director = c?.status === 'fulfilled' ? c.value.crew.find((p) => p.job === 'Director')?.name : undefined;
    return {
      id: `tmdb-${m.id}`,
      category: 'ESTRENO_CINE' as const,
      title: m.title,
      venueOrDirector: director ? `Dir. ${director}` : 'En cartelera',
      dateRangeEs: m.release_date ? `Estreno ${m.release_date}` : 'En cartelera',
      posterOrImageUrl: `https://image.tmdb.org/t/p/w342${m.poster_path}`,
      ticketOrInfoUrl: `https://www.themoviedb.org/movie/${m.id}`,
      statusBadge: m.vote_average ? `En Cartelera Hoy · ${m.vote_average.toFixed(1)}/10` : 'En Cartelera Hoy',
    };
  });
}

/**
 * Teleticket publica cada evento como bloque: banner → "Música/ Presencial" → TÍTULO → fecha → [VER MÁS](url).
 */
async function fetchTeleticketConcerts(): Promise<LimaCultureEvent[]> {
  const markdown = await fetchViaJina('https://teleticket.com.pe/conciertos');
  const lines = markdown.split('\n').map((l) => l.trim()).filter(Boolean);
  const events: LimaCultureEvent[] = [];
  let banner = '';
  let category = '';
  let texts: string[] = [];
  for (const line of lines) {
    const img = /^!\[Image \d+: logo slide\]\((https?:[^)]+)\)/.exec(line);
    if (img) {
      banner = img[1]!;
      category = '';
      texts = [];
      continue;
    }
    const cat = /ico-ticket\.png\)(.+)$/.exec(line);
    if (cat) {
      category = cat[1]!.trim();
      continue;
    }
    const link = /^\[VER MÁS\]\((https:\/\/teleticket\.com\.pe\/[^)]+)\)/.exec(line);
    if (link) {
      if (banner && /^Música/i.test(category) && texts.length >= 2) {
        events.push({
          id: `teleticket-${link[1]!.split('/').pop()}`,
          category: 'CONCIERTO_CONFIRMADO',
          title: texts[0]!,
          venueOrDirector: 'Lima',
          dateRangeEs: texts[1]!,
          posterOrImageUrl: banner,
          ticketOrInfoUrl: link[1]!,
          statusBadge: 'Entradas en Teleticket',
        });
      }
      banner = '';
      continue;
    }
    if (banner && category && !line.startsWith('!') && !line.startsWith('[')) texts.push(line);
  }
  // El carrusel de Teleticket repite eventos: se deduplica por URL.
  return [...new Map(events.map((e) => [e.id, e])).values()].slice(0, 6);
}

/**
 * Exposiciones del MALI. La página es un archivo con fecha de inauguración por muestra; como no informa
 * la fecha de cierre, se toman las inauguradas en los últimos 9 meses y se rotulan "Desde dd/mm/aaaa".
 */
async function fetchMaliExhibitions(): Promise<LimaCultureEvent[]> {
  const markdown = await fetchViaJina('https://mali.pe/exposiciones/');
  const re = /\[!\[Image \d+\]\((https?:[^)\s]+)\) #### (.+?) _(\d{2})\/(\d{2})\/(\d{4})_\]\((https:\/\/mali\.pe\/[^)\s]+)/g;
  const cutoff = Date.now() - 270 * 86_400_000;
  const events: LimaCultureEvent[] = [];
  for (const m of markdown.matchAll(re)) {
    const [, image, text, dd, mm, yyyy, url] = m;
    if (Date.parse(`${yyyy}-${mm}-${dd}T12:00:00Z`) < cutoff) continue;
    const split = /\s(Salas?|Frente|Vestíbulo|Explanada)\b/.exec(text!);
    const title = split ? text!.slice(0, split.index).trim() : text!.trim();
    const venue = split ? text!.slice(split.index).trim() : 'Museo de Arte de Lima';
    events.push({
      id: `mali-${url!.replace(/\/$/, '').split('/').pop()}`,
      category: 'EXPOSICION_ARTE',
      title,
      venueOrDirector: `MALI · ${venue.replace(/ del Museo de Arte de Lima.*$/i, '')}`,
      dateRangeEs: `Desde ${dd}/${mm}/${yyyy}`,
      posterOrImageUrl: image!,
      ticketOrInfoUrl: url!,
      statusBadge: 'MALI',
    });
  }
  return events.slice(0, 3);
}

export async function collectCulture(log: RunLog): Promise<LimaCultureEvent[]> {
  const [tmdb, concerts, mali] = await Promise.allSettled([fetchTmdbNowPlaying(), fetchTeleticketConcerts(), fetchMaliExhibitions()]);
  const out: LimaCultureEvent[] = [];
  if (tmdb.status === 'fulfilled') out.push(...tmdb.value);
  else log.warn('TMDB', tmdb.reason);
  if (!process.env.TMDB_API_KEY) log.info('Cine omitido: falta TMDB_API_KEY');
  if (concerts.status === 'fulfilled') out.push(...concerts.value);
  else log.warn('Teleticket', concerts.reason);
  if (mali.status === 'fulfilled') out.push(...mali.value);
  else log.warn('MALI', mali.reason);
  return out;
}
