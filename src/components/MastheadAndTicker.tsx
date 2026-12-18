'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { DossierCategory, EditionMasterPayload, ElasticityMode, MacroThreadSlug, MarketsSnapshot } from '@/types/meridiano';
import { CATEGORY_LABEL } from '@/lib/labels';
import { changeArrow, changeTone, fmtNumber, fmtPrice } from '@/lib/format';
import { hourMinuteLima, LIMA_TIME_ZONE } from '@/lib/lima-time';
import { useReaderSession } from '@/components/ReaderSession';
import { useReaderExtras } from '@/components/AppProviders';

export type GeoFilter = 'TODO' | 'PERU' | 'MUNDO';

export interface FrontFilters {
  geo: GeoFilter;
  category: DossierCategory | null;
  thread: MacroThreadSlug | null;
  query: string;
}

const PULSES = [
  '01:30', '04:00',
  '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30',
  '11:00', '11:30', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
  '21:00', '21:30', '22:00', '22:30', '23:00',
];

/** Nombres cortos de los 4 macro-hilos en la navegación (neutrales para todos los lectores). */
const THREAD_SHORT: Record<MacroThreadSlug, string> = {
  'banca-bcrp': 'Banca y BCRP',
  'politica-congreso': 'Congreso',
  'geopolitica-ia-mercados': 'Geopolítica e IA',
  'alianza-deportes-elite': 'Deportes',
};

const EDITION_KIND: Record<ElasticityMode, string> = {
  STANDARD_WEEKDAY: 'Edición diaria',
  WEEKEND_EDITION: 'Edición de fin de semana',
  MEGA_DOSSIER_OVERRIDE: 'Edición de cobertura especial',
};

/** Franja de mercados sobre papel: Dólar BCRP, Euro, Perú, bolsas, metales, petróleo y Bitcoin. */
const STRIP: Array<{ symbol: string; label: string }> = [
  { symbol: 'USD/PEN', label: 'Dólar BCRP' },
  { symbol: 'EUR/PEN', label: 'Euro' },
  { symbol: 'EPU', label: 'Perú (EPU)' },
  { symbol: '^GSPC', label: 'S&P 500' },
  { symbol: '^IXIC', label: 'Nasdaq' },
  { symbol: 'HG=F', label: 'Cobre' },
  { symbol: 'GC=F', label: 'Oro' },
  { symbol: 'CL=F', label: 'Petróleo' },
  { symbol: 'BTC-USD', label: 'Bitcoin' },
];

function dateParts(editionDate: string) {
  const date = new Date(`${editionDate}T12:00:00-05:00`);
  const long = new Intl.DateTimeFormat('es-PE', { timeZone: LIMA_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(date)
    .replace(/,/g, '');
  const compact = new Intl.DateTimeFormat('es-PE', { timeZone: LIMA_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' })
    .format(date)
    .replace(/,/g, '');
  const [y, m, d] = editionDate.split('-');
  return {
    long: long.charAt(0).toUpperCase() + long.slice(1),
    compact: compact.charAt(0).toUpperCase() + compact.slice(1),
    short: `${d}.${m}.${y}`,
  };
}

/** Ícono ilustrado del clima: sol, nube o ambos según el texto de condición. */
function WeatherIcon({ condition }: { condition: string }) {
  const c = condition.toLowerCase();
  const sun = !/cubierto|lluvia|garúa|neblina|tormenta/.test(c);
  const cloud = /nub|cubierto|lluvia|garúa|neblina|tormenta/.test(c);
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="h-[34px] w-[34px] flex-none">
      {sun ? <circle cx="15" cy="15" r="7" fill="#E8A33D" /> : null}
      {cloud ? <path d="M12 30h17a6 6 0 0 0 0-12 8 8 0 0 0-15.4 2.2A5 5 0 0 0 12 30z" fill="var(--box)" stroke="var(--ink-2)" strokeWidth="1.4" /> : null}
    </svg>
  );
}

const CAP_BTN =
  'pressable-editorial inline-flex items-center gap-1.5 rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink max-[600px]:h-10 max-[600px]:w-10 max-[600px]:justify-center max-[600px]:px-0 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box';

/** Barra de progreso: fracción de dossiers principales abiertos hoy (los registra el Drawer). */
function ProgressBar({ editionDate, totalMain }: { editionDate: string; totalMain: number }) {
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    const read = () => {
      try {
        setOpened((JSON.parse(localStorage.getItem(`meridiano:leidos:${editionDate}`) ?? '[]') as string[]).length);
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
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-eco"
      style={{
        transform: `scaleX(${fraction})`,
        opacity: fraction > 0 ? 1 : 0,
        transition: 'transform 380ms var(--ease-out), opacity 200ms ease',
      }}
      role="progressbar"
      aria-label="Progreso de lectura de la edición"
      aria-valuemin={0}
      aria-valuemax={totalMain}
      aria-valuenow={opened}
    />
  );
}

/**
 * Modo noche (doc 02 v1.2 §2). El tema inicial lo fija antes de pintar el script de layout.tsx
 * (elección guardada o, si no hay, la preferencia del sistema); aquí solo se lee y se alterna.
 */
function NightToggle() {
  const [night, setNight] = useState(false);
  useEffect(() => {
    setNight(document.documentElement.dataset.ink === 'night');
  }, []);
  useEffect(() => {
    document.documentElement.dataset.ink = night ? 'night' : 'day';
    document.getElementById('theme-color')?.setAttribute('content', night ? '#141311' : '#F4F0E7');
  }, [night]);
  return (
    <button
      type="button"
      className={CAP_BTN}
      aria-pressed={night}
      aria-label="Cambiar entre modo día y modo noche"
      onClick={() =>
        setNight((v) => {
          try {
            localStorage.setItem('meridiano:tinta', v ? 'day' : 'night');
          } catch {
            // Sin almacenamiento local: el modo dura esta visita.
          }
          return !v;
        })
      }
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
        <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z" />
      </svg>
      <span className="max-[600px]:sr-only">{night ? 'Modo día' : 'Modo noche'}</span>
    </button>
  );
}

/** Cuenta del lector (v1.3.1): «Entrar» abre el diálogo de PIN; con sesión, «Salir». Visible para todos. */
function AccountButton() {
  const { loaded, authenticated, username, isAdmin, requestPin, logout, openPrefs } = useReaderSession();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);
  if (!loaded) return null;
  const icon = (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
      <circle cx="8" cy="5.5" r="2.8" />
      <path d="M2.8 14c.7-2.7 2.7-4.2 5.2-4.2s4.5 1.5 5.2 4.2" />
      {authenticated ? <circle cx="13" cy="3" r="2" fill="var(--eco)" stroke="none" /> : null}
    </svg>
  );
  if (!authenticated) {
    return (
      <button type="button" className={CAP_BTN} aria-label="Entrar o crear tu cuenta" onClick={() => requestPin('Con tu cuenta, la portada se arma con tus temas y aprende de lo que lees. Sin ella, la lees igual.')}>
        {icon}
        <span className="max-[600px]:sr-only">Entrar</span>
      </button>
    );
  }
  return (
    <span className="relative">
      <button
        type="button"
        className={CAP_BTN}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={`Tu cuenta: ${username ?? ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setMenu((v) => !v);
        }}
      >
        {icon}
        <span className="max-w-[10ch] truncate max-[600px]:sr-only">{username}</span>
      </button>
      {menu ? (
        <span role="menu" className="overlay-surface absolute top-full right-0 z-[80] mt-1.5 flex w-52 flex-col border border-rule-2 p-1.5 text-[14.5px]" onClick={(e) => e.stopPropagation()}>
          <span className="px-2.5 pt-1 pb-2 text-[13px] text-muted">
            {isAdmin ? 'Editor · ' : ''}
            {username}
          </span>
          <Link href="/para-ti" role="menuitem" onClick={() => setMenu(false)} className="flex min-h-10 items-center justify-between rounded-float px-2.5 font-head font-semibold text-ink no-underline hover:bg-box">
            <span>Para ti</span>
          </Link>
          <Link href="/guardados" role="menuitem" onClick={() => setMenu(false)} className="flex min-h-10 items-center justify-between rounded-float px-2.5 font-head font-semibold text-ink no-underline hover:bg-box">
            <span>Guardados</span>
          </Link>
          <button
            type="button"
            role="menuitem"
            className="min-h-10 rounded-float px-2.5 text-left font-head font-semibold hover:bg-box"
            onClick={() => {
              setMenu(false);
              openPrefs();
            }}
          >
            Tus temas
          </button>
          <button
            type="button"
            role="menuitem"
            className="min-h-10 rounded-float px-2.5 text-left font-head font-semibold hover:bg-box"
            onClick={() => {
              setMenu(false);
              window.dispatchEvent(new Event('meridiano:instalar'));
            }}
          >
            App y avisos
          </button>
          <button
            type="button"
            role="menuitem"
            className="min-h-10 rounded-float px-2.5 text-left font-head font-semibold hover:bg-box"
            onClick={() => {
              setMenu(false);
              void logout();
            }}
          >
            Salir
          </button>
        </span>
      ) : null}
    </span>
  );
}

export function MastheadAndTicker({
  editionDate,
  editionNumber,
  lastPulseHourLima,
  elasticityMode,
  weather,
  markets,
  filters,
  onFilters,
  mainDossierCount,
  intradayCount,
  outletCount,
  onOpenConsole,
}: {
  editionDate: string;
  editionNumber?: number;
  lastPulseHourLima?: string;
  elasticityMode: ElasticityMode;
  weather: EditionMasterPayload['limaWeather'];
  markets: MarketsSnapshot;
  filters: FrontFilters;
  onFilters: (f: FrontFilters) => void;
  mainDossierCount: number;
  intradayCount: number;
  outletCount: number;
  onOpenConsole: (mode: 'GLOBAL_HEMEROTECA' | 'MY_COGNITIVE_MEMORY') => void;
}) {
  const set = (patch: Partial<FrontFilters>) => onFilters({ ...filters, ...patch });
  const { isAdmin } = useReaderSession();
  const { bookmarkIds } = useReaderExtras();
  const { long, compact, short } = dateParts(editionDate);
  const tickerRef = useRef<HTMLDivElement>(null);
  const [nextPulse, setNextPulse] = useState<string | null>(null);
  useEffect(() => {
    const now = hourMinuteLima();
    setNextPulse(PULSES.find((p) => p > now) ?? 'mañana, 06:45');
  }, []);

  const navBtn = (active: boolean) =>
    `instant whitespace-nowrap border-b-4 px-[9px] pt-3 pb-2.5 font-head text-[15px] font-semibold ${active ? 'border-sec text-ink' : 'border-transparent'}`;

  return (
    <header className="mx-auto max-w-[1480px] px-8 max-[860px]:px-[18px]">
      <ProgressBar editionDate={editionDate} totalMain={mainDossierCount} />

      {/* Franja superior en papel */}
      <div className="flex items-center justify-between gap-2 border-b border-rule py-2.5 text-[13.5px] text-ink-2 max-[600px]:py-1.5">
        <div className="flex min-w-0 items-baseline gap-x-3 whitespace-nowrap">
          <b className="hidden truncate font-semibold text-ink first-letter:uppercase min-[601px]:inline">{long}</b>
          <b className="font-semibold text-ink first-letter:uppercase min-[601px]:hidden">{compact}</b>
          <span className="hidden min-[861px]:inline">Lima, Perú</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 max-[600px]:gap-1">
          <Link
            href="/en-vivo"
            className="pressable-editorial inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-cap border border-rule-2 px-2.5 py-1 font-head text-[12.5px] font-bold text-ink no-underline max-[600px]:min-h-9 max-[600px]:px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box"
            aria-label="Últimas noticias en vivo"
          >
            <span className="inline-block h-2 w-2 rounded-full bg-eco" aria-hidden="true" />
            <span>En vivo</span>
          </Link>
          <Link href="/buscar" className={`${CAP_BTN} max-[600px]:hidden`} aria-label="Buscar en toda la hemeroteca">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-3.5 w-3.5">
              <circle cx="7" cy="7" r="4.6" />
              <path d="m10.5 10.5 4 4" />
            </svg>
            <span className="max-[600px]:sr-only">Archivo</span>
          </Link>
          <Link
            href="/para-ti"
            className="pressable-editorial hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink no-underline min-[960px]:inline-flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box"
            aria-label="Portada personalizada Para ti"
          >
            <span>Para ti</span>
          </Link>
          <Link
            href="/normas"
            className="pressable-editorial hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink no-underline min-[1080px]:inline-flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box"
            aria-label="Normas legales del día en El Peruano"
          >
            <span>Normas</span>
          </Link>
          <Link
            href="/guardados"
            className="pressable-editorial hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink no-underline min-[768px]:inline-flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box"
            aria-label="Noticias guardadas"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
              <path d="M3.5 2.5h9v11.5L8 11l-4.5 3V2.5z" />
            </svg>
            <span>Guardados{bookmarkIds.length ? ` (${bookmarkIds.length})` : ''}</span>
          </Link>
          <Link href="/hemeroteca" className={`${CAP_BTN} max-[600px]:hidden`} aria-label="Hemeroteca">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
              <rect x="2" y="3" width="12" height="11" rx="1.5" />
              <path d="M2 6.5h12M5 1.5v3M11 1.5v3" />
            </svg>
            <span className="max-[600px]:sr-only">Hemeroteca</span>
          </Link>
          {/* v1.3.1: el analista es solo del editor; los demás lectores no ven el botón. */}
          {isAdmin ? (
            <button type="button" className={CAP_BTN} onClick={() => onOpenConsole('GLOBAL_HEMEROTECA')} aria-label="Preguntar al analista">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-3.5 w-3.5">
                <circle cx="7" cy="7" r="4.6" />
                <path d="m10.5 10.5 4 4" />
              </svg>
              <span className="max-[600px]:sr-only">Preguntar al analista</span>{' '}
              <span className="hidden rounded-[4px] border border-rule-2 px-1 font-text text-[11px] font-semibold text-muted [@media(pointer:fine)]:inline">Ctrl K</span>
            </button>
          ) : null}
          <NightToggle />
          <AccountButton />
        </div>
      </div>

      {/* Cabecera con orejas */}
      <div className="grid grid-cols-1 items-center gap-2.5 py-4 min-[861px]:grid-cols-[1fr_auto_1fr] min-[861px]:gap-6 min-[861px]:pt-[22px] min-[861px]:pb-3.5">
        <div className="hidden max-w-[250px] text-[13.5px] leading-[1.35] text-ink-2 min-[861px]:block">
          <b className="mb-[3px] block font-head text-[12px] font-bold tracking-[0.06em] text-ink uppercase">El tiempo en Lima</b>
          <div className="flex items-center gap-2.5">
            <WeatherIcon condition={weather.conditionText} />
            <span>
              <span className="num">{weather.tempC} °C</span>, {weather.conditionText.toLowerCase()}.
              <br />
              Índice UV <span className="num">{weather.uvIndex}</span>
              {weather.uvIndex >= 8 ? ', muy alto al mediodía.' : weather.uvIndex >= 6 ? ', alto al mediodía.' : '.'}
            </span>
          </div>
        </div>
        <div className="text-center">
          <h1 className="type-masthead text-ink">
            El Meridiano<span className="text-eco">.</span>
          </h1>
        </div>
        <div className="text-center text-[13.5px] leading-[1.35] text-ink-2 min-[861px]:justify-self-end min-[861px]:text-right">
          <b className="mb-[3px] hidden font-head text-[12px] font-bold tracking-[0.06em] text-ink uppercase min-[861px]:block">Esta edición</b>
          {/* v1.6: sin selector «Edición / En vivo». Las notas nuevas del día entran a la portada y las
              actualizadas reemplazan a su versión anterior en el mismo lugar. */}
          <span className="text-muted min-[861px]:text-ink-2">
            Edición 06:45{lastPulseHourLima && lastPulseHourLima !== '06:45' ? <> · actualizado <strong className="num">{lastPulseHourLima}</strong></> : ' · se actualiza cada 30 min'}
            {nextPulse ? (
              <>
                {'. Próxima: '}
                <strong className="num">{nextPulse}</strong>
              </>
            ) : null}
            {intradayCount ? (
              <>
                {' · '}
                <Link href="/en-vivo" className="font-semibold text-eco underline underline-offset-2">
                  <span className="num">{intradayCount}</span> {intradayCount === 1 ? 'novedad' : 'novedades'}
                </Link>
              </>
            ) : null}
          </span>
        </div>
      </div>

      {/* Línea de fecha: doble filete 3px + 1px */}
      <div className="flex flex-wrap justify-between gap-3 border-t-[3px] border-b border-rule-strong py-[7px] font-head text-[12.5px] font-semibold tracking-[0.02em]">
        <span>
          Año I
          {editionNumber ? (
            <>
              {' · Número '}
              <span className="num">{editionNumber}</span>
            </>
          ) : null}
          {' · '}
          {EDITION_KIND[elasticityMode]}
        </span>
        <span className="hidden font-medium text-muted min-[601px]:inline">
          {outletCount ? `Síntesis de ${outletCount} medios peruanos e internacionales` : 'Mercados, deportes y cultura del día'}
        </span>
        <span className="num max-[600px]:hidden">Lima, {short}</span>
      </div>

      {/* Navegación de secciones (0 ms): «Portada» limpia todos los filtros activos. */}
      <nav aria-label="Secciones y filtros" className="fade-edge relative flex items-center gap-[18px] overflow-x-auto border-b border-rule">
        <div role="group" aria-label="Geografía" className="flex gap-0.5 whitespace-nowrap">
          {(
            [
              ['TODO', 'Portada'],
              ['PERU', 'Perú'],
              ['MUNDO', 'Mundo'],
            ] as const
          ).map(([key, label]) => {
            const isActive = key === 'TODO' ? filters.geo === 'TODO' && !filters.category && !filters.thread && !filters.query : filters.geo === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isActive}
                onClick={() =>
                  key === 'TODO'
                    ? onFilters({ geo: 'TODO', category: null, thread: null, query: '' })
                    : set({ geo: key })
                }
                className={`${navBtn(isActive)} text-ink-2`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="Sección" className="flex gap-0.5 whitespace-nowrap">
          {(Object.keys(CATEGORY_LABEL) as DossierCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={filters.category === c}
              onClick={() => set({ category: filters.category === c ? null : c })}
              className={`sec-${c} ${navBtn(filters.category === c)} text-sec`}
            >
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Temas que seguimos" className="flex items-center gap-1 text-[14px] whitespace-nowrap text-muted">
          <span>Temas:</span>
          {(Object.keys(THREAD_SHORT) as MacroThreadSlug[]).map((slug) => (
            <button
              key={slug}
              type="button"
              aria-pressed={filters.thread === slug}
              onClick={() => set({ thread: filters.thread === slug ? null : slug })}
              className={`instant rounded-cap border px-[9px] py-1 text-[13.5px] font-semibold ${filters.thread === slug ? 'border-ink bg-ink text-paper' : 'border-rule-2 text-ink-2'}`}
            >
              {THREAD_SHORT[slug]}
            </button>
          ))}
        </div>
        <label className="ml-auto flex min-w-[150px] items-center gap-1.5 rounded-cap border border-rule-2 px-2.5 py-1 min-[601px]:min-w-[180px]">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-3.5 w-3.5 flex-none text-muted">
            <circle cx="7" cy="7" r="4.6" />
            <path d="m10.5 10.5 4 4" />
          </svg>
          <span className="sr-only">Filtrar noticias</span>
          <input
            type="search"
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="Buscar en la portada"
            autoComplete="off"
            className="w-full border-0 bg-transparent text-[16px] outline-none placeholder:text-muted"
          />
        </label>
      </nav>

      {/* Franja de mercados sobre papel con control discreto para avanzar hacia metales y Bitcoin */}
      <div className="relative border-b border-rule">
        <div ref={tickerRef} aria-label="Mercados al cierre" className="fade-edge flex items-baseline gap-[24px] overflow-x-auto py-[9px] pr-10 text-[14px] whitespace-nowrap">
          <Link href="/seccion/mercados" className="font-head text-[12px] font-extrabold tracking-[0.06em] text-ink uppercase no-underline hover:underline">
            Mercados
          </Link>
          {STRIP.map(({ symbol, label }) => {
            const a = markets.assets.find((x) => x.symbol === symbol);
            if (!a) return null;
            const price = a.unit === 'S/' ? fmtNumber(a.price, 3) : a.unit === 'pts' ? fmtNumber(a.price, 0) : fmtPrice(a.price, a.unit).replace('$', 'US$ ');
            return (
              <span key={symbol} className="num inline-flex items-baseline gap-1.5">
                <span className="text-muted">{label}</span>
                <b className="font-semibold">{price}</b>
                <span className={`text-[13px] ${changeTone(a.changePercent)}`}>
                  {changeArrow(a.changePercent)} {fmtNumber(Math.abs(a.changePercent), 2)}%
                </span>
              </span>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="Ver más mercados en la franja"
          onClick={() => tickerRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
          className="pressable-editorial hidden h-7 w-7 items-center justify-center rounded-full border border-rule-2 bg-paper-hi font-head text-[15px] font-bold text-ink shadow-sm min-[601px]:absolute min-[601px]:top-1/2 min-[601px]:right-0 min-[601px]:flex min-[601px]:-translate-y-1/2"
        >
          ›
        </button>
      </div>
    </header>
  );
}
