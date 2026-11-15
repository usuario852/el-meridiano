/**
 * "Calentamiento" de popovers (MD #2 §6.3 y review-animations: instant tooltips after the first).
 * Si el lector pasa de un enlace o píldora al vecino justo después de cerrar el anterior, el siguiente
 * abre en 0 ms y sin retardo: el usuario ya está explorando, esperar 120 ms + 150 ms sería fricción.
 */
const WARM_WINDOW_MS = 400;
let lastClosedAt = 0;

export function notePeekClosed(): void {
  lastClosedAt = performance.now();
}

export function isPeekWarm(): boolean {
  return performance.now() - lastClosedAt < WARM_WINDOW_MS;
}
