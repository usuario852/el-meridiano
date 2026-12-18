'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useReaderSession } from '@/components/ReaderSession';
import { useModalOpen } from '@/hooks/useModalOpen';

/** Destinos del índice «Secciones», en el orden en que aparecen en la página. Solo se listan los que existen hoy. */
const PLACES: Array<{ id: string; title: string; note: string; color?: string }> = [
  { id: 'portada', title: 'Portada', note: 'Lo más importante del día', color: 'ECONOMIA' },
  { id: 'seccion-econ_pe', title: 'Economía y negocios', note: 'Perú', color: 'ECONOMIA' },
  { id: 'seccion-pol_pe', title: 'Política y país', note: 'Perú', color: 'POLITICA' },
  { id: 'seccion-latam', title: 'América Latina', note: 'La región', color: 'POLITICA' },
  { id: 'seccion-mundo', title: 'Mundo', note: 'Internacional', color: 'POLITICA' },
  { id: 'seccion-tech', title: 'Tecnología e IA', note: 'Innovación y digital', color: 'ECONOMIA' },
  { id: 'seccion-ciencia', title: 'Ciencia y salud', note: 'Investigación y clima', color: 'CULTURA' },
  { id: 'seccion-deportes', title: 'Deportes', note: 'Notas del día', color: 'DEPORTES' },
  { id: 'seccion-cultura', title: 'Cultura y vida', note: 'Cine, música y arte', color: 'CULTURA' },
  { id: 'seccion-breves', title: 'Breves', note: 'Noticias en un párrafo' },
  { id: 'mercados', title: 'Mercados', note: 'Dólar, bolsa, bancos y metales', color: 'ECONOMIA' },
  { id: 'quiosco', title: 'Quiosco', note: 'Portadas impresas de hoy' },
  { id: 'agenda', title: 'Agenda del día', note: 'Hora de Lima' },
  { id: 'deportes', title: 'Resultados y partidos', note: 'Fútbol, F1 y más', color: 'DEPORTES' },
  { id: 'cultura', title: 'Cartelera de Lima', note: 'Teatro, conciertos y museos', color: 'CULTURA' },
];

/** Hoja con el índice del diario: cada fila lleva a su sección y cierra la hoja. */
function SectionsSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  useModalOpen(open);
  const [found, setFound] = useState<Array<(typeof PLACES)[number] & { count: string | null }>>([]);
  useEffect(() => {
    if (!open) return;
    setFound(
      PLACES.flatMap((pl) => {
        const el = document.getElementById(pl.id);
        if (!el) return [];
        const meta = el.querySelector(':scope > .front-section-h span')?.textContent ?? '';
        const n = meta.match(/(\d+)\s+(notas?|noticias)/);
        return [{ ...pl, count: n ? n[1]! : null }];
      }),
    );
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[92] flex items-end justify-center bg-[var(--scrim)]" role="dialog" aria-modal="true" aria-labelledby="sections-title" onClick={onClose}>
      <div
        className="modal-scroll max-h-[82dvh] w-full max-w-md rounded-t-sheet bg-paper-hi px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-[0_-14px_40px_rgba(0,0,0,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <i aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-[2px] bg-rule-2" />
        <div className="flex items-baseline justify-between border-b-[3px] border-rule-strong pb-2">
          <h2 id="sections-title" className="m-0 font-head text-[22px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
            Secciones
          </h2>
          <button type="button" onClick={onClose} className="min-h-10 px-2 font-head text-[14px] font-semibold text-muted">
            Cerrar
          </button>
        </div>
        <div className="mt-3 mb-2 flex flex-wrap gap-2">
          <Link href="/en-vivo" onClick={onClose} className="rounded-cap bg-ink px-3.5 py-1.5 font-head text-[13.5px] font-bold text-paper no-underline">
            ● En vivo
          </Link>
          <Link href="/buscar" onClick={onClose} className="rounded-cap border border-rule-2 px-3.5 py-1.5 font-head text-[13.5px] font-semibold text-ink no-underline">
            Buscar en archivo
          </Link>
          <Link href="/hemeroteca" onClick={onClose} className="rounded-cap border border-rule-2 px-3.5 py-1.5 font-head text-[13.5px] font-semibold text-ink no-underline">
            Hemeroteca
          </Link>
        </div>
        <ul className="sections-index m-0 list-none p-0">
          {found.map((pl) => (
            <li key={pl.id} className={pl.color ? `sec-${pl.color}` : ''}>
              <button type="button" onClick={() => onPick(pl.id)}>
                <span className="si-title">{pl.title}</span>
                <span className="si-note">{pl.note}</span>
                {pl.count ? <span className="si-count num">{pl.count}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

type TabId = 'portada' | 'secciones' | 'mercados' | 'buscar' | 'tu';

const TABS: Array<{ id: TabId; label: string; icon: string }> = [
  { id: 'portada', label: 'Portada', icon: 'M3 4h10M3 8h10M3 12h6' },
  { id: 'secciones', label: 'Secciones', icon: 'M2.5 3h4.5v4.5H2.5zM9 3h4.5v4.5H9zM2.5 9.5h4.5V14H2.5zM9 9.5h4.5V14H9z' },
  { id: 'mercados', label: 'Mercados', icon: 'M2 12l3.5-4 3 2.5L14 4' },
  { id: 'buscar', label: 'Buscar', icon: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9zM10.4 10.4L14 14' },
  { id: 'tu', label: 'Tú', icon: 'M8 2.7a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6zM2.8 14c.7-2.7 2.7-4.2 5.2-4.2s4.5 1.5 5.2 4.2' },
];

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function scrollToEl(el: Element | null) {
  if (!el) return;
  // Saltos largos (más de 3 pantallas) son instantáneos: un desplazamiento suave de 20 000 px tarda segundos.
  const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 3;
  el.scrollIntoView({ behavior: reduced() || far ? 'auto' : 'smooth', block: 'start' });
}

/**
 * Barra inferior de vidrio líquido para teléfonos (doc 08 §5.1): Portada · Secciones · Mercados ·
 * Buscar · Tú. La lente se desliza con un leve rebote, sigue al dedo si se arrastra sobre la barra,
 * y la barra se esconde al bajar y vuelve al subir. Solo existe bajo 861px.
 */
export function MobileSectionBar() {
  const { authenticated, requestPin, openPrefs } = useReaderSession();
  const [active, setActive] = useState<TabId>('portada');
  const [hidden, setHidden] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [sheet, setSheet] = useState(false);
  const lockUntil = useRef(0);
  const barRef = useRef<HTMLElement>(null);
  const lastIndex = useRef<number | null>(null);

  // Pestaña activa según lo que se ve (pausada 1.6 s después de un toque, para no pelear con el scroll suave).
  useEffect(() => {
    const targets: Array<[TabId, Element | null]> = [
      ['portada', document.getElementById('portada')],
      ['secciones', document.querySelector('.front-section')],
      ['mercados', document.getElementById('mercados')],
    ];
    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < lockUntil.current) return;
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const hit = visible && targets.find(([, el]) => el === visible.target);
        if (hit) setActive(hit[0]);
      },
      { rootMargin: '-40% 0px -50% 0px' },
    );
    targets.forEach(([, el]) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  // Se esconde al bajar (más de 24px acumulados) y vuelve al subir (más de 14px) o cerca del inicio.
  useEffect(() => {
    let last = window.scrollY;
    let acc = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - last;
      last = y;
      if (y < 120) {
        acc = 0;
        return setHidden(false);
      }
      acc = Math.sign(dy) === Math.sign(acc) ? acc + dy : dy;
      if (acc > 24) setHidden(true);
      else if (acc < -14) setHidden(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const go = (id: TabId) => {
    lockUntil.current = Date.now() + 1600;
    if (id !== 'buscar' && id !== 'tu' && id !== 'secciones') setActive(id);
    if (id === 'portada') scrollToEl(document.getElementById('portada'));
    if (id === 'secciones') setSheet(true);
    if (id === 'mercados') scrollToEl(document.getElementById('mercados'));
    if (id === 'buscar') {
      const input = document.querySelector<HTMLInputElement>('input[type="search"], nav input');
      window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      setTimeout(() => input?.focus(), reduced() ? 0 : 350);
    }
    if (id === 'tu') {
      if (authenticated) openPrefs();
      else requestPin('Con tu cuenta, la portada se arma con tus temas y aprende de lo que lees. Sin ella, la lees igual.');
    }
  };

  // Deslizar el dedo sobre la barra: la lente sigue al dedo y la pestaña se activa al soltar.
  const indexAt = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(TABS.length - 1, Math.floor(((clientX - r.left) / r.width) * TABS.length)));
  };
  const activeIndex = drag ?? TABS.findIndex((t) => t.id === active);

  const pick = (target: string) => {
    setSheet(false);
    lockUntil.current = Date.now() + 1600;
    setActive(target === 'portada' ? 'portada' : target === 'mercados' ? 'mercados' : 'secciones');
    // Se espera a que la hoja se cierre y se libere el bloqueo de desplazamiento.
    setTimeout(() => scrollToEl(document.getElementById(target)), 60);
  };

  return (
    <>
    <nav
      ref={barRef}
      aria-label="Navegación"
      className={`mobile-bar ${hidden ? 'is-hidden' : ''} ${drag !== null ? 'is-dragging' : ''}`}
      style={{ ['--active' as string]: activeIndex }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        lastIndex.current = indexAt(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' || lastIndex.current === null) return;
        const i = indexAt(e.clientX);
        if (i !== lastIndex.current) {
          if (drag === null) e.currentTarget.setPointerCapture(e.pointerId);
          lastIndex.current = i;
          setDrag(i);
          navigator.vibrate?.(6);
        }
      }}
      onPointerUp={() => {
        if (drag !== null) go(TABS[drag]!.id);
        setDrag(null);
        lastIndex.current = null;
      }}
      onPointerCancel={() => {
        setDrag(null);
        lastIndex.current = null;
      }}
    >
      {TABS.map((t) => (
        <button key={t.id} type="button" aria-current={active === t.id ? 'true' : undefined} onClick={() => drag === null && go(t.id)}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
    <SectionsSheet open={sheet} onClose={() => setSheet(false)} onPick={pick} />
    </>
  );
}
