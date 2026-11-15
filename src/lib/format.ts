/** Formato numérico editorial: todo número va en Geist Mono tabular (MD #2 §3.2). */

export function fmtNumber(value: number, decimals = 2): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function fmtSignedPercent(value: number, decimals = 2): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : '±'}${fmtNumber(Math.abs(value), decimals)}%`;
}

export function changeArrow(value: number): '▲' | '▼' | '■' {
  return value > 0 ? '▲' : value < 0 ? '▼' : '■';
}

/** Clase de color bursátil (verde/rojo secos, nunca neón). */
export function changeTone(value: number): string {
  return value > 0 ? 'text-up' : value < 0 ? 'text-down' : 'text-ink-muted';
}

export function decimalsFor(value: number): number {
  return Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 10 ? 2 : 3;
}

export function fmtPrice(value: number, unit: string): string {
  const n = fmtNumber(value, decimalsFor(value));
  switch (unit) {
    case 'S/':
      return `S/ ${n}`;
    case 'pts':
      return n;
    case '%':
      return `${fmtNumber(value, 2)}%`;
    case 'USD':
      return `$${n}`;
    default:
      return `$${n}${unit.startsWith('USD/') ? unit.slice(3) : unit.startsWith('USc/') ? '¢' + unit.slice(3) : ''}`;
  }
}

/**
 * Cifra clave legible en cualquier ancho: la moneda queda pegada al número (espacio no separable) y
 * el resto puede pasar a la línea siguiente ("S/ 31,250" + "millones"), nunca "S/" + "31,250".
 */
export function keepFigureTogether(value: string): string {
  return value.replace(/(S\/|US\$|\$|€)\s+(?=[\d−-])/g, '$1\u00a0');
}
