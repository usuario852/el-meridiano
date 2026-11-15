'use client';
import { useEffect, useState } from 'react';
import type { DossierCategory, EditionMasterPayload, MacroThreadSlug, MarketsSnapshot } from '@/types/meridiano';
import { CATEGORY_LABEL, MACRO_THREAD_LABEL } from '@/lib/labels';
import { changeArrow, fmtPrice, fmtSignedPercent } from '@/lib/format';
import { formatMastheadDateLima, hourMinuteLima } from '@/lib/lima-time';

export type GeoFilter = 'TODO' | 'PERU' | 'MUNDO';
export type TimeMode = 'EDICION' | 'PULSO';

export interface FrontFilters {
  geo: GeoFilter;
  category: DossierCategory | null;
  thread: MacroThreadSlug | null;
  query: string;
  timeMode: TimeMode;
}

const PULSES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];

function to12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${String(((h! + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}

const TAPE: Array<{ symbol: string; label: string }> = [
  { symbol: 'EUR/PEN', label: 'EUR/PEN' },
  { symbol: 'EPU', label: 'Perú (EPU)' },
  { symbol: '^GSPC', label: 'S&P 500' },
  { symbol: '^IXIC', label: 'Nasdaq' },
  { symbol: 'HG=F', label: 'Cobre' },
  { symbol: 'GC=F', label: 'Oro' },
  { symbol: 'CL=F', label: 'WTI' },
  { symbol: 'BTC-USD', label: 'BTC' },
  { symbol: 'ETH-USD', label: 'ETH' },
];

function TickerTape({ markets, lastPulseHourLima }: { markets: MarketsSnapshot; lastPulseHourLima: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const [night, setNight] = useState(false);
  const usd = markets.assets.find((a) => a.symbol === 'USD/PEN');

  // Hora y tema dependen del reloj del lector: se calculan tras montar (sin desajuste de hidratación).
  useEffect(() => {
    const now = hourMinuteLima();
    const next = PULSES.find((p) => p > now);
    setStatus(`Edición ${to12h(lastPulseHourLima)} verificada · Próximo pulso: ${next ? to12h(next) : 'mañana 06:45 AM'}`);
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('meridiano:tema');
    } catch {
      stored = null;
    }
    const auto = lastPulseHourLima >= '19:00' ? 'night' : 'paper';
    setNight((stored ?? auto) === 'night');
  }, [lastPulseHourLima]);

  useEffect(() => {
    if (night) document.documentElement.dataset.theme = 'night';
    else delete document.documentElement.dataset.theme;
  }, [night]);

  const toggleTheme = () => {
    const next = !night;
    setNight(next);
    try {
      localStorage.setItem('meridiano:tema', next ? 'night' : 'paper');
    } catch {
      // Sin almacenamiento: el tema solo dura esta visita.
    }
  };

  return (
    <div className="flex h-8 items-center bg-inverse text-ink-on-inverse">
      <div className="flex min-w-0 flex-1 items-center gap-4 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <p className="type-meta shrink-0 whitespace-nowrap text-ink-on-inverse">
          BCRP USD/PEN: Compra {markets.bcrpOfficialFx.buyPen.toFixed(3)} | Venta {markets.bcrpOfficialFx.sellPen.toFixed(3)}{' '}
          {usd ? (
            <span className={usd.changePercent >= 0 ? 'text-[#2DD4BF]' : 'text-[#F87171]'}>
              {changeArrow(usd.changePercent)}
              {fmtSignedPercent(usd.changePercent)}
            </span>
          ) : null}
        </p>
        {TAPE.map(({ symbol, label }) => {
          const a = markets.assets.find((x) => x.symbol === symbol);
          if (!a) return null;
          return (
            <p key={symbol} className="type-meta shrink-0 whitespace-nowrap text-ink-on-inverse">
              <span className="opacity-70">·</span> {label}: {fmtPrice(a.price, a.unit)}{' '}
              <span className={a.changePercent >= 0 ? 'text-[#2DD4BF]' : 'text-[#F87171]'}>
                {changeArrow(a.changePercent)}
                {fmtSignedPercent(a.changePercent)}
              </span>
            </p>
          );
        })}
      </div>
      <p className="type-meta hidden shrink-0 items-center gap-1.5 border-l border-[#45423B] px-3 whitespace-nowrap text-ink-on-inverse uppercase xl:flex">
        <span className="indicator-dot text-[#2DD4BF]" aria-hidden="true" />
        {status ?? ' '}
      </p>
      <button
        type="button"
        onClick={toggleTheme}
        className="instant type-meta h-full shrink-0 border-l border-[#45423B] px-3 whitespace-nowrap text-ink-on-inverse hover:bg-[#24221E]"
        aria-pressed={night}
        aria-label={night ? 'Cambiar a modo Papel' : 'Cambiar a modo Tinta Nocturna'}
      >
        {night ? '☀ Papel' : '☾ Tinta'}
      </button>
    </div>
  );
}

/** Barra "Finishable": fracción de dossiers principales abiertos hoy (los registra el Drawer, Sprint 4). */
function FinishableBar({ editionDate, totalMain }: { editionDate: string; totalMain: number }) {
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    const read = () => {
      try {
        const ids = JSON.parse(localStorage.getItem(`meridiano:leidos:${editionDate}`) ?? '[]') as string[];
        setOpened(ids.length);
      } catch {
        setOpened(0);
      }
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener('meridiano:leido', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('meridiano:leido', read);
    };
  }, [editionDate]);
  const fraction = totalMain ? Math.min(1, opened / totalMain) : 0;
  return (
    <div
      className="h-[2px] w-full origin-left bg-crimson"
      style={{ transform: `scaleX(${fraction})`, transition: 'transform 300ms var(--ease-out)' }}
      role="progressbar"
      aria-label="Progreso de lectura de la edición"
      aria-valuemin={0}
      aria-valuemax={totalMain}
      aria-valuenow={opened}
    />
  );
}

function FilterButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`instant type-kicker px-2 py-1 whitespace-nowrap ${active ? 'bg-ink text-paper' : 'text-ink-secondary hover:bg-surface-hover'}`}
    >
      {children}
    </button>
  );
}

export function MastheadAndTicker({
  editionDate,
  lastPulseHourLima,
  weather,
  markets,
  filters,
  onFilters,
  mainDossierCount,
  intradayCount,
  onOpenConsole,
}: {
  editionDate: string;
  lastPulseHourLima: string;
  weather: EditionMasterPayload['limaWeather'];
  markets: MarketsSnapshot;
  filters: FrontFilters;
  onFilters: (f: FrontFilters) => void;
  mainDossierCount: number;
  intradayCount: number;
  onOpenConsole: (mode: 'GLOBAL_HEMEROTECA' | 'MY_COGNITIVE_MEMORY') => void;
}) {
  const set = (patch: Partial<FrontFilters>) => onFilters({ ...filters, ...patch });
  const dateLabel = formatMastheadDateLima(new Date(`${editionDate}T12:00:00-05:00`));

  return (
    <header>
      <div className="sticky top-0 z-30">
        <FinishableBar editionDate={editionDate} totalMain={mainDossierCount} />
        <TickerTape markets={markets} lastPulseHourLima={lastPulseHourLima} />
      </div>

      <div className="meridiano-shell min-h-0!">
        <div className="grid grid-cols-1 items-center gap-3 border-b-[3px] border-rule-heavy py-4 lg:grid-cols-[1fr_auto_1fr]">
          <div className="order-2 text-center lg:order-1 lg:text-left">
            <p className="type-meta">{dateLabel} · LIMA, PERÚ</p>
            <p className="type-meta mt-0.5">
              {weather.tempC}°C · {weather.conditionText} · UV {weather.uvIndex}
            </p>
            <button type="button" onClick={() => onOpenConsole('GLOBAL_HEMEROTECA')} className="pressable-editorial type-kicker mt-1.5 border border-rule px-2 py-1 text-ink-secondary hover:bg-surface-hover">
              📅 Hemeroteca
            </button>
          </div>
          <div className="order-1 text-center lg:order-2">
            <h1 className="type-masthead text-ink">EL MERIDIANO</h1>
            <p className="type-deck mt-1 italic">Síntesis Multi-Fuente, Mercados y Análisis de Doble Eje</p>
          </div>
          <div className="order-3 flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            <div role="group" aria-label="Edición o pulso" className="flex border border-ink">
              <FilterButton active={filters.timeMode === 'EDICION'} onClick={() => set({ timeMode: 'EDICION' })}>
                Edición 06:45 AM
              </FilterButton>
              <FilterButton active={filters.timeMode === 'PULSO'} onClick={() => set({ timeMode: 'PULSO' })}>
                Pulso en vivo c/2h{intradayCount ? ` (${intradayCount})` : ''}
              </FilterButton>
            </div>
            <button
              type="button"
              onClick={() => onOpenConsole('GLOBAL_HEMEROTECA')}
              className="pressable-editorial type-kicker border border-ink bg-surface px-2 py-1 text-ink hover:bg-surface-hover"
            >
              ⚡ Preguntar a la IA (⌘K)
            </button>
          </div>
        </div>
        <div className="mt-[2px] border-t border-rule-heavy" aria-hidden="true" />

        <nav aria-label="Filtros de portada" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t-2 border-rule-heavy border-b border-b-rule py-2">
          <div className="flex flex-wrap items-center gap-0.5">
            {(
              [
                ['TODO', 'Todo'],
                ['PERU', 'Perú'],
                ['MUNDO', 'Mundo'],
              ] as const
            ).map(([key, label]) => (
              <FilterButton key={key} active={filters.geo === key} onClick={() => set({ geo: key })}>
                {label}
              </FilterButton>
            ))}
            <span className="mx-1 h-4 w-px bg-rule" aria-hidden="true" />
            {(Object.keys(CATEGORY_LABEL) as DossierCategory[]).map((c) => (
              <FilterButton key={c} active={filters.category === c} onClick={() => set({ category: filters.category === c ? null : c })}>
                {CATEGORY_LABEL[c]}
              </FilterButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1 lg:ml-auto">
            {(Object.keys(MACRO_THREAD_LABEL) as MacroThreadSlug[]).map((slug) => (
              <button
                key={slug}
                type="button"
                aria-pressed={filters.thread === slug}
                onClick={() => set({ thread: filters.thread === slug ? null : slug })}
                className={`instant type-kicker border px-1.5 py-1 text-[10px] whitespace-nowrap ${
                  filters.thread === slug ? 'border-navy bg-navy text-paper' : 'border-rule text-navy hover:bg-surface-hover'
                }`}
              >
                ▸ Hilo: {MACRO_THREAD_LABEL[slug]}
              </button>
            ))}
            <label className="flex items-center border border-rule bg-paper px-1.5">
              <span aria-hidden="true" className="type-meta">
                🔍
              </span>
              <input
                type="search"
                value={filters.query}
                onChange={(e) => set({ query: e.target.value })}
                placeholder="Filtrar…"
                aria-label="Filtrar dossiers"
                className="h-7 w-28 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[16px] text-ink outline-none placeholder:text-ink-muted"
              />
            </label>
          </div>
        </nav>
      </div>
    </header>
  );
}

