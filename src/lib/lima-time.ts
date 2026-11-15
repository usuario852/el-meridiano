export const LIMA_TIME_ZONE = 'America/Lima';

/** Fecha de cabecera en Lima: "SÁBADO 14 DE NOVIEMBRE, 2026". */
export function formatMastheadDateLima(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('es-PE', {
    timeZone: LIMA_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} de ${get('month')}, ${get('year')}`.toLocaleUpperCase('es-PE');
}

/** Fecha ISO 'YYYY-MM-DD' según el calendario de Lima. */
export function todayIsoLima(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LIMA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Hora 'HH:MM' (24 h) en Lima. */
export function hourMinuteLima(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: LIMA_TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

/** Hora '06:12 AM' en Lima (formato de metadatos editoriales). */
export function clockLima(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: LIMA_TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
}

/** 0 = domingo … 6 = sábado, según el calendario de Lima. */
export function weekdayLima(date: Date = new Date()): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: LIMA_TIME_ZONE, weekday: 'short' }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
}

export function isWeekendLima(date: Date = new Date()): boolean {
  const day = weekdayLima(date);
  return day === 0 || day === 6;
}

/** ISO 'YYYY-MM-DD' de hace `days` días (calendario de Lima). */
export function daysAgoIsoLima(days: number, from: Date = new Date()): string {
  return todayIsoLima(new Date(from.getTime() - days * 86_400_000));
}
