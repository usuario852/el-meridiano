'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { HistoricalDataPoint, MarketsSnapshot, PriceCauseEventMarker } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { changeArrow, changeTone, fmtPrice, fmtSignedPercent } from '@/lib/format';

type Range = '1D' | '1W' | '1M' | '1Y';
const RANGES: Array<{ key: Range; label: string }> = [
  { key: '1D', label: '1D' },
  { key: '1W', label: '1S' },
  { key: '1M', label: '1M' },
  { key: '1Y', label: '1A' },
];

interface ChartSeries {
  title: string;
  symbol: string;
  unit: string;
  price: number;
  changePercent: number;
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
      changePercent: bank.bvlChangePercent,
      history: bank.history,
      markers: [],
      note: bank.history['1D'].length <= 2 ? 'BVL: 1D muestra el cierre anterior y el último (sin serie intradía)' : undefined,
    };
  }
  const asset = markets.assets.find((a) => a.symbol === selection.symbol) ?? markets.assets[0];
  if (!asset) return null;
  return {
    title: asset.name,
    symbol: asset.symbol,
    unit: asset.unit,
    price: asset.price,
    changePercent: asset.changePercent,
    history: asset.history,
    markers: asset.eventMarkers,
  };
}

function toTime(point: HistoricalDataPoint): Time {
  return /^\d+$/.test(point.time) ? (Number(point.time) as UTCTimestamp) : (point.time as Time);
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Terminal Gráfica con Marcadores Causa-Efecto (MD #3 §4.1). Selector de activo y temporalidad en 0 ms;
 * teclas 1–4 cambian 1D/1S/1M/1A (MD #3 §6).
 */
export function CausalMarketChart({ markets }: { markets: MarketsSnapshot }) {
  const { selection } = useTerminal();
  const [range, setRange] = useState<Range>('1M');
  const [hovered, setHovered] = useState<PriceCauseEventMarker | null>(null);
  const [theme, setTheme] = useState<string | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const series = useMemo(() => resolveSeries(markets, selection), [markets, selection]);

  // El gráfico lee los colores del tema activo: se redibuja al alternar Papel / Tinta Nocturna.
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    setTheme(document.documentElement.dataset.theme);
    return () => observer.disconnect();
  }, []);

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
    const el = containerRef.current;
    if (!el || !series) return;
    const ink = cssVar('--ink-primary');
    const muted = cssVar('--ink-muted');
    const hairline = cssVar('--rule-hairline');
    const up = series.changePercent >= 0;
    const line = cssVar(up ? '--market-up-ink' : '--market-down-ink');
    const fill = cssVar(up ? '--market-up-bg' : '--market-down-bg');

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: cssVar('--bg-surface') },
        textColor: muted,
        fontFamily: getComputedStyle(document.body).getPropertyValue('--font-mono') || 'monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: hairline } },
      rightPriceScale: { borderColor: hairline },
      timeScale: { borderColor: hairline, timeVisible: range === '1D', secondsVisible: false },
      crosshair: { vertLine: { color: muted, labelBackgroundColor: ink }, horzLine: { color: muted, labelBackgroundColor: ink } },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;

    const area = chart.addSeries(AreaSeries, { lineColor: line, topColor: fill, bottomColor: 'transparent', lineWidth: 2, priceLineVisible: false });
    const seen = new Set<string>();
    const data = series.history[range]
      .filter((p) => !seen.has(p.time) && seen.add(p.time))
      .map((p) => ({ time: toTime(p), value: p.value }))
      .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    area.setData(data);

    const visibleDays = new Set(series.history[range].map((p) => p.time));
    const markers = series.markers.filter((m) => visibleDays.has(m.date));
    createSeriesMarkers(
      area,
      markers.map((m) => ({
        time: m.date as Time,
        position: 'inBar' as const,
        shape: 'circle' as const,
        color: cssVar(m.changePercent >= 0 ? '--accent-navy' : '--accent-crimson'),
        size: 1,
      })),
    );
    chart.timeScale().fitContent();

    const onMove = (param: MouseEventParams) => {
      const time = typeof param.time === 'string' ? param.time : undefined;
      setHovered(time ? (markers.find((m) => m.date === time) ?? null) : null);
    };
    chart.subscribeCrosshairMove(onMove);
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
      chartRef.current = null;
    };
  }, [series, range, theme]);

  if (!series) return null;
  const points = series.history[range];

  return (
    <section aria-label="Terminal gráfica" className="border border-rule bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-rule px-3 py-2">
        <div className="min-w-0">
          <p className="type-kicker truncate text-ink">{series.title}</p>
          <p className="type-data mt-0.5 text-ink">
            {series.symbol} {fmtPrice(series.price, series.unit)}{' '}
            <span className={changeTone(series.changePercent)}>
              {changeArrow(series.changePercent)} {fmtSignedPercent(series.changePercent)}
            </span>
          </p>
        </div>
        <div role="group" aria-label="Temporalidad" className="flex shrink-0 border border-rule">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={range === r.key}
              onClick={() => setRange(r.key)}
              className={`instant type-data px-2 py-0.5 ${range === r.key ? 'bg-ink text-paper' : 'text-ink-secondary hover:bg-surface-hover'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>
      <p className="type-meta min-h-[1.6em] truncate px-3 pt-1.5" aria-live="polite">
        {hovered
          ? `📌 ${hovered.date}: “${hovered.headlineShort}” (${fmtSignedPercent(hovered.changePercent)})`
          : ((range === '1D' ? series.note : undefined) ?? (series.markers.length ? 'Pasa el cursor sobre ● para ver la noticia que movió el precio' : ''))}
      </p>
      {points.length >= 2 ? (
        <div ref={containerRef} className="h-[250px] w-full" />
      ) : (
        <p className="type-meta flex h-[250px] items-center justify-center px-3 text-center">Sin datos suficientes para esta temporalidad</p>
      )}
    </section>
  );
}
