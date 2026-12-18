'use client';

/**
 * «En 1 minuto» (v2.1):
 * - En escritorio (`>=861px`): visible directamente como índice rápido de 5 claves.
 * - En móvil (`<861px`): franja editorial plegada por defecto para que el Gran Titular y su foto
 *   ocupen el primer pantallazo sin quedar tapados por la barra inferior.
 */
export function OneMinuteBrief({ items, onOpen }: { items: Array<{ line: string; dossierId: string }>; onOpen: (dossierId: string) => void }) {
  if (!items.length) return null;
  const list = (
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
  );

  return (
    <>
      <section className="brief hidden min-[861px]:block" aria-label="En 1 minuto">
        <div className="brief-h">
          <h2>En 1 minuto</h2>
          <span>Lo esencial de hoy</span>
        </div>
        {list}
      </section>

      <details className="brief brief-mobile min-[861px]:hidden">
        <summary className="brief-summary">
          <span className="font-head text-[15px] font-extrabold text-ink">En 1 minuto</span>
          <span className="text-[13px] text-muted">{items.length} claves de hoy ▾</span>
        </summary>
        {list}
      </details>
    </>
  );
}
