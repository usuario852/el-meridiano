'use client';
import { useEffect, useState } from 'react';
import type { EditionMasterPayload } from '@/types/meridiano';
import { CATEGORY_LABEL } from '@/lib/labels';
import { SectionHead } from '@/components/SectionHead';

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function limaMinutesNow(): number {
  const parts = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** Agenda del día en hora de Lima (MD #2 §4.1, prototipo v1.2 `.agenda`); el próximo evento va en rojo. */
export function DailyAgendaTimeline({ agenda }: { agenda: EditionMasterPayload['dailyAgendaLima'] }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(limaMinutesNow());
    const t = setInterval(() => setNow(limaMinutesNow()), 60_000);
    return () => clearInterval(t);
  }, []);
  const next = now == null ? -1 : agenda.findIndex((a) => toMinutes(a.timeLima) > now);

  return (
    <section id="agenda" aria-label="Agenda del día" className="sect">
      <SectionHead title="Agenda del día" note="Hora de Lima" />
      {agenda.length ? (
        <ol className="agenda">
          {agenda.map((item, i) => (
            <li key={`${item.timeLima}-${item.eventTitle}`} className={i === next ? 'next' : undefined}>
              <time className="t">{item.timeLima}</time>
              <span className="e">
                {item.eventTitle}
                <span>
                  {CATEGORY_LABEL[item.category]}
                  {item.expectedImpactNote ? ` · ${item.expectedImpactNote}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 text-[15px] text-muted">Sin eventos programados en las fuentes de hoy.</p>
      )}
    </section>
  );
}
