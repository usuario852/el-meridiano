'use client';
import { useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';

/**
 * Activo visual de un dossier: foto periodística real a todo color o, si no hay foto verificada o la
 * imagen falla al cargar (onError), la Lámina Tipográfica estilo The Economist (MD #2 §5).
 * Nunca un ícono roto, un cuadro gris vacío ni una foto de stock.
 */
export function DossierMedia({ dossier, aspect }: { dossier: DossierSemaform; aspect: '16 / 9' | '4 / 3' }) {
  const [failed, setFailed] = useState(false);
  const media = dossier.mediaAsset;

  if (media.assetType === 'REAL_PRESS_PHOTO' && media.imageUrl && !failed) {
    return (
      <figure className="m-0">
        <div className="w-full overflow-hidden bg-surface" style={{ aspectRatio: aspect }}>
          <img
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

  const highlight = media.fallbackHighlightMetric ?? {
    bigNumberOrQuote: dossier.keyFiguresGrid[0]?.value ?? dossier.headlineEs,
    subLabel: dossier.keyFiguresGrid[0]?.label ?? '',
  };
  const isQuote = highlight.bigNumberOrQuote.startsWith('“');
  return (
    <div
      className="flex w-full flex-col justify-center border-t-2 border-ink bg-surface px-5 py-6"
      style={{ aspectRatio: aspect }}
      role="img"
      aria-label={`${highlight.bigNumberOrQuote} ${highlight.subLabel}`}
    >
      <p
        className={
          isQuote
            ? 'font-[family-name:var(--font-display)] text-[32px] leading-[1.12] italic text-ink [text-wrap:balance]'
            : 'tabular text-[36px] leading-none font-bold text-ink'
        }
      >
        {highlight.bigNumberOrQuote}
      </p>
      {highlight.subLabel ? <p className="type-kicker mt-3 text-ink-secondary">{highlight.subLabel}</p> : null}
    </div>
  );
}
