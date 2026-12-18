'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useReaderSession } from '@/components/ReaderSession';
import { useReaderExtras } from '@/components/AppProviders';

const NAV_LINKS: Array<{ href: string; label: string; key: string; color: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA' }> = [
  { href: '/', label: 'Portada', key: 'portada', color: 'ECONOMIA' },
  { href: '/para-ti', label: 'Para ti', key: 'para-ti', color: 'ECONOMIA' },
  { href: '/en-vivo', label: 'En vivo', key: 'en-vivo', color: 'ECONOMIA' },
  { href: '/seccion/peru', label: 'Perú', key: 'peru', color: 'POLITICA' },
  { href: '/seccion/regiones', label: 'Regiones', key: 'regiones', color: 'POLITICA' },
  { href: '/normas', label: 'Normas', key: 'normas', color: 'POLITICA' },
  { href: '/seccion/economia', label: 'Economía', key: 'economia', color: 'ECONOMIA' },
  { href: '/seccion/mercados', label: 'Mercados', key: 'mercados', color: 'ECONOMIA' },
  { href: '/seccion/geopolitica', label: 'Geopolítica', key: 'geopolitica', color: 'POLITICA' },
  { href: '/seccion/latam', label: 'América Latina', key: 'latam', color: 'POLITICA' },
  { href: '/seccion/mundo', label: 'Mundo', key: 'mundo', color: 'POLITICA' },
  { href: '/seccion/tecnologia', label: 'Tecnología', key: 'tecnologia', color: 'ECONOMIA' },
  { href: '/seccion/ciencia', label: 'Ciencia y salud', key: 'ciencia', color: 'CULTURA' },
  { href: '/seccion/deportes', label: 'Deportes', key: 'deportes', color: 'DEPORTES' },
  { href: '/seccion/cultura', label: 'Cultura', key: 'cultura', color: 'CULTURA' },
];

const UTIL_BTN =
  'pressable-editorial inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-cap px-2.5 py-1.5 font-head text-[13px] font-semibold text-ink max-[640px]:h-10 max-[640px]:w-10 max-[640px]:px-0 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-box';

function PortalNightToggle() {
  const [night, setNight] = useState(false);
  useEffect(() => {
    setNight(document.documentElement.dataset.ink === 'night');
  }, []);
  const toggle = () => {
    const next = !night;
    setNight(next);
    document.documentElement.dataset.ink = next ? 'night' : 'day';
    document.getElementById('theme-color')?.setAttribute('content', next ? '#141311' : '#F4F0E7');
    try {
      localStorage.setItem('meridiano:tinta', next ? 'night' : 'day');
    } catch {}
  };
  return (
    <button type="button" className={UTIL_BTN} aria-pressed={night} aria-label={night ? 'Cambiar a modo día' : 'Cambiar a modo noche'} onClick={toggle}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
        <path d={night ? 'M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M12.2 3.8l-1.4 1.4M5.2 10.8l-1.4 1.4M8 5.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z' : 'M13 9.5A5.5 5.5 0 1 1 6.5 3a4.2 4.2 0 0 0 6.5 6.5z'} />
      </svg>
      <span className="max-[640px]:sr-only">{night ? 'Modo día' : 'Modo noche'}</span>
    </button>
  );
}

function PortalAccountButton() {
  const { authenticated, username, isAdmin, requestPin, openPrefs, logout } = useReaderSession();
  const { bookmarkIds, openInstallSheet } = useReaderExtras();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const icon = (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
      <circle cx="8" cy="5.5" r="2.8" />
      <path d="M2.8 14c.8-2.6 2.7-4 5.2-4s4.4 1.4 5.2 4" />
    </svg>
  );

  if (!authenticated) {
    return (
      <button
        type="button"
        className={UTIL_BTN}
        aria-label="Entrar o crear tu cuenta"
        onClick={() => requestPin('Con tu cuenta, la portada se arma con tus temas y sincroniza tus guardados.')}
      >
        {icon}
        <span className="max-[640px]:sr-only">Entrar</span>
      </button>
    );
  }

  return (
    <span className="relative">
      <button
        type="button"
        className={UTIL_BTN}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={`Tu cuenta: ${username ?? ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setMenu((v) => !v);
        }}
      >
        {icon}
        <span className="max-w-[10ch] truncate max-[640px]:sr-only">{username}</span>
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
            <span className="num text-[12.5px] text-muted">{bookmarkIds.length}</span>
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
              openInstallSheet();
            }}
          >
            App y avisos
          </button>
          <button
            type="button"
            role="menuitem"
            className="min-h-10 rounded-float px-2.5 text-left font-head font-semibold text-down hover:bg-box"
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

/** Cabecera editorial compartida y coherente en escritorio y móvil para todas las rutas internas. */
export function PortalHeader({
  activeKey,
  title,
  subtitle,
  color = 'ECONOMIA',
  action,
}: {
  activeKey?: string;
  title?: string;
  subtitle?: string;
  color?: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
  action?: ReactNode;
}) {
  const { bookmarkIds } = useReaderExtras();

  return (
    <header className="mx-auto max-w-[1480px] px-8 max-[860px]:px-[18px]">
      <div className="flex items-center justify-between gap-2 border-b border-rule py-2.5 text-[13.5px] text-ink-2 max-[640px]:py-2">
        <Link href="/" className="shrink-0 whitespace-nowrap font-head text-[24px] leading-none font-extrabold tracking-[-0.04em] text-ink no-underline max-[640px]:text-[22px]">
          El Meridiano<span className="text-eco">.</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1 max-[640px]:gap-0.5">
          <Link href="/buscar" className="pressable-editorial hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-cap border border-rule-2 px-3 py-1 font-head text-[13px] font-semibold text-ink no-underline hover:bg-box sm:inline-flex">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-3.5 w-3.5">
              <circle cx="7" cy="7" r="4.6" />
              <path d="m10.5 10.5 4 4" />
            </svg>
            Archivo
          </Link>
          <Link href="/guardados" className="pressable-editorial hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink no-underline hover:bg-box md:inline-flex">
            Guardados{bookmarkIds.length ? <span className="num text-muted">({bookmarkIds.length})</span> : null}
          </Link>
          <Link href="/hemeroteca" className="pressable-editorial hidden shrink-0 items-center whitespace-nowrap rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink no-underline hover:bg-box sm:inline-flex">
            Hemeroteca
          </Link>
          <PortalNightToggle />
          <PortalAccountButton />
        </div>
      </div>

      <nav aria-label="Secciones de El Meridiano" className="fade-edge flex items-center gap-0.5 overflow-x-auto border-b-[3px] border-rule-strong pr-5">
        {NAV_LINKS.map((item) => {
          const isActive = activeKey === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`sec-${item.color} instant whitespace-nowrap border-b-4 px-2 pt-2.5 pb-2 font-head text-[13.5px] font-semibold no-underline ${
                isActive ? 'border-sec text-ink' : 'border-transparent text-ink-2 hover:text-ink'
              }`}
            >
              {item.key === 'en-vivo' ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-eco" aria-hidden="true" />
                  {item.label}
                </span>
              ) : (
                item.label
              )}
            </Link>
          );
        })}
      </nav>

      {title ? (
        <div className={`sec-${color} flex flex-wrap items-end justify-between gap-3 border-b border-rule pt-5 pb-4`}>
          <div className="min-w-0 flex-1">
            <h1 className="m-0 font-head text-[clamp(1.85rem,1rem+2vw,2.75rem)] leading-[1.06] font-extrabold tracking-[-0.03em] text-ink">
              {title}
            </h1>
            {subtitle ? <p className="mt-1.5 mb-0 text-[16.5px] leading-[1.45] text-ink-2">{subtitle}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
    </header>
  );
}
