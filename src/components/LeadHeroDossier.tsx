'use client';
import { useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import { DossierMedia } from '@/components/DossierMedia';
import { SourceLogoBar } from '@/components/SourceLogoBar';
import { TextWithPills } from '@/components/InlineTickerPill';
import { kicker, sourcesLabel } from '@/lib/labels';
import { keepFigureTogether } from '@/lib/format';

const MEGA_TABS = ['1. Hechos Minuto a Minuto', '2. Reacción de Mercados/Bancos', '3. Voces y Citas', '4. Contexto Histórico'] as const;

/** Centro de Mando del Megadossier (MD #1 §2.2): pestañas internas de cambio instantáneo. */
function MegaDossierTabs({ dossier }: { dossier: DossierSemaform }) {
  const [tab, setTab] = useState<(typeof MEGA_TABS)[number]>(MEGA_TABS[0]);
  return (
    <section className="mt-5 border-t-2 border-rule-heavy" aria-label="Centro de mando del Megadossier">
      <div role="tablist" className="flex flex-wrap border-b border-rule">
        {MEGA_TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={(e) => {
              e.stopPropagation();
              setTab(t);
            }}
            className={`instant type-kicker px-3 py-2 ${tab === t ? 'bg-ink text-paper' : 'text-ink-secondary hover:bg-surface-hover'}`}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-3">
        {tab === MEGA_TABS[0] &&
          dossier.verifiedFactsParagraphsEs.map((p, i) => (
            <p key={i} className="type-deck mb-2 text-ink">
              <TextWithPills text={p} pills={dossier.inlineTickers} />
            </p>
          ))}
        {tab === MEGA_TABS[1] &&
          (dossier.inlineTickers.length ? (
            <ul className="divide-y divide-rule">
              {dossier.inlineTickers.map((t) => (
                <li key={t.tickerSymbol} className="type-data flex justify-between py-1.5">
                  <span>{t.tickerSymbol}</span>
                  <span>{t.priceFormatted}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="type-meta">Sin activos cotizados mencionados.</p>
          ))}
        {tab === MEGA_TABS[2] &&
          (dossier.quotes.length ? (
            dossier.quotes.map((q, i) => (
              <blockquote key={i} className="type-quote mb-3">
                “{q.quoteEs}”<footer className="type-kicker mt-1 not-italic text-ink-secondary">— {q.speakerName}, {q.speakerRole}</footer>
              </blockquote>
            ))
          ) : (
            <p className="type-meta">Sin citas textuales verificadas.</p>
          ))}
        {tab === MEGA_TABS[3] &&
          (dossier.historicalPrecedent ? (
            <p className="type-deck text-ink">
              <strong className="type-kicker block text-ink">{dossier.historicalPrecedent.eventTriggerName}</strong>
              {dossier.historicalPrecedent.observedOutcomeSummary}
            </p>
          ) : (
            <p className="type-meta">Sin precedente histórico verificado.</p>
          ))}
      </div>
    </section>
  );
}

/** Gran Portada Above-the-Fold: Dossier #1 (MD #2 §4.1, Nivel 2). */
export function LeadHeroDossier({ dossier, onOpen }: { dossier: DossierSemaform; onOpen?: (d: DossierSemaform) => void }) {
  const outlets = new Set(dossier.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size;
  return (
    <article
      data-testid="lead-hero-dossier"
      data-dossier-id={dossier.id}
      className="dossier-card border-t-[3px] border-crimson pt-3"
      style={{ borderRadius: 0 }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="type-kicker text-crimson">{kicker(dossier.category, dossier.geography)}</span>
        <span className="type-kicker text-navy">{sourcesLabel(outlets)}</span>
        {dossier.isIntradayUpdate && dossier.whatChangedTodayBanner ? (
          <span className="type-kicker bg-amber px-1.5 py-0.5 text-paper">
            Actualización {dossier.pulseHour}: qué cambió hoy
          </span>
        ) : null}
      </div>

      <h2 className="type-hero dossier-headline mt-3 text-ink">{dossier.headlineEs}</h2>

      <div className="mt-4">
        <DossierMedia dossier={dossier} aspect="16 / 9" />
      </div>

      {dossier.keyFiguresGrid.length ? (
        <dl className="mt-4 grid grid-cols-1 divide-y divide-rule border-y border-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {dossier.keyFiguresGrid.slice(0, 3).map((k) => (
            <div key={k.label} className="py-2.5 sm:px-3 sm:first:pl-0">
              <dt className="type-kicker text-ink-muted">{k.label}</dt>
              <dd className="tabular mt-1 text-[18px] font-bold text-ink">{keepFigureTogether(k.value)}</dd>
              <dd className="type-meta mt-0.5">{k.deltaOrContext}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <p className="mt-4 font-[family-name:var(--font-serif)] text-[16px] leading-[1.5] text-ink-secondary [text-wrap:pretty]">
        <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SourceLogoBar sources={dossier.sourceMatrix} />
        {onOpen ? (
          <button
            type="button"
            onClick={() => onOpen(dossier)}
            className="pressable-editorial type-kicker border border-ink bg-ink px-3 py-2 text-paper"
          >
            Leer Dossier Semaform y Contrapeso Steelman (↵)
          </button>
        ) : null}
      </div>

      {dossier.isMegaDossierCrisis ? <MegaDossierTabs dossier={dossier} /> : null}
    </article>
  );
}
