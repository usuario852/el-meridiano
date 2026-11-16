'use client';

/** «En 1 minuto» (v1.3): los 5 hechos del día, una línea cada uno; tocar una línea abre su dossier. */
export function OneMinuteBrief({ items, onOpen }: { items: Array<{ line: string; dossierId: string }>; onOpen: (dossierId: string) => void }) {
  if (!items.length) return null;
  return (
    <section className="brief" aria-label="En 1 minuto">
      <div className="brief-h">
        <h2>En 1 minuto</h2>
        <span>Lo esencial de hoy</span>
      </div>
      <ol>
        {items.map((item, i) => (
          <li key={item.dossierId + i}>
            <span className="n num" aria-hidden="true">
              {i + 1}
            </span>
            <button type="button" onClick={() => onOpen(item.dossierId)}>
              {item.line}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
