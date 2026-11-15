'use client';
import { useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import { DossierMedia } from '@/components/DossierMedia';
import { SourceHoverPeek } from '@/components/SourceHoverPeek';
import { TextWithPills } from '@/components/InlineTickerPill';
import { overlineLabel, outletsOf, sourcesCountLabel } from '@/lib/labels';
import { keepFigureTogether } from '@/lib/format';

const MEGA_TABS = ['Minuto a minuto', 'Mercados y bancos', 'Voces', 'Contexto'] as const;

/** Centro de mando del Megadossier (MD #1 §2.2): pestañas internas de cambio instantáneo. */
function MegaDossierTabs({ dossier }: { dossier: DossierSemaform }) {
  const [tab, setTab] = useState<(typeof MEGA_TABS)[number]>(MEGA_TABS[0]);
  return (
    <section className="mt-5 border-t-[3px] border-sec pt-3" aria-label="Centro de mando de la crisis">
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {MEGA_TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`instant type-control rounded-cap border px-3 py-1 ${tab === t ? 'border-ink bg-ink text-paper' : 'border-rule-2 text-ink-2 hover:border-ink'}`}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-3 text-[16px] leading-[1.5]">
        {tab === MEGA_TABS[0] &&
          dossier.verifiedFactsParagraphsEs.map((p, i) => (
            <p key={i} className="mb-2">
              <TextWithPills text={p} pills={dossier.inlineTickers} />
            </p>
          ))}
        {tab === MEGA_TABS[1] &&
          (dossier.inlineTickers.length ? (
            <ul className="divide-y divide-rule">
              {dossier.inlineTickers.map((t) => (
                <li key={t.tickerSymbol} className="num flex justify-between gap-3 py-1.5">
                  <span>{t.mentionText}</span>
                  <span className="font-semibold">{t.priceFormatted}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Sin activos cotizados mencionados.</p>
          ))}
        {tab === MEGA_TABS[2] &&
          (dossier.quotes.length ? (
            dossier.quotes.map((q, i) => (
              <blockquote key={i} className="mb-3 font-head text-[18px] leading-[1.3]">
                <span className="text-sec">“</span>
                {q.quoteEs}
                <span className="text-sec">”</span>
                <footer className="mt-1 font-text text-[13.5px] text-muted">
                  {q.speakerName}, {q.speakerRole}
                </footer>
              </blockquote>
            ))
          ) : (
            <p className="text-muted">Sin citas textuales verificadas.</p>
          ))}
        {tab === MEGA_TABS[3] &&
          (dossier.historicalPrecedent ? (
            <p>
              <b className="font-head">{dossier.historicalPrecedent.eventTriggerName}.</b> {dossier.historicalPrecedent.observedOutcomeSummary}
            </p>
          ) : (
            <p className="text-muted">Sin precedente histórico verificado.</p>
          ))}
      </div>
    </section>
  );
}

/** Gran portada (MD #2 v1.2 §4.1): la historia #1 como página de diario. */
export function LeadHeroDossier({
  dossier,
  onOpen,
  focused = false,
}: {
  dossier: DossierSemaform;
  onOpen?: (d: DossierSemaform) => void;
  focused?: boolean;
}) {
  const outlets = outletsOf(dossier);
  const paragraphs = dossier.verifiedFactsParagraphsEs.slice(0, 2);
  const figures = dossier.keyFiguresGrid.slice(0, 3);
  const open = () => onOpen?.(dossier);
  const sources = [...new Map(dossier.sourceMatrix.map((s) => [s.outletName, s])).values()];

  return (
    <article
      data-testid="lead-hero-dossier"
      data-dossier-id={dossier.id}
      className={`lead sec-${dossier.category} ${focused ? 'is-focused' : ''}`}
    >
      {dossier.isIntradayUpdate && dossier.whatChangedTodayBanner ? (
        <div className="update">
          <b>Actualización {dossier.pulseHour}.</b>
          {dossier.whatChangedTodayBanner}
        </div>
      ) : null}
      <div className="sobrelinea">
        <span>{overlineLabel(dossier)}</span>
        <span className="src-n">{sourcesCountLabel(outlets.length)}</span>
      </div>
      <h2>
        <button type="button" onClick={open} className="dossier-headline">
          {dossier.headlineEs}
        </button>
      </h2>
      <p className="standfirst">
        <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />
      </p>
      <div className="byline">
        <span>
          Por <b>la redacción de El Meridiano</b>
        </span>
        {outlets.length ? <span>Con información de {outlets.join(', ')}</span> : null}
        <span>Lima, {dossier.isIntradayUpdate ? dossier.pulseHour : '06:45'}</span>
      </div>

      <DossierMedia dossier={dossier} variant="lead" />

      <div className="lead-cols" style={figures.length ? undefined : { gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <div>
          {paragraphs.length ? (
            <div className="lead-text">
              {paragraphs.map((p, i) => (
                <p key={i}>
                  <TextWithPills text={p} pills={dossier.inlineTickers} />
                </p>
              ))}
            </div>
          ) : null}
          {onOpen ? (
            <button type="button" className="more" onClick={open}>
              {dossier.counterweightType === 'STEELMAN_DEBATE' ? 'Leer el dossier completo, con las dos posturas →' : 'Leer el dossier completo →'}
            </button>
          ) : null}
        </div>
        {figures.length ? (
          <aside className="figbox" aria-label="Las cifras">
            <h4>Las cifras</h4>
            {figures.map((f) => (
              <div key={f.label}>
                <span className="v">{keepFigureTogether(f.value)}</span>
                <span className="l">
                  {f.label}
                  {f.deltaOrContext ? `, ${f.deltaOrContext}` : ''}
                </span>
              </div>
            ))}
          </aside>
        ) : null}
      </div>

      {sources.length ? (
        <div className="srcline">
          <span>Así lo contaron:</span>
          {sources.map((s, i) => (
            <span key={s.url} className="inline-flex items-baseline gap-1.5">
              {i ? <span aria-hidden="true">·</span> : null}
              <SourceHoverPeek source={s} className="font-semibold text-ink underline decoration-rule-2 underline-offset-[3px] hover:decoration-ink">
                {s.outletName.replace(/\s*\(.*\)$/, '')}
              </SourceHoverPeek>
            </span>
          ))}
        </div>
      ) : null}

      {dossier.isMegaDossierCrisis ? <MegaDossierTabs dossier={dossier} /> : null}
    </article>
  );
}
