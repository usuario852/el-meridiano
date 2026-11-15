'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { InlineTickerPill as InlineTickerPillData } from '@/types/meridiano';
import { changeArrow, changeTone, fmtSignedPercent } from '@/lib/format';
import { selectionForTicker, useTerminal } from '@/components/TerminalContext';
import { isPeekWarm, notePeekClosed } from '@/lib/peek-warmup';

/** Minigráfica de 30 días con los cierres reales de la píldora (MD #3 §2.1, estilo v1.2). */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="block text-[12px] text-muted">Sin historial de 30 días</span>;
  const w = 216;
  const h = 58;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(52 - ((v - min) / span) * 46).toFixed(1)}`).join(' ');
  return (
    <svg className="block h-[58px] w-full" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill="var(--chart-1)" opacity={0.12} />
      <polyline points={pts} fill="none" stroke="var(--chart-1)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function InlineTickerPill({ pill }: { pill: InlineTickerPillData }) {
  const { select } = useTerminal();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popoverId = useId();
  const change = `${changeArrow(pill.changePercent)}${fmtSignedPercent(pill.changePercent)}`;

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
        className="pill"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`${pill.mentionText}: ${pill.tickerSymbol} ${pill.priceFormatted}, ${fmtSignedPercent(pill.changePercent)}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={openNow}
        onBlur={closeSoon}
      >
        {pill.mentionText}
        <span className={`num ${changeTone(pill.changePercent)}`} aria-hidden="true">
          {change}
        </span>
      </button>
      {open ? (
        <span
          id={popoverId}
          role="dialog"
          aria-label={`${pill.tickerSymbol}: últimos 30 días`}
          className="editorial-popover overlay-surface absolute bottom-full left-0 z-40 mb-2 block w-[240px] border border-rule-2 p-3 text-left"
          style={{ ['--transform-origin' as string]: 'bottom left' }}
          data-starting-style={shown || instant ? undefined : ''}
          data-instant={instant ? '' : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="mb-1.5 flex items-baseline justify-between gap-2 font-text text-[14px] font-normal text-ink">
            <span className="num">
              <b className="font-head font-extrabold">{pill.tickerSymbol}</b> {pill.priceFormatted}
            </span>
            <span className={`num ${changeTone(pill.changePercent)}`}>{change}</span>
          </span>
          <Sparkline values={pill.sparkline30d} />
          <span className="block text-[12px] text-muted">Últimos 30 días</span>
          <button
            type="button"
            className="pressable-editorial mt-2 border-b-2 border-ink font-head text-[13.5px] font-bold text-ink"
            onClick={() => {
              select(selectionForTicker(pill.tickerSymbol));
              setOpen(false);
            }}
          >
            Ver en el gráfico de mercados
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
