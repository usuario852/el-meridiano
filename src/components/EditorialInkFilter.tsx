/**
 * Filtro global de grabado en tinta (WSJ Hedcut) — MD #3 §1.
 * Se inyecta una sola vez desde `layout.tsx`. Los retratos de voceros lo aplican con
 * `style={{ filter: 'url(#wsj-hedcut-ink) contrast(1.15)' }}`.
 *
 * Se oculta con tamaño 0 y posición absoluta en lugar de `display: none`, porque Firefox
 * no resuelve filtros definidos dentro de un `<svg>` con `display: none`.
 */
export function EditorialInkFilter() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
    >
      <defs>
        <filter id="wsj-hedcut-ink" colorInterpolationFilters="sRGB">
          {/* 1. Convierte a escala de grises de alto contraste */}
          <feColorMatrix
            type="matrix"
            values="0.33 0.33 0.33 0 0
                    0.33 0.33 0.33 0 0
                    0.33 0.33 0.33 0 0
                    0    0    0    1 0"
            result="gray"
          />
          <feComponentTransfer in="gray" result="highContrast">
            <feFuncR type="linear" slope="1.65" intercept="-0.28" />
            <feFuncG type="linear" slope="1.65" intercept="-0.28" />
            <feFuncB type="linear" slope="1.65" intercept="-0.28" />
          </feComponentTransfer>
          {/* 2. Mapea el negro a Tinta (#1A1917) y el blanco al Papel (#F4F0E7) · ERRATA v1.2 */}
          <feComponentTransfer in="highContrast">
            <feFuncR type="table" tableValues="0.102 0.957" />
            <feFuncG type="table" tableValues="0.098 0.941" />
            <feFuncB type="table" tableValues="0.090 0.906" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
