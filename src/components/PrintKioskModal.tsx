'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { EditionMasterPayload } from '@/types/meridiano';
import { SectionHead } from '@/components/SectionHead';

type Cover = EditionMasterPayload['kioskCovers'][number];

const ibtn =
  'pressable-editorial inline-flex h-10 min-w-10 items-center justify-center rounded-cap border border-rule-2 px-3 font-head text-[15px] font-bold text-ink hover:border-ink';

/** Visor del quiosco (prototipo v1.2 `.kiosk-box`): la portada impresa real, grande, con zoom al clic. */
function KioskViewer({ covers, index, onIndex, onClose }: { covers: Cover[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const cover = covers[index]!;
  const prev = () => onIndex((index - 1 + covers.length) % covers.length);
  const next = () => onIndex((index + 1) % covers.length);

  useEffect(() => {
    nextRef.current?.focus();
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
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Quiosco: portada de ${cover.outletName}`}
      className="fixed inset-0 z-[90] flex items-start justify-center bg-[var(--scrim)] px-4 pt-[6vh] pb-4"
      onClick={onClose}
    >
      <div className="w-[min(760px,100%)] overflow-hidden rounded-modal bg-paper-hi shadow-[0_24px_70px_rgba(0,0,0,0.28)]" onClick={(e) => e.stopPropagation()}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 p-[18px] max-[600px]:gap-1.5 max-[600px]:p-2.5">
          <button type="button" className={ibtn} onClick={prev} aria-label="Portada anterior">
            ←
          </button>
          <div className="mx-auto flex max-h-[72vh] w-full max-w-[460px] items-start justify-center overflow-hidden bg-paper shadow-[0_2px_14px_rgba(0,0,0,0.18)]">
            <img
              src={cover.coverImageUrl}
              alt={`Portada impresa de ${cover.outletName}`}
              referrerPolicy="no-referrer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setZoom((z) => (z ? null : { x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 }));
              }}
              className={`block max-h-[72vh] w-full object-contain transition-transform duration-200 motion-reduce:transition-none ${zoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
              style={{ transform: zoom ? 'scale(2)' : 'none', transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : 'center', transitionTimingFunction: 'var(--ease-out)' }}
            />
          </div>
          <button ref={nextRef} type="button" className={ibtn} onClick={next} aria-label="Portada siguiente">
            →
          </button>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-rule px-[18px] py-2.5 text-[13px] text-muted">
          <span>
            <b className="font-head font-bold text-ink">{cover.outletName}</b> · {cover.country} · <span className="num">{index + 1} / {covers.length}</span>
          </span>
          <span>Clic en la portada para acercar · Esc cierra · Fuente: Kiosko.net</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Una portada impresa en miniatura: solo la imagen real y el nombre del diario (sin titulares inventados). */
function CoverThumb({ cover, onOpen }: { cover: Cover; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Ver la portada de ${cover.outletName}`}
      className="kiosk-cover flex aspect-[3/4] min-w-0 flex-col gap-[5px] overflow-hidden bg-paper-hi px-2 pt-[9px] pb-2 text-left"
    >
      <span className="border-b-2 border-ink pb-[3px] text-center font-head text-[13px] leading-[1.1] font-black tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
        {cover.outletName}
      </span>
      {failed ? (
        <span className="flex flex-1 items-center justify-center bg-box text-center text-[12px] text-muted">Portada no disponible</span>
      ) : (
        <img src={cover.coverImageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="min-h-0 w-full flex-1 object-cover object-top" />
      )}
    </button>
  );
}

/** El quiosco de hoy (MD #3 §5.1, prototipo v1.2): portadas impresas reales de Kiosko.net. */
export function PrintKioskModal({ covers }: { covers: Cover[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const setIndex = useCallback((i: number) => setOpen(i), []);
  const shown = covers.slice(0, 4);

  return (
    <section id="quiosco" aria-label="El quiosco de hoy" className="sect">
      <SectionHead title="El quiosco de hoy" note={covers.length ? `${covers.length} ${covers.length === 1 ? 'portada' : 'portadas'}` : undefined} />
      {shown.length ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {shown.map((cover, i) => (
              <CoverThumb key={cover.outletName} cover={cover} onOpen={() => setOpen(i)} />
            ))}
          </div>
          <button type="button" onClick={() => setOpen(0)} className="mt-2.5 border-b-2 border-ink pb-px font-head text-[14px] font-bold text-ink">
            Ver las portadas en grande →
          </button>
        </>
      ) : (
        <p className="m-0 text-[15px] text-muted">Kiosko.net aún no publica las portadas impresas de hoy.</p>
      )}
      {open !== null && covers[open] ? <KioskViewer covers={covers} index={open} onIndex={setIndex} onClose={close} /> : null}
    </section>
  );
}
