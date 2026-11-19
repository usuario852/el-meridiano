'use client';
import { useEffect, useRef, useState } from 'react';
import { useReaderSession } from '@/components/ReaderSession';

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
  el?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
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
    if (id !== 'buscar' && id !== 'tu') setActive(id);
    if (id === 'portada') scrollToEl(document.getElementById('portada'));
    if (id === 'secciones') scrollToEl(document.querySelector('.front-section') ?? document.getElementById('portada'));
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

  return (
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
  );
}
