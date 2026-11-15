'use client';
import { useEffect, useRef } from 'react';

/**
 * Acciones iniciadas por teclado: sin animación (MD #2 §6.1 y review-animations). Activa durante
 * 500 ms un modo que deja en 0 ms las animaciones del Drawer (ver globals.css).
 */
export function suppressMotionBriefly(): void {
  document.documentElement.dataset.instantMotion = '';
  window.setTimeout(() => delete document.documentElement.dataset.instantMotion, 500);
}

/**
 * Navegación estilo terminal Bloomberg (MD #3 §6), todo en 0 ms:
 *  J / K → siguiente / anterior dossier · Enter → abre el Drawer del enfocado
 *  L → (Drawer abierto) alterna ES ⇄ EN · Esc → cierra Drawer, quiosco o consola IA
 *  ⌘K / Ctrl+K / "/" → consola global de la IA
 * (Las teclas 1–4 de temporalidad las atiende CausalMarketChart.)
 */
export interface KeyboardNavigationOptions {
  dossierIds: string[];
  focusedId: string | null;
  setFocusedId: (id: string) => void;
  onOpen: (id: string) => void;
  drawerOpen: boolean;
  onToggleLanguage: () => void;
  onEscape: () => void;
  onCommandK: () => void;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)));
}

export function useKeyboardNavigation(options: KeyboardNavigationOptions): void {
  const ref = useRef(options);
  ref.current = options;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const o = ref.current;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        o.onCommandK();
        return;
      }
      if (e.key === 'Escape') {
        suppressMotionBriefly();
        o.onEscape();
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        o.onCommandK();
        return;
      }
      if (o.drawerOpen) {
        if (e.key.toLowerCase() === 'l') o.onToggleLanguage();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        if (!o.dossierIds.length) return;
        const index = o.focusedId ? o.dossierIds.indexOf(o.focusedId) : -1;
        const next = key === 'j' ? Math.min(o.dossierIds.length - 1, index + 1) : Math.max(0, index - 1);
        const id = o.dossierIds[next]!;
        o.setFocusedId(id);
        document.querySelector(`[data-dossier-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
        e.preventDefault();
      } else if (e.key === 'Enter') {
        // Solo desde el cuerpo de la página o desde una tarjeta: Enter en un botón o enlace conserva su acción.
        const target = e.target as HTMLElement | null;
        const cardId = target?.dataset.dossierId;
        if (target !== document.body && !cardId) return;
        const id = cardId ?? o.focusedId;
        if (!id) return;
        suppressMotionBriefly();
        o.onOpen(id);
        e.preventDefault();
        e.stopPropagation(); // evita que el onKeyDown de la tarjeta abra el Drawer por segunda vez
      }
    };
    // Fase de captura en window: corre antes que el manejador de Esc de vaul/Radix (document), así el
    // modo instantáneo ya está activo cuando el Drawer empieza a cerrarse.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
