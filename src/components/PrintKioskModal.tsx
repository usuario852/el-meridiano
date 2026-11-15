'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { EditionMasterPayload } from '@/types/meridiano';

type Cover = EditionMasterPayload['kioskCovers'][number];

function KioskViewer({ covers, index, onIndex, onClose }: { covers: Cover[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cover = covers[index]!;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % covers.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + covers.length) % covers.length);
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [index, covers.length, onIndex, onClose]);

  useEffect(() => setZoom(null), [index]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Portada de ${cover.outletName}`} className="fixed inset-0 z-50 flex flex-col bg-[rgba(17,17,17,0.92)]">
      <header className="flex items-center justify-between gap-3 border-b border-[#2C2A26] px-4 py-2 text-[#F6F3EC]">
        <p className="type-kicker">
          Quiosco 06:45 · {cover.outletName} · {cover.country}{' '}
          <span className="type-meta text-[#B8B3A8]">
            {index + 1}/{covers.length}
          </span>
        </p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onIndex((index - 1 + covers.length) % covers.length)} className="pressable-editorial type-data border border-[#45423B] px-2.5 py-1" aria-label="Portada anterior">
            ←
          </button>
          <button type="button" onClick={() => onIndex((index + 1) % covers.length)} className="pressable-editorial type-data border border-[#45423B] px-2.5 py-1" aria-label="Portada siguiente">
            →
          </button>
          <button ref={closeRef} type="button" onClick={onClose} className="pressable-editorial type-data ml-2 border border-[#45423B] px-2.5 py-1" aria-label="Cerrar quiosco (Esc)">
            ✕
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4" onClick={onClose}>
        <img
          src={cover.coverImageUrl}
          alt={`Portada impresa de ${cover.outletName}`}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            setZoom((z) => (z ? null : { x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 }));
          }}
          className={`max-h-full max-w-full border border-[#45423B] object-contain transition-transform duration-200 motion-reduce:transition-none ${zoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
          style={{ transform: zoom ? 'scale(2)' : 'none', transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : 'center', transitionTimingFunction: 'var(--ease-out)' }}
        />
      </div>
      <p className="type-meta pb-3 text-center text-[#B8B3A8]">Clic para zoom · ← → para cambiar de diario · Esc para cerrar · Fuente: Kiosko.net</p>
    </div>,
    document.body,
  );
}

/** Quiosco Visual de portadas impresas reales (MD #3 §5.1): grilla 2x2 + visor de alta resolución. */
export function PrintKioskModal({ covers }: { covers: Cover[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const setIndex = useCallback((i: number) => setOpen(i), []);

  return (
    <section aria-label="Quiosco matutino" className="border-t-2 border-rule-heavy pt-2">
      <h2 className="type-kicker text-ink">Quiosco Matutino · 06:45</h2>
      {covers.length ? (
        <>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {covers.slice(0, 4).map((cover, i) => (
              <li key={cover.outletName}>
                <button type="button" onClick={() => setOpen(i)} className="pressable-editorial block w-full text-left" aria-label={`Abrir portada de ${cover.outletName}`}>
                  <span className="block aspect-[3/4] overflow-hidden border border-rule bg-surface">
                    <img src={cover.coverImageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover object-top" />
                  </span>
                  <span className="type-compact mt-1 block text-[13px]">{cover.outletName}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setOpen(0)} className="pressable-editorial type-kicker mt-2 w-full border border-ink bg-surface px-2 py-1.5 text-ink hover:bg-surface-hover">
            🔍 Abrir quiosco en alta resolución ({covers.length})
          </button>
        </>
      ) : (
        <p className="type-meta mt-2">Kiosko.net aún no publica portadas impresas de hoy.</p>
      )}
      {open !== null && covers[open] ? <KioskViewer covers={covers} index={open} onIndex={setIndex} onClose={close} /> : null}
    </section>
  );
}
