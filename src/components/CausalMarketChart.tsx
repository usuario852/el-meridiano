'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { HistoricalDataPoint, MarketsSnapshot, PriceCauseEventMarker } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { SectionHead } from '@/components/SectionHead';
import { changeArrow, changeTone, decimalsFor, fmtNumber, fmtPrice, fmtSignedPercent } from '@/lib/format';

type Range = '1D' | '1W' | '1M' | '1Y';
const RANGES: Array<{ key: Range; label: string; span: string }> = [
  { key: '1D', label: '1D', span: 'el día' },
  { key: '1W', label: '1S', span: 'la semana' },
  { key: '1M', label: '1M', span: 'el mes' },
  { key: '1Y', label: '1A', span: 'el año' },
];

interface ChartSeries {
  title: string;
  symbol: string;
  unit: string;
  price: number;
  history: Record<Range, HistoricalDataPoint[]>;
  markers: PriceCauseEventMarker[];
  note?: string;
}

function resolveSeries(markets: MarketsSnapshot, selection: ReturnType<typeof useTerminal>['selection']): ChartSeries | null {
  if (selection.kind === 'BANK') {
    const bank = markets.peruvianBigFourBanks.find((b) => b.bankCode === selection.bankCode);
    if (!bank) return null;
    return {
      title: bank.displayName,
      symbol: bank.bvlTicker.replace(/\.LM$/, ''),
      unit: 'S/',
      price: bank.bvlPricePen,
      history: bank.history,
      markers: bank.eventMarkers ?? [],
      note: bank.history['1D'].length <= 2 ? 'La Bolsa de Lima no publica serie intradía: 1D compara el cierre anterior con el último.' : undefined,
    };
  }
  const asset = markets.assets.find((a) => a.symbol === selection.symbol) ?? markets.assets[0];
  if (!asset) return null;
  return {
    title: asset.name.replace(/\s*\(venta\)$/i, ''),
    symbol: asset.symbol,
    unit: asset.unit,
    price: asset.price,
    history: asset.history,
    markers: asset.eventMarkers,
  };
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

/** Etiqueta legible de un punto: «14 nov» para fechas, «10:30» (Lima) para marcas UNIX intradía. */
function pointLabel(time: string, range: Range): string {
  if (/^\d+$/.test(time)) {
    return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(Number(time) * 1000));
  }
  const [y, m, d] = time.split('-').map(Number);
  if (!y || !m || !d) return time;
  return range === '1Y' ? `${MONTHS[m - 1]} ${String(y).slice(2)}` : `${d} ${MONTHS[m - 1]}`;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Mercados (MD #3 §4.1, prototipo v1.2): gráfico de línea estilo semanario con los puntos rojos
 * de la noticia que movió el precio. Solo dibuja la serie real del snapshot; nunca interpola datos.
 * Teclas 1–4 cambian 1D/1S/1M/1A.
 */
export function CausalMarketChart({ markets, onOpenDossier }: { markets: MarketsSnapshot; onOpenDossier?: (dossierId: string) => void }) {
  const { selection } = useTerminal();
  const [range, setRange] = useState<Range>('1M');
  const [hover, setHover] = useState<number | null>(null);
  const [activeMarker, setActiveMarker] = useState<PriceCauseEventMarker | null>(null);
  const [boxRef, measured] = useWidth<HTMLDivElement>();
  const series = useMemo(() => resolveSeries(markets, selection), [markets, selection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const next = RANGES[Number(e.key) - 1];
      if (next && !e.metaKey && !e.ctrlKey && !e.altKey) setRange(next.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setHover(null);
    setActiveMarker(null);
  }, [series, range]);

  const points = useMemo(() => {
    if (!series) return [];
    const seen = new Set<string>();
    return series.history[range]
      .filter((p) => Number.isFinite(p.value) && !seen.has(p.time) && seen.add(p.time))
      .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  }, [series, range]);

  if (!series) return null;

  const W = Math.max(220, measured || 300);
  const H = 190;
  const pad = { l: 2, r: 44, t: 20, b: 22 };
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.01 || 1;
  const X = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - min) / span) * (H - pad.t - pad.b);
  const dec = decimalsFor(series.price);
  const first = values[0];
  const last = values[values.length - 1];
  const rangeChange = first && last != null ? (last / first - 1) * 100 : 0;
  const markerIndex = new Map(points.map((p, i) => [p.time, i]));
  const markers = series.markers.filter((m) => markerIndex.has(m.date));
  const lastMarker = markers[markers.length - 1] ?? null;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${X(points.length - 1).toFixed(1)} ${H - pad.b} L${X(0).toFixed(1)} ${H - pad.b} Z`;
  const rangeSpan = RANGES.find((r) => r.key === range)!.span;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement!;
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) * (W / r.width);
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((x - pad.l) / (W - pad.l - pad.r)) * (points.length - 1))));
    setHover(i);
    setActiveMarker(markers.find((m) => markerIndex.get(m.date) === i) ?? null);
  };

  const shownMarker = activeMarker ?? (hover == null ? lastMarker : null);
  const reading = shownMarker ? (
    <>
      <b>{pointLabel(shownMarker.date, range)}:</b> {shownMarker.headlineShort}{' '}
      <span className={changeTone(shownMarker.changePercent)}>({fmtSignedPercent(shownMarker.changePercent)})</span>.{' '}
      {onOpenDossier && shownMarker.dossierId ? (
        <button type="button" onClick={() => onOpenDossier(shownMarker.dossierId)}>
          Leer la noticia
        </button>
      ) : null}
    </>
  ) : hover != null && points[hover] ? (
    <>
      <b>{pointLabel(points[hover]!.time, range)}:</b> {fmtNumber(points[hover]!.value, dec)} {series.unit}
    </>
  ) : range === '1D' && series.note ? (
    series.note
  ) : (
    'Pasa el cursor sobre la línea para ver cada cierre.'
  );

  return (
    <section id="mercados" aria-label="Mercados" className="sect sec-ECONOMIA">
      <SectionHead title="Mercados" note="Toca un activo para graficarlo" />
      <div className="chart-top">
        <div className="min-w-0">
          <h3 className="truncate">{series.title}</h3>
          <div className="sub">
            {series.symbol}
            {points.length >= 2 ? (
              <>
                {' · '}
                <span className={changeTone(rangeChange)}>
                  {changeArrow(rangeChange)} {fmtSignedPercent(rangeChange).replace('+', '')}
                </span>{' '}
                en {rangeSpan}
              </>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="px num">{fmtPrice(series.price, series.unit)}</div>
          <div className="tf" role="group" aria-label="Periodo">
            {RANGES.map((r) => (
              <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)} className="instant">
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={boxRef} className="chart">
        {points.length >= 2 ? (
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Gráfico de ${series.title}: ${fmtSignedPercent(rangeChange)} en ${rangeSpan}`}>
            {[max, (max + min) / 2, min].map((v, i) => (
              <g key={i}>
                <line x1={pad.l} x2={W} y1={Y(v)} y2={Y(v)} stroke="var(--chart-grid)" />
                <text className="yl" x={W} y={Y(v) - 4} textAnchor="end">
                  {fmtNumber(v, dec)}
                </text>
              </g>
            ))}
            <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--ink)" />
            <text className="yl" x={pad.l} y={H - 5}>
              {pointLabel(points[0]!.time, range)}
            </text>
            <text className="yl" x={W - pad.r} y={H - 5} textAnchor="end">
              {pointLabel(points[points.length - 1]!.time, range)}
            </text>
            <path d={area} fill="var(--chart-1)" opacity={0.1} />
            <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={X(points.length - 1)} cy={Y(last!)} r={4} fill="var(--chart-1)" />
            {hover != null && points[hover] ? (
              <>
                <line x1={X(hover)} x2={X(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--rule-2)" />
                <circle cx={X(hover)} cy={Y(points[hover]!.value)} r={4.5} fill="var(--paper)" stroke="var(--chart-1)" strokeWidth={2} />
              </>
            ) : null}
            <rect x={pad.l} y={0} width={W - pad.l - pad.r} height={H} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
            {markers.map((m) => {
              const i = markerIndex.get(m.date)!;
              return (
                <g
                  key={m.id}
                  style={{ cursor: 'pointer' }}
                  onPointerEnter={() => setActiveMarker(m)}
                  onClick={() => (onOpenDossier && m.dossierId ? onOpenDossier(m.dossierId) : setActiveMarker(m))}
                >
                  <circle cx={X(i)} cy={Y(points[i]!.value)} r={11} fill="transparent" />
                  <circle cx={X(i)} cy={Y(points[i]!.value)} r={5} fill="var(--eco)" stroke="var(--paper)" strokeWidth={2} />
                </g>
              );
            })}
          </svg>
        ) : (
          <p className="flex h-full items-center justify-center text-center text-[14px] text-muted">Sin datos suficientes para este periodo.</p>
        )}
      </div>
      <div className="chart-src">{markers.length ? 'Los puntos rojos marcan la noticia que movió el precio.' : 'Cierres reales del periodo elegido.'}</div>
      <div className="chart-read" aria-live="polite">
        {reading}
      </div>
    </section>
  );
}
