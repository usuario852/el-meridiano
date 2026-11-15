'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { InlineTickerPill as InlineTickerPillData } from '@/types/meridiano';
import { changeArrow, changeTone, fmtSignedPercent } from '@/lib/format';
import { selectionForTicker, useTerminal } from '@/components/TerminalContext';
import { isPeekWarm, notePeekClosed } from '@/lib/peek-warmup';

/** Minigráfica SVG de 30 días: polilínea de 1.5px con área sombreada (MD #3 §2.1). */
function Sparkline({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return <p className="type-meta">Sin historial de 30 días</p>;
  const w = 196;
  const h = 46;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - ((v - min) / span) * (h - 4) - 2).toFixed(1)}`);
  const stroke = up ? 'var(--market-up-ink)' : 'var(--market-down-ink)';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} fill={up ? 'var(--market-up-bg)' : 'var(--market-down-bg)'} />
      <polyline points={pts.join(' ')} fill="none" stroke={stroke} strokeWidth="1.5" />
    </svg>
  );
}

export function InlineTickerPill({ pill }: { pill: InlineTickerPillData }) {
  const { select } = useTerminal();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popoverId = useId();
  const up = pill.changePercent >= 0;

  // Montaje en dos fases para que la transición de 150ms parta de [data-starting-style].
  useEffect(() => {
    if (!open) {
      setShown(false);
      return;
    }
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const [instant, setInstant] = useState(false);
  const openNow = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    // De una píldora a la vecina: abre en 0 ms (MD #2 §6.3).
    if (!open) setInstant(isPeekWarm());
    setOpen(true);
  };
  const closeSoon = () => {
    closeTimer.current = setTimeout(() => {
      setOpen((wasOpen) => {
        if (wasOpen) notePeekClosed();
        return false;
      });
    }, 120);
  };

  return (
    <span className="relative inline" onMouseEnter={openNow} onMouseLeave={closeSoon}>
      <button
        type="button"
        className="inline cursor-pointer border-b border-dashed border-navy bg-[rgba(5,41,98,0.05)] px-1 text-left text-inherit"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={openNow}
        onBlur={closeSoon}
      >
        {pill.mentionText}{' '}
        <span className={`type-meta whitespace-nowrap ${changeTone(pill.changePercent)}`}>
          [{pill.tickerSymbol} {pill.priceFormatted} {changeArrow(pill.changePercent)}
          {fmtSignedPercent(pill.changePercent, 1)}]
        </span>
      </button>
      {open ? (
        <span
          id={popoverId}
          role="dialog"
          aria-label={`${pill.tickerSymbol}: últimos 30 días`}
          className="editorial-popover overlay-surface absolute bottom-full left-0 z-40 mb-2 block w-[220px] border border-ink p-2.5"
          style={{ ['--transform-origin' as string]: 'bottom left' }}
          data-starting-style={shown || instant ? undefined : ''}
          data-instant={instant ? '' : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="flex items-baseline justify-between gap-2">
            <span className="type-data font-semibold text-ink">{pill.tickerSymbol}</span>
            <span className={`type-data ${changeTone(pill.changePercent)}`}>
              {pill.priceFormatted} {fmtSignedPercent(pill.changePercent)}
            </span>
          </span>
          <span className="mt-1.5 block">
            <Sparkline values={pill.sparkline30d} up={up} />
          </span>
          <button
            type="button"
            className="pressable-editorial type-kicker mt-1.5 block text-navy"
            onClick={() => {
              select(selectionForTicker(pill.tickerSymbol));
              setOpen(false);
            }}
          >
            Cargar en Terminal Derecha →
          </button>
        </span>
      ) : null}
    </span>
  );
}

/**
 * Reemplaza en el texto la primera mención de cada ticker por su Píldora Viva.
 * Las menciones salen de `inlineTickers.mentionText`, calculadas en la ingesta con datos de mercado.
 */
export function TextWithPills({ text, pills }: { text: string; pills: InlineTickerPillData[] }): ReactNode {
  const used = new Set<string>();
  let parts: ReactNode[] = [text];
  for (const pill of pills) {
    if (used.has(pill.mentionText)) continue;
    const next: ReactNode[] = [];
    let replaced = false;
    for (const part of parts) {
      if (replaced || typeof part !== 'string') {
        next.push(part);
        continue;
      }
      const index = part.indexOf(pill.mentionText);
      if (index < 0) {
        next.push(part);
        continue;
      }
      next.push(part.slice(0, index), <InlineTickerPill key={pill.tickerSymbol} pill={pill} />, part.slice(index + pill.mentionText.length));
      replaced = true;
    }
    if (replaced) used.add(pill.mentionText);
    parts = next;
  }
  return <>{parts}</>;
}
