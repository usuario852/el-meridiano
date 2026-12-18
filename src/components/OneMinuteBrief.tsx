'use client';
import { useState } from 'react';
import { AudioEditionPlayer } from '@/components/AudioEditionPlayer';

/**
 * «En 1 minuto» (v3.0):
 * - En escritorio (`>=861px`): visible directamente como índice rápido de 5 claves + audio de la edición.
 * - En móvil (`<861px`): franja editorial plegada por defecto (con audio accesible dentro) para que el Gran Titular
 *   y su foto ocupen el primer pantallazo sin quedar tapados por la barra inferior.
 */
export function OneMinuteBrief({ items, onOpen }: { items: Array<{ line: string; dossierId: string }>; onOpen: (dossierId: string) => void }) {
  const [activeAudioIdx, setActiveAudioIdx] = useState<number | null>(null);
  if (!items.length) return null;

  const list = (
    <ol>
      {items.map((item, i) => {
        const speaking = activeAudioIdx === i;
        return (
          <li key={item.dossierId + i} className={speaking ? 'bg-box px-1.5 -mx-1.5' : undefined}>
            <span className={`n num ${speaking ? 'text-eco' : ''}`} aria-hidden="true">
              {i + 1}
            </span>
            <button type="button" onClick={() => onOpen(item.dossierId)} className={speaking ? 'font-semibold text-ink' : undefined}>
              {item.line}
            </button>
          </li>
        );
      })}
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
        <AudioEditionPlayer items={items} onOpen={onOpen} onActiveIndexChange={setActiveAudioIdx} />
      </section>

      <details className="brief brief-mobile min-[861px]:hidden">
        <summary className="brief-summary">
          <span className="font-head text-[15px] font-extrabold text-ink">En 1 minuto · Audio</span>
          <span className="text-[13px] text-muted">{items.length} claves ▾</span>
        </summary>
        <div className="mb-2.5">
          <AudioEditionPlayer items={items} onOpen={onOpen} onActiveIndexChange={setActiveAudioIdx} />
        </div>
        {list}
      </details>
    </>
  );
}
