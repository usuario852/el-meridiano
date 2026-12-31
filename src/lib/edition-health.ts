import { hourMinuteLima, todayIsoLima } from '@/lib/lima-time';

export interface EditionHealth {
  ok: boolean;
  reason: string | null;
  lastEditionDate: string;
  lastPulseHourLima: string;
  minutesSincePublish: number;
  noteCount: number;
}

const EDITION_DEADLINE = '07:00';
/** El pulso corre de 08:01 a 22:01; con más de 3 h sin novedades en ese tramo, algo se detuvo. */
const PULSE_WINDOW = { from: '11:15', to: '22:30' };
const MAX_SILENCE_MIN = 190;

export function editionHealth(
  e: { lastEditionDate: string; lastPulseHourLima: string; updatedAt: string; noteCount: number; masterNoteCount: number },
  now = new Date(),
): EditionHealth {
  const clock = hourMinuteLima(now);
  const minutesSincePublish = Math.max(0, Math.round((now.getTime() - Date.parse(e.updatedAt)) / 60_000));
  const isToday = e.lastEditionDate === todayIsoLima(now);

  let reason: string | null = null;
  if (clock >= EDITION_DEADLINE && !isToday) reason = `Son las ${clock} y la última edición es del ${e.lastEditionDate}`;
  else if (clock >= EDITION_DEADLINE && !e.masterNoteCount) reason = 'Hoy solo hay notas de los pulsos: falta la Edición Maestra';
  else if (clock >= PULSE_WINDOW.from && clock <= PULSE_WINDOW.to && minutesSincePublish > MAX_SILENCE_MIN) reason = `Sin actualizaciones desde hace ${minutesSincePublish} min`;

  return {
    ok: !reason,
    reason,
    lastEditionDate: e.lastEditionDate,
    lastPulseHourLima: e.lastPulseHourLima,
    minutesSincePublish,
    noteCount: e.noteCount,
  };
}
