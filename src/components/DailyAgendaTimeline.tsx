import type { EditionMasterPayload } from '@/types/meridiano';
import { CATEGORY_LABEL } from '@/lib/labels';

/** Agenda del Día en hora exacta de Lima (MD #2 §4.1, columna izquierda, Módulo 2). */
export function DailyAgendaTimeline({ agenda }: { agenda: EditionMasterPayload['dailyAgendaLima'] }) {
  return (
    <section aria-label="Agenda del día" className="border-t-2 border-rule-heavy pt-2">
      <h2 className="type-kicker text-ink">Agenda del Día · Hora Lima</h2>
      {agenda.length ? (
        <ol className="mt-2 border-l border-rule-medium">
          {agenda.map((item) => (
            <li key={`${item.timeLima}-${item.eventTitle}`} className="relative py-1.5 pl-3">
              <span className="indicator-dot absolute top-[0.85rem] -left-[3.5px] text-ink-muted" aria-hidden="true" />
              <p className="flex items-baseline gap-2">
                <time className="type-data font-semibold text-ink">{item.timeLima}</time>
                <span className="type-kicker text-[10px] text-ink-muted">{CATEGORY_LABEL[item.category]}</span>
              </p>
              <p className="type-compact text-[14px]">{item.eventTitle}</p>
              <p className="type-meta">{item.expectedImpactNote}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="type-meta mt-2">Sin eventos programados en las fuentes de hoy.</p>
      )}
    </section>
  );
}
