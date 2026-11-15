import type { LimaCultureEvent } from '@/types/meridiano';

const SECTIONS: Array<{ category: LimaCultureEvent['category']; label: string; aspect: string }> = [
  { category: 'CONCIERTO_CONFIRMADO', label: 'Conciertos confirmados en Lima', aspect: '16 / 9' },
  { category: 'ESTRENO_CINE', label: 'Cine en cartelera', aspect: '2 / 3' },
  { category: 'EXPOSICION_ARTE', label: 'Exposiciones', aspect: '16 / 9' },
  { category: 'MODA_MUSICA_GLOBAL', label: 'Moda y música global', aspect: '16 / 9' },
];

/** Cartelera Cultural de Lima (MD #3 §5.3). */
export function LimaCultureAgenda({ events }: { events: LimaCultureEvent[] }) {
  return (
    <section aria-label="Cartelera cultural de Lima" className="border-t-2 border-rule-heavy pt-2">
      <h2 className="type-kicker text-ink">Cartelera Cultural · Lima</h2>
      {events.length ? null : <p className="type-meta mt-2">Sin eventos culturales en las fuentes de hoy.</p>}
      {SECTIONS.map((section) => {
        const items = events.filter((e) => e.category === section.category);
        if (!items.length) return null;
        return (
          <div key={section.category} className="mt-2">
            <h3 className="type-kicker text-[10px] text-ink-muted">{section.label}</h3>
            <ul className="divide-y divide-rule">
              {items.map((e) => (
                <li key={e.id}>
                  <a href={e.ticketOrInfoUrl} target="_blank" rel="noopener noreferrer" className="group flex gap-2.5 py-2">
                    <span className="w-16 shrink-0 overflow-hidden border border-rule bg-surface" style={{ aspectRatio: section.aspect }}>
                      <img src={e.posterOrImageUrl} alt="" loading="lazy" referrerPolicy="no-referrer"
                        className={`h-full w-full ${e.category === 'CONCIERTO_CONFIRMADO' ? 'object-contain' : 'object-cover'}`}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="type-compact block text-[14px] group-hover:text-navy">{e.title}</span>
                      <span className="type-meta block">{e.venueOrDirector}</span>
                      <span className="type-meta block">{e.dateRangeEs}</span>
                      <span className="type-kicker mt-0.5 block text-[9.5px] text-navy">{e.statusBadge} ↗</span>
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
