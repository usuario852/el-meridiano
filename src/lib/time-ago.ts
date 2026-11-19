/**
 * Horas de una noticia (v1.5): la del hecho y el tiempo relativo, en hora de Lima.
 * «hace 12 min», «hace 3 h», «ayer 21:40», «lun 16 nov, 08:15».
 */
const TZ = 'America/Lima';

function limaParts(d: Date) {
  const p = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { day: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
}

/** Hora corta de Lima: «05:12». */
export function clockLima(iso: string): string {
  return limaParts(new Date(iso)).time;
}

/** Tiempo relativo legible en español de Perú. */
export function timeAgo(iso: string | undefined, now = new Date()): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const mins = Math.round((now.getTime() - t.getTime()) / 60_000);
  if (mins < 1) return 'hace un momento';
  if (mins < 60) return `hace ${mins} min`;
  const today = limaParts(now).day;
  const yesterday = limaParts(new Date(now.getTime() - 86_400_000)).day;
  const { day, time } = limaParts(t);
  if (mins < 12 * 60 && day === today) return `hace ${Math.round(mins / 60)} h`;
  if (day === today) return `hoy ${time}`;
  if (day === yesterday) return `ayer ${time}`;
  const label = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(t).replace(/\./g, '');
  return `${label}, ${time}`;
}

/** Fecha y hora completas para el atributo `title` y lectores de pantalla. */
export function fullDateLima(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

/** Nombre corto del modelo para la firma: «gemini/gemini-3.5-flash-lite» → «Gemini». */
export function modelLabel(tag: string | undefined): string | null {
  if (!tag) return null;
  if (tag.startsWith('gemini')) return 'Gemini';
  if (tag.startsWith('groq')) return 'Groq';
  if (tag.startsWith('openai')) return 'GPT';
  return null;
}
