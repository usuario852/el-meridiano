'use client';
import type { DossierSemaform } from '@/types/meridiano';
import { DossierMedia } from '@/components/DossierMedia';
import { SourceLogoBar } from '@/components/SourceLogoBar';
import { TextWithPills } from '@/components/InlineTickerPill';
import { kicker } from '@/lib/labels';

/**
 * Tarjeta de dossier de la columna central (MD #2 §4.1): kicker, titular Fraunces (máx. 3 líneas),
 * foto 4:3 o Lámina Tipográfica, sumilla con Píldoras Vivas y fuentes originales.
 * El Drawer Semaform (Sprint 4) se conecta mediante `onOpen`.
 */
export function DossierCard({
  dossier,
  onOpen,
  focused = false,
  showMedia = true,
  isBlindSpot = false,
  formatEmphasis = false,
}: {
  dossier: DossierSemaform;
  onOpen?: (d: DossierSemaform) => void;
  focused?: boolean;
  showMedia?: boolean;
  isBlindSpot?: boolean;
  /** MD #4 §3.4: el formato de titular preferido solo modula la prominencia visual, nunca el orden. */
  formatEmphasis?: boolean;
}) {
  const interactive = Boolean(onOpen);
  return (
    <article
      data-testid="dossier-card"
      data-dossier-id={dossier.id}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? 'button' : undefined}
      aria-label={interactive ? `Abrir dossier: ${dossier.headlineEs}` : undefined}
      onClick={interactive ? () => onOpen!(dossier) : undefined}
      onKeyDown={interactive ? (e) => e.key === 'Enter' && onOpen!(dossier) : undefined}
      className={`dossier-card border-t border-rule py-4 outline-none ${interactive ? 'cursor-pointer' : ''} ${
        focused ? 'outline-2 outline-solid outline-offset-4 outline-navy' : ''
      }`}
    >
      {dossier.isIntradayUpdate && dossier.whatChangedTodayBanner ? (
        <p className="type-kicker mb-2 bg-amber px-1.5 py-0.5 text-paper">{dossier.whatChangedTodayBanner}</p>
      ) : null}
      <p className="type-kicker text-crimson">
        {isBlindSpot ? <span className="mr-2 bg-crimson px-1 text-paper">Punto ciego</span> : null}
        {kicker(dossier.category, dossier.geography)}
      </p>
      <h3 className={`type-dossier dossier-headline mt-1.5 line-clamp-3 text-ink ${formatEmphasis ? 'font-extrabold' : ''}`}>{dossier.headlineEs}</h3>
      {showMedia ? (
        <div className="mt-3">
          <DossierMedia dossier={dossier} aspect="4 / 3" />
        </div>
      ) : null}
      <p className="type-deck mt-3">
        <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />
      </p>
      <div className="mt-3">
        <SourceLogoBar sources={dossier.sourceMatrix} limit={3} />
      </div>
    </article>
  );
}
