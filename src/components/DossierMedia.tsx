'use client';
import { useEffect, useRef, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';

type Highlight = { bigNumberOrQuote: string; subLabel: string };

/**
 * Lámina tipográfica: cifra maestra, o si no hay, la cita más contundente. Nunca repite el titular
 * (que ya está justo encima): sin cifra ni cita, no hay lámina.
 */
function pickHighlight(dossier: DossierSemaform): Highlight | null {
  const fromAsset = dossier.mediaAsset.fallbackHighlightMetric;
  if (fromAsset && fromAsset.bigNumberOrQuote && fromAsset.bigNumberOrQuote !== dossier.headlineEs) return fromAsset;
  const figure = dossier.keyFiguresGrid[0];
  if (figure) return { bigNumberOrQuote: figure.value, subLabel: figure.label };
  const quote = dossier.quotes[0];
  if (quote) return { bigNumberOrQuote: `“${quote.quoteEs}”`, subLabel: `${quote.speakerName}, ${quote.speakerRole}` };
  return null;
}

function TypographicPlate({ highlight, aspect }: { highlight: Highlight; aspect: string }) {
  const isQuote = highlight.bigNumberOrQuote.startsWith('“');
  const longQuote = isQuote && highlight.bigNumberOrQuote.length > 90;
  return (
    <div
      className="flex w-full flex-col justify-center overflow-hidden border-t-2 border-ink bg-surface px-5 py-6"
      style={{ aspectRatio: aspect }}
      role="img"
      aria-label={`${highlight.bigNumberOrQuote} ${highlight.subLabel}`}
    >
      <p
        className={
          isQuote
            ? `font-[family-name:var(--font-display)] leading-[1.15] italic text-ink [text-wrap:balance] ${longQuote ? 'line-clamp-4 text-[24px]' : 'line-clamp-4 text-[32px]'}`
            : 'tabular text-[clamp(26px,8vw,36px)] leading-none font-bold [overflow-wrap:break-word] text-ink'
        }
      >
        {highlight.bigNumberOrQuote}
      </p>
      {highlight.subLabel ? <p className="type-kicker mt-3 line-clamp-2 text-ink-secondary">{highlight.subLabel}</p> : null}
    </div>
  );
}

/**
 * Activo visual de un dossier: foto periodística real a todo color o, si no hay foto verificada o la
 * imagen falla al cargar, la Lámina Tipográfica estilo The Economist (MD #2 §5).
 * Nunca un ícono roto, un cuadro gris vacío ni una foto de stock.
 */
export function DossierMedia({ dossier, aspect }: { dossier: DossierSemaform; aspect: '16 / 9' | '4 / 3' }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const media = dossier.mediaAsset;

  // Una imagen que falla ANTES de la hidratación no dispara el onError de React: se revisa al montar.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, [media.imageUrl]);

  if (media.assetType === 'REAL_PRESS_PHOTO' && media.imageUrl && !failed) {
    return (
      <figure className="m-0">
        <div className="w-full overflow-hidden bg-surface" style={{ aspectRatio: aspect }}>
          <img
            ref={imgRef}
            src={media.imageUrl}
            alt={media.captionEs}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
            style={{ filter: 'contrast(1.03) saturate(0.95)' }}
          />
        </div>
        <figcaption className="type-meta mt-1.5">{media.photoCreditAgency}</figcaption>
      </figure>
    );
  }

  const highlight = pickHighlight(dossier);
  return highlight ? <TypographicPlate highlight={highlight} aspect={aspect} /> : null;
}
