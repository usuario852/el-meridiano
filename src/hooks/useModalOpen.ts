'use client';
import { useEffect } from 'react';

/**
 * Marca que hay un modal abierto (v1.3.1): bloquea el desplazamiento de la portada de atrás y
 * esconde la barra inferior de secciones. Con el fondo quieto, Safari en iPhone no mueve su barra
 * de direcciones y nada fijo en pantalla se desacomoda (el bug de la Calibración del Día 1).
 * Cuenta referencias: dos modales abiertos a la vez no se pisan al cerrarse.
 */
let openCount = 0;

export function useModalOpen(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    openCount += 1;
    if (openCount === 1) {
      root.style.setProperty('--scroll-lock-gap', `${window.innerWidth - root.clientWidth}px`);
      root.classList.add('modal-open');
    }
    return () => {
      openCount = Math.max(0, openCount - 1);
      if (openCount === 0) root.classList.remove('modal-open');
    };
  }, [active]);
}
