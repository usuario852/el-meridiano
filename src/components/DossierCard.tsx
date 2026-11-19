'use client';
import type { DossierSemaform } from '@/types/meridiano';
import { DossierMedia, hasVisual } from '@/components/DossierMedia';
import { TextWithPills } from '@/components/InlineTickerPill';
import { overlineLabel, outletsOf, sourcesCountLabel, storyKicker } from '@/lib/labels';
import { keepFigureTogether } from '@/lib/format';
import { StoryTime } from '@/components/StoryByline';

/**
 * Historia de la columna central (MD #2 v1.2 §4.1): sobrelínea, kicker de color con barra,
 * titular Franklin, bajada con Píldoras Vivas y pie («Incluye las dos posturas» / «✓ Leído»).
 * La primera historia y la última sin pareja van anchas, con la imagen a la izquierda.
 */
export function DossierCard({
  dossier,
  onOpen,
  focused = false,
  isBlindSpot = false,
  formatEmphasis = false,
  wide = false,
  read = false,
}: {
  dossier: DossierSemaform;
  onOpen?: (d: DossierSemaform) => void;
  focused?: boolean;
  isBlindSpot?: boolean;
  /** MD #4 §3.4: el formato de titular preferido solo modula la prominencia visual, nunca el orden. */
  formatEmphasis?: boolean;
  wide?: boolean;
  read?: boolean;
}) {
  const art = hasVisual(dossier, 'card');
  const figure = dossier.keyFiguresGrid[0];
  const outlets = outletsOf(dossier);
  const classes = [
    'card',
    `sec-${dossier.category}`,
    wide ? 'wide' : '',
    wide && art ? 'has-art' : '',
    focused ? 'is-focused' : '',
    read ? 'read' : '',
    formatEmphasis ? 'emph' : '',
    onOpen ? 'cursor-pointer' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article data-testid="dossier-card" data-dossier-id={dossier.id} className={classes} onClick={onOpen ? () => onOpen(dossier) : undefined}>
      {art ? <DossierMedia dossier={dossier} variant="card" /> : null}
      <div className="min-w-0">
        {dossier.isIntradayUpdate && dossier.whatChangedTodayBanner ? (
          <div className="update">
            <b>{dossier.pulseHour}.</b>
            {dossier.whatChangedTodayBanner}
          </div>
        ) : null}
        <div className="sobrelinea">
          {isBlindSpot ? <span className="blindtag">Punto ciego</span> : null}
          <span>{overlineLabel(dossier)}</span>
          <span className="src-n">{sourcesCountLabel(outlets.length)}</span>
          <StoryTime dossier={dossier} className="card-time" />
        </div>
        <h3>
          {/* El clic sube hasta el <article>; el botón da el foco y el Enter de teclado. */}
          <button type="button" className="dossier-headline" aria-label={`Abrir dossier: ${dossier.headlineEs}`}>
            <span className="kick">{storyKicker(dossier)}</span> {dossier.headlineEs}
          </button>
        </h3>
        <p className="deck">
          <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />
        </p>
        {!art && dossier.headlineFormat === 'DATA_DRIVEN' && figure ? (
          <div className="qfig">
            <b>{keepFigureTogether(figure.value)}</b>
            <span>
              {figure.label}
              {figure.deltaOrContext ? `, ${figure.deltaOrContext}` : ''}
            </span>
          </div>
        ) : null}
        <div className="foot-l">
          <span>{dossier.counterweightType === 'STEELMAN_DEBATE' ? 'Incluye las dos posturas' : 'Datos verificados'}</span>
          <span className="readmark">✓ Leído</span>
        </div>
      </div>
    </article>
  );
}
