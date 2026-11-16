'use client';
import { useState } from 'react';
import type { LimaCultureEvent } from '@/types/meridiano';
import { SectionHead } from '@/components/SectionHead';

const SECTIONS: Array<{ category: LimaCultureEvent['category']; label: string; aspect: string }> = [
  { category: 'CONCIERTO_CONFIRMADO', label: 'Conciertos confirmados', aspect: '1 / 1' },
  { category: 'ESTRENO_CINE', label: 'Cine en cartelera', aspect: '2 / 3' },
  { category: 'EXPOSICION_ARTE', label: 'Exposiciones', aspect: '1 / 1' },
  { category: 'MODA_MUSICA_GLOBAL', label: 'Moda y música global', aspect: '1 / 1' },
];

function Poster({ event, aspect }: { event: LimaCultureEvent; aspect: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="block w-16 overflow-hidden bg-box" style={{ aspectRatio: aspect }}>
      {event.posterOrImageUrl && !failed ? (
        <img
          src={event.posterOrImageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`h-full w-full ${event.category === 'CONCIERTO_CONFIRMADO' ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <span className="block h-full w-full border-t-[3px] border-cul" aria-hidden="true" />
      )}
    </span>
  );
}

/** Cartelera de Lima (MD #3 §5.3, prototipo v1.2 `.culture`). */
export function LimaCultureAgenda({ events }: { events: LimaCultureEvent[] }) {
  return (
    <section id="cultura" aria-label="Cartelera de Lima" className="sect sec-CULTURA">
      <SectionHead title="Cartelera de Lima" note="Esta semana" />
      {events.length ? null : <p className="m-0 text-[15px] text-muted">Sin eventos culturales en las fuentes de hoy.</p>}
      {SECTIONS.map((section) => {
        const items = events.filter((e) => e.category === section.category);
        if (!items.length) return null;
        return (
          <div key={section.category}>
            <h3 className="sub-h">{section.label}</h3>
            <ul className="culture">
              {items.map((e) => (
                <li key={e.id}>
                  <a href={e.ticketOrInfoUrl} target="_blank" rel="noopener noreferrer">
                    <Poster event={e} aspect={section.aspect} />
                    <span className="min-w-0">
                      <span className="t block">{e.title}</span>
                      <span className="s block">
                        {[e.venueOrDirector, e.dateRangeEs].filter(Boolean).join(' · ')}
                      </span>
                      {e.statusBadge ? <span className="b">{e.statusBadge} ↗</span> : null}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
