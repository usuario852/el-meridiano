'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SourceDivergenceItem } from '@/types/meridiano';
import { isPeekWarm, notePeekClosed } from '@/lib/peek-warmup';

/** Resalta en amarillo pálido las palabras emocionales detectadas (MD #3 §2.2). */
export function HighlightLoadedWords({ text, words }: { text: string; words: string[] }): ReactNode {
  const clean = words.map((w) => w.trim()).filter((w) => w.length > 2);
  if (!clean.length) return text;
  const escaped = clean.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text.split(re).map((part, i) =>
    clean.some((w) => w.toLowerCase() === part.toLowerCase()) ? (
      <mark key={i} className="bg-[#FDF3C4] px-0.5 text-ink">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function PeekCard({
  source,
  anchor,
  instant,
  onEnter,
  onLeave,
}: {
  source: SourceDivergenceItem;
  anchor: DOMRect;
  instant: boolean;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const width = 330;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, anchor.left));
  const below = anchor.bottom + 8 + 220 < window.innerHeight;
  const style = below ? { top: anchor.bottom + 6, left } : { bottom: window.innerHeight - anchor.top + 6, left };
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(f);
  }, []);
  return createPortal(
    <div
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className="editorial-popover overlay-surface fixed z-[70] w-[330px] max-w-[calc(100vw-16px)] border border-rule-2 p-3"
      style={{ ...style, ['--transform-origin' as string]: below ? 'top left' : 'bottom left' }}
      data-starting-style={shown || instant ? undefined : ''}
      data-instant={instant ? '' : undefined}
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {source.logoSlug.startsWith('/logos/') ? <img src={source.logoSlug} alt="" className="h-4 w-auto max-w-[64px] object-contain" /> : null}
        <span className="font-head text-[13px] leading-[1.3] font-bold text-ink">{source.outletName}</span>
        <time className="type-meta">{source.publishedAtLima}</time>
        <span className="type-meta border border-rule px-1">{source.originalLanguage}</span>
        <span className="type-meta">{source.isPaywall ? '🔒 Muro de pago' : '🔓 Abierto'}</span>
      </p>
      <p className="font-head text-[15.5px] leading-[1.2] font-bold mt-2 text-[15px]">
        <HighlightLoadedWords text={source.originalHeadline} words={source.detectedLoadedWords} />
      </p>
      {source.originalLeadParagraph ? <p className="type-deck mt-1.5 line-clamp-3 text-[13.5px]">{source.originalLeadParagraph}</p> : null}
    </div>,
    document.body,
  );
}

/**
 * Botón de fuente original con previsualización (MD #3 §2.2): tras 120 ms de hover muestra el titular
 * literal y el primer párrafo, para comparar antes de abrir la pestaña externa.
 */
export function SourceHoverPeek({
  source,
  children,
  className,
  onOpenOriginal,
}: {
  source: SourceDivergenceItem;
  children: ReactNode;
  className?: string;
  onOpenOriginal?: (source: SourceDivergenceItem) => void;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [instant, setInstant] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleOpen = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (anchor) return;
    const open = () => linkRef.current && setAnchor(linkRef.current.getBoundingClientRect());
    // Del enlace vecino al siguiente: 0 ms de espera y 0 ms de transición (MD #2 §6.3).
    const warm = isPeekWarm();
    setInstant(warm);
    if (warm) open();
    else openTimer.current = setTimeout(open, 120);
  };
  const scheduleClose = () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    closeTimer.current = setTimeout(() => {
      setAnchor((current) => {
        if (current) notePeekClosed();
        return null;
      });
    }, 120);
  };
  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  return (
    <>
      <a
        ref={linkRef}
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={scheduleOpen}
        onBlur={scheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          onOpenOriginal?.(source);
        }}
      >
        {children}
      </a>
      {anchor ? (
        <PeekCard
          source={source}
          anchor={anchor}
          instant={instant}
          onEnter={() => closeTimer.current && clearTimeout(closeTimer.current)}
          onLeave={scheduleClose}
        />
      ) : null}
    </>
  );
}
