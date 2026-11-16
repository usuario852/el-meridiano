'use client';
import { useEffect, useState } from 'react';

const ITEMS = [
  { id: 'portada', label: 'Portada', icon: 'M3 4h10M3 8h10M3 12h6' },
  { id: 'mercados', label: 'Mercados', icon: 'M2 12l3.5-4 3 2.5L14 4' },
  { id: 'deportes', label: 'Deportes', icon: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 0v12M2 8h12' },
  { id: 'cultura', label: 'Cultura', icon: 'M3 13V5l5-3 5 3v8M6 13V9h4v4' },
  { id: 'quiosco', label: 'Quiosco', icon: 'M3 2h7l3 3v9H3zM10 2v3h3' },
] as const;

/**
 * Barra inferior de secciones para teléfonos (v1.3): la portada mide más de 10 000 px en móvil;
 * esto da saltos de un toque, como una app de noticias. Solo existe bajo 861px.
 */
export function MobileSectionBar() {
  const [active, setActive] = useState<string>('portada');

  useEffect(() => {
    const sections = ITEMS.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => Boolean(el));
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: '-35% 0px -55% 0px' },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  return (
    <nav aria-label="Ir a una sección" className="mobile-bar" style={{ ["--active" as string]: Math.max(0, ITEMS.findIndex((i) => i.id === active)) }}>
      {ITEMS.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          aria-current={active === item.id ? 'true' : undefined}
          onClick={(e) => {
            const el = document.getElementById(item.id);
            if (!el) return;
            e.preventDefault();
            el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            setActive(item.id);
          }}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={item.icon} />
          </svg>
          <span>{item.label}</span>
        </a>
      ))}
    </nav>
  );
}
