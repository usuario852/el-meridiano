'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReaderSession } from '@/components/ReaderSession';
import { useReaderExtras } from '@/components/AppProviders';
import { useModalOpen } from '@/hooks/useModalOpen';

const SECTIONS_NAV: Array<{ href: string; title: string; note: string; color: string }> = [
  { href: '/seccion/peru', title: 'Perú', note: 'Política nacional, Lima y servicios', color: 'POLITICA' },
  { href: '/seccion/regiones', title: 'Regiones del Perú', note: 'Arequipa, Cusco, Piura, Trujillo, Amazonía y Puno', color: 'POLITICA' },
  { href: '/normas', title: 'Normas del día', note: 'Decretos y leyes de El Peruano explicados', color: 'POLITICA' },
  { href: '/seccion/economia', title: 'Economía y negocios', note: 'Bolsillo, empresas, minería y finanzas', color: 'ECONOMIA' },
  { href: '/seccion/mercados', title: 'Mercados y banca', note: 'Dólar BCRP, BVL y 4 bancos', color: 'ECONOMIA' },
  { href: '/seccion/geopolitica', title: 'Geopolítica y comercio', note: 'Potencias, Asia, Europa, defensa y aranceles', color: 'POLITICA' },
  { href: '/seccion/latam', title: 'América Latina', note: 'Actualidad regional', color: 'POLITICA' },
  { href: '/seccion/mundo', title: 'Mundo', note: 'Actualidad internacional y sociedad', color: 'POLITICA' },
  { href: '/seccion/tecnologia', title: 'Tecnología e IA', note: 'Chips, software e innovación', color: 'ECONOMIA' },
  { href: '/seccion/ciencia', title: 'Ciencia y salud', note: 'Medicina, clima e investigación', color: 'CULTURA' },
  { href: '/seccion/deportes', title: 'Deportes', note: 'Liga 1, Europa, F1, NBA y tenis', color: 'DEPORTES' },
  { href: '/seccion/cultura', title: 'Cultura y vida', note: 'Cine, libros, música y cartelera', color: 'CULTURA' },
];

/** Hoja inferior con gesto nativo de arrastrar hacia abajo (con velocidad e inercia) y cierre por Escape. */
function DraggableSheet({
  open,
  onClose,
  labelledBy,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  title: string;
  children: ReactNode;
}) {
  useModalOpen(open);
  const [dragY, setDragY] = useState(0);
  const startRef = useRef<{ y: number; t: number; pointerId: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setDragY(0);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[92] flex items-end justify-center bg-[var(--scrim)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={onClose}
    >
      <div
        className="modal-scroll max-h-[84dvh] w-full max-w-md rounded-t-sheet bg-paper-hi px-5 pt-2.5 pb-[max(22px,env(safe-area-inset-bottom))] shadow-[0_-14px_40px_rgba(0,0,0,0.22)]"
        style={{
          transform: dragY ? `translateY(${dragY}px)` : 'translateY(0)',
          transition: startRef.current ? 'none' : 'transform 240ms var(--ease-drawer)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="cursor-grab py-2 active:cursor-grabbing"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            if (startRef.current) return;
            startRef.current = { y: e.clientY, t: Date.now(), pointerId: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
            const dy = e.clientY - startRef.current.y;
            setDragY(dy < 0 ? dy * 0.18 : dy);
          }}
          onPointerUp={(e) => {
            if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
            const dy = e.clientY - startRef.current.y;
            const dt = Math.max(1, Date.now() - startRef.current.t);
            const velocity = dy / dt;
            startRef.current = null;
            if (dy > 85 || velocity > 0.35) {
              setDragY(0);
              onClose();
            } else {
              setDragY(0);
            }
          }}
          onPointerCancel={() => {
            startRef.current = null;
            setDragY(0);
          }}
        >
          <i aria-hidden="true" className="mx-auto block h-1 w-10 rounded-full bg-rule-2" />
        </div>
        <div className="flex items-baseline justify-between border-b-[3px] border-rule-strong pb-2">
          <h2 id={labelledBy} className="m-0 font-head text-[22px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="pressable-editorial min-h-10 px-2 font-head text-[14px] font-semibold text-muted">
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SectionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { bookmarkIds } = useReaderExtras();
  return (
    <DraggableSheet open={open} onClose={onClose} labelledBy="sections-title" title="Secciones">
      <div className="mt-3 mb-2 flex flex-wrap gap-2">
        <Link href="/en-vivo" onClick={onClose} className="pressable-editorial inline-flex min-h-10 items-center gap-1.5 rounded-cap bg-ink px-3.5 font-head text-[13.5px] font-bold text-paper no-underline">
          <span className="inline-block h-2 w-2 rounded-full bg-eco" aria-hidden="true" />
          En vivo
        </Link>
        <Link href="/para-ti" onClick={onClose} className="pressable-editorial inline-flex min-h-10 items-center rounded-cap border border-rule-2 px-3.5 font-head text-[13.5px] font-semibold text-ink no-underline">
          Para ti
        </Link>
        <Link href="/guardados" onClick={onClose} className="pressable-editorial inline-flex min-h-10 items-center gap-1.5 rounded-cap border border-rule-2 px-3.5 font-head text-[13.5px] font-semibold text-ink no-underline">
          Guardados{bookmarkIds.length ? ` (${bookmarkIds.length})` : ''}
        </Link>
        <Link href="/hemeroteca" onClick={onClose} className="pressable-editorial inline-flex min-h-10 items-center rounded-cap border border-rule-2 px-3.5 font-head text-[13.5px] font-semibold text-ink no-underline">
          Hemeroteca
        </Link>
      </div>
      <ul className="sections-index m-0 list-none p-0">
        {SECTIONS_NAV.map((sec) => (
          <li key={sec.href} className={`sec-${sec.color}`}>
            <Link
              href={sec.href}
              onClick={onClose}
              className="flex min-h-[54px] items-center justify-between gap-3 border-l-[3px] border-sec py-2 pl-3 text-left no-underline active:bg-box"
            >
              <span>
                <span className="block font-head text-[16.5px] leading-[1.2] font-bold text-ink">{sec.title}</span>
                <span className="block text-[13px] text-muted">{sec.note}</span>
              </span>
              <span aria-hidden="true" className="font-head text-[16px] font-bold text-muted">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </DraggableSheet>
  );
}

function ReaderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { authenticated, username, isAdmin, requestPin, openPrefs, logout } = useReaderSession();
  const {
    bookmarkIds,
    follows,
    fontScale,
    setFontScale,
    openInstallSheet,
    offlineStatus,
    offlineSavedAt,
    downloadEditionOffline,
  } = useReaderExtras();
  const [night, setNight] = useState(false);

  useEffect(() => {
    if (open) setNight(document.documentElement.dataset.ink === 'night');
  }, [open]);

  const toggleNight = () => {
    const next = !night;
    setNight(next);
    document.documentElement.dataset.ink = next ? 'night' : 'day';
    document.getElementById('theme-color')?.setAttribute('content', next ? '#141311' : '#F4F0E7');
    try {
      localStorage.setItem('meridiano:tinta', next ? 'night' : 'day');
    } catch {}
  };

  return (
    <DraggableSheet open={open} onClose={onClose} labelledBy="reader-sheet-title" title={authenticated ? username ?? 'Tu cuenta' : 'Tu lectura'}>
      <div className="mt-4 space-y-3">
        {authenticated ? (
          <div className="flex items-center justify-between border-b border-rule pb-3">
            <div>
              <p className="m-0 font-head text-[14px] font-bold text-ink">{isAdmin ? 'Cuenta de editor' : 'Sesión activa'}</p>
              <p className="m-0 text-[13px] text-muted">Tus temas y guardados se sincronizan en tus dispositivos.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                openPrefs();
              }}
              className="pressable-editorial min-h-10 shrink-0 rounded-cap border border-rule-2 px-3.5 font-head text-[13.5px] font-bold text-ink"
            >
              Tus temas
            </button>
          </div>
        ) : (
          <div className="border-b border-rule pb-3.5">
            <p className="m-0 text-[14.5px] leading-[1.45] text-ink-2">
              Con tu cuenta, la portada prioriza tus temas y sincroniza tus noticias guardadas. Sin ella, la lees igual.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                requestPin('Con tu cuenta, la portada se arma con tus temas y sincroniza tus guardados.');
              }}
              className="pressable-editorial mt-3 min-h-11 w-full rounded-cap bg-ink font-head text-[14.5px] font-bold text-paper"
            >
              Entrar o crear cuenta
            </button>
          </div>
        )}

        <div className="divide-y divide-rule">
          <Link
            href="/para-ti"
            onClick={onClose}
            className="flex min-h-[52px] items-center justify-between py-2 font-head text-[15.5px] font-bold text-ink no-underline active:bg-box"
          >
            <span>Para ti (temas seguidos)</span>
            <span className="num text-[14px] font-semibold text-muted">{follows.length} →</span>
          </Link>

          <Link
            href="/guardados"
            onClick={onClose}
            className="flex min-h-[52px] items-center justify-between py-2 font-head text-[15.5px] font-bold text-ink no-underline active:bg-box"
          >
            <span>Noticias guardadas</span>
            <span className="num text-[14px] font-semibold text-muted">{bookmarkIds.length} →</span>
          </Link>

          <button
            type="button"
            disabled={offlineStatus === 'saving'}
            onClick={() => void downloadEditionOffline()}
            className="flex min-h-[52px] w-full items-center justify-between py-2 text-left font-head text-[15.5px] font-bold text-ink active:bg-box disabled:opacity-60"
          >
            <span>Leer sin señal (offline)</span>
            <span className="num text-[13.5px] font-semibold text-eco">
              {offlineStatus === 'saving'
                ? 'Guardando…'
                : offlineStatus === 'ready' && offlineSavedAt
                  ? `Guardada ${offlineSavedAt} ✓`
                  : 'Descargar'}
            </span>
          </button>

          <div className="flex min-h-[52px] items-center justify-between py-2">
            <span className="font-head text-[15.5px] font-bold text-ink">Tamaño de lectura</span>
            <div className="inline-flex rounded-cap border border-rule-2 p-0.5">
              {(
                [
                  ['normal', 'Normal'],
                  ['large', 'Grande'],
                ] as const
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  type="button"
                  aria-pressed={fontScale === scale}
                  onClick={() => setFontScale(scale)}
                  className={`min-h-8 rounded-cap px-3 font-head text-[13px] font-bold ${
                    fontScale === scale ? 'bg-ink text-paper' : 'text-ink-2'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleNight}
            className="flex min-h-[52px] w-full items-center justify-between py-2 text-left font-head text-[15.5px] font-bold text-ink active:bg-box"
          >
            <span>Apariencia</span>
            <span className="text-[14px] font-semibold text-muted">{night ? 'Modo noche' : 'Modo día'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              openInstallSheet();
            }}
            className="flex min-h-[52px] w-full items-center justify-between py-2 text-left font-head text-[15.5px] font-bold text-ink active:bg-box"
          >
            <span>App y avisos 06:45</span>
            <span className="text-[14px] font-semibold text-muted">Configurar →</span>
          </button>

          {authenticated ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                void logout();
              }}
              className="flex min-h-[50px] w-full items-center justify-between py-2 text-left font-head text-[15px] font-semibold text-down active:bg-box"
            >
              <span>Cerrar sesión</span>
            </button>
          ) : null}
        </div>
      </div>
    </DraggableSheet>
  );
}

type TabId = 'portada' | 'secciones' | 'envivo' | 'buscar' | 'tu';

const TABS: Array<{ id: TabId; label: string; icon: string }> = [
  { id: 'portada', label: 'Portada', icon: 'M3 4h10M3 8h10M3 12h6' },
  { id: 'secciones', label: 'Secciones', icon: 'M2.5 3h4.5v4.5H2.5zM9 3h4.5v4.5H9zM2.5 9.5h4.5V14H2.5zM9 9.5h4.5V14H9z' },
  { id: 'envivo', label: 'En vivo', icon: 'M8 8m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4.5 4.5a5 5 0 0 0 0 7M11.5 4.5a5 5 0 0 1 0 7' },
  { id: 'buscar', label: 'Buscar', icon: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9zM10.4 10.4L14 14' },
  { id: 'tu', label: 'Tú', icon: 'M8 2.7a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6zM2.8 14c.7-2.7 2.7-4.2 5.2-4.2s4.5 1.5 5.2 4.2' },
];

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function routeToTab(pathname: string): TabId {
  if (pathname === '/' || pathname.startsWith('/hemeroteca/')) return 'portada';
  if (pathname.startsWith('/en-vivo')) return 'envivo';
  if (pathname.startsWith('/buscar')) return 'buscar';
  if (pathname.startsWith('/guardados') || pathname.startsWith('/para-ti')) return 'tu';
  if (pathname.startsWith('/seccion/') || pathname.startsWith('/normas') || pathname.startsWith('/hemeroteca') || pathname.startsWith('/tema/')) return 'secciones';
  return 'portada';
}

/**
 * Barra inferior persistente en móvil/tablet (< 861px) en TODAS las páginas de El Meridiano:
 * Portada · Secciones · En vivo · Buscar · Tú.
 * Lente animada solo por GPU (`transform`), arrastre de dedo con captura de puntero y hojas nativas.
 */
export function MobileSectionBar() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const lastIndex = useRef<number | null>(null);
  const activePointer = useRef<number | null>(null);

  const active: TabId = sectionsOpen ? 'secciones' : readerOpen ? 'tu' : routeToTab(pathname);

  // Al cambiar de ruta, asegura que la barra reaparezca arriba.
  useEffect(() => {
    setHidden(false);
  }, [pathname]);

  // Se esconde suavemente al bajar (>28px) y reaparece al subir (>14px) o cerca del tope.
  useEffect(() => {
    let last = window.scrollY;
    let acc = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - last;
      last = y;
      if (y < 100) {
        acc = 0;
        return setHidden(false);
      }
      acc = Math.sign(dy) === Math.sign(acc) ? acc + dy : dy;
      if (acc > 28) setHidden(true);
      else if (acc < -14) setHidden(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const go = (id: TabId) => {
    if (id === 'portada') {
      if (pathname === '/') window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      else router.push('/');
      return;
    }
    if (id === 'secciones') {
      setReaderOpen(false);
      setSectionsOpen(true);
      return;
    }
    if (id === 'envivo') {
      if (pathname === '/en-vivo') window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      else router.push('/en-vivo');
      return;
    }
    if (id === 'buscar') {
      if (pathname === '/buscar') {
        window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
        document.querySelector<HTMLInputElement>('main input[type="search"]')?.focus();
      } else {
        router.push('/buscar');
      }
      return;
    }
    if (id === 'tu') {
      setSectionsOpen(false);
      setReaderOpen(true);
    }
  };

  const indexAt = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(TABS.length - 1, Math.floor(((clientX - r.left) / r.width) * TABS.length)));
  };
  const activeIndex = drag ?? Math.max(0, TABS.findIndex((t) => t.id === active));

  return (
    <>
      <nav
        ref={barRef}
        aria-label="Navegación principal"
        className={`mobile-bar ${hidden ? 'is-hidden' : ''} ${drag !== null ? 'is-dragging' : ''}`}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' || activePointer.current !== null) return;
          activePointer.current = e.pointerId;
          lastIndex.current = indexAt(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || activePointer.current !== e.pointerId || lastIndex.current === null) return;
          const i = indexAt(e.clientX);
          if (i !== lastIndex.current) {
            if (drag === null) e.currentTarget.setPointerCapture(e.pointerId);
            lastIndex.current = i;
            setDrag(i);
            navigator.vibrate?.(6);
          }
        }}
        onPointerUp={(e) => {
          if (activePointer.current !== e.pointerId) return;
          if (drag !== null) go(TABS[drag]!.id);
          setDrag(null);
          lastIndex.current = null;
          activePointer.current = null;
        }}
        onPointerCancel={() => {
          setDrag(null);
          lastIndex.current = null;
          activePointer.current = null;
        }}
      >
        <span
          aria-hidden="true"
          className="mobile-lens"
          style={{
            transform: `translateX(${activeIndex * 100}%) ${drag !== null ? 'scale(1.04, 0.94)' : 'scale(1)'}`,
          }}
        />
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-current={active === t.id ? 'page' : undefined} onClick={() => drag === null && go(t.id)}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={t.icon} />
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <SectionsSheet open={sectionsOpen} onClose={() => setSectionsOpen(false)} />
      <ReaderSheet open={readerOpen} onClose={() => setReaderOpen(false)} />
    </>
  );
}
