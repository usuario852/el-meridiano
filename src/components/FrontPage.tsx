'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import type { EditionRow } from '@/lib/edition-mapping';
import { arrangeFrontPage } from '@/lib/algorithm-engine';
import { TerminalProvider } from '@/components/TerminalContext';
import { MastheadAndTicker, type FrontFilters } from '@/components/MastheadAndTicker';
import { LeadHeroDossier } from '@/components/LeadHeroDossier';
import { DossierCard } from '@/components/DossierCard';
import { CausalMarketChart } from '@/components/CausalMarketChart';
import { PeruvianBigFourBanksTable } from '@/components/PeruvianBigFourBanksTable';
import { MarketAssetsTable } from '@/components/MarketAssetsTable';
import { CurrencyCalculator } from '@/components/CurrencyCalculator';
import { PrintKioskModal } from '@/components/PrintKioskModal';
import { DailyAgendaTimeline } from '@/components/DailyAgendaTimeline';
import { SportsAndEsportsHub } from '@/components/SportsAndEsportsHub';
import { LimaCultureAgenda } from '@/components/LimaCultureAgenda';
import { DossierSemaformDrawer, type LangMode } from '@/components/DossierSemaformDrawer';
import { AskAiConsole, type ConsoleMode } from '@/components/AskAiConsole';
import { CognitiveMirrorPanel } from '@/components/CognitiveMirrorPanel';
import { DayOneCalibrationModal } from '@/components/DayOneCalibrationModal';
import { PinDialog, ReaderSessionProvider, useReaderSession } from '@/components/ReaderSession';
import { useEditorialTelemetry } from '@/hooks/useEditorialTelemetry';
import { useKeyboardNavigation } from '@/hooks/useKeyboardNavigation';

const MAIN_DOSSIERS = 12;

interface FrontPageProps {
  edition: EditionRow;
  dossiers: DossierSemaform[];
  notice?: string;
  /** Número de edición (ediciones publicadas hasta esta fecha); se omite si no se conoce. */
  editionNumber?: number;
}

function matchesFilters(d: DossierSemaform, f: FrontFilters): boolean {
  if (f.geo === 'PERU' && d.geography === 'MUNDO') return false;
  if (f.geo === 'MUNDO' && d.geography === 'PERU') return false;
  if (f.category && d.category !== f.category) return false;
  if (f.thread && d.macroThreadSlug !== f.thread) return false;
  if (f.timeMode === 'PULSO' && !d.isIntradayUpdate) return false;
  const q = f.query.trim().toLowerCase();
  if (q && ![d.headlineEs, d.deckSummaryEs, ...d.tags].join(' ').toLowerCase().includes(q)) return false;
  return true;
}

function markRead(editionDate: string, id: string) {
  try {
    const key = `meridiano:leidos:${editionDate}`;
    const ids = new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]);
    ids.add(id);
    localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Sin almacenamiento local: la barra Finishable no avanza, la lectura sigue.
  }
  window.dispatchEvent(new Event('meridiano:leido'));
}

function FrontPageInner({ edition, dossiers, notice, editionNumber }: FrontPageProps) {
  const { profile } = useReaderSession();
  const [filters, setFilters] = useState<FrontFilters>({ geo: 'TODO', category: null, thread: null, query: '', timeMode: 'EDICION' });
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [consoleState, setConsoleState] = useState<{ open: boolean; mode: ConsoleMode }>({ open: false, mode: 'GLOBAL_HEMEROTECA' });

  // Eje 1: cuotas de elasticidad → Layout_Score (60% magnitud + 40% afinidad). Coordenadas: peso 0.
  const tagScores = useMemo(() => new Map(Object.entries(profile?.tagScores ?? {})), [profile]);
  const arranged = useMemo(() => {
    const filtered = dossiers.filter((d) => matchesFilters(d, filters));
    const list = arrangeFrontPage(filtered, tagScores, edition.elasticity_mode);
    return filters.timeMode === 'PULSO' ? [...list].sort((a, b) => b.dossier.pulseHour.localeCompare(a.dossier.pulseHour)) : list;
  }, [dossiers, filters, tagScores, edition.elasticity_mode]);
  // Prominencia de formato: el formato con mayor peso (si ya se diferenció, ≥ 0.40) resalta su titular.
  const preferredFormat = useMemo(() => {
    const weights = Object.entries(profile?.formatWeights ?? {}).sort((a, b) => b[1] - a[1]);
    return weights[0] && weights[0][1] >= 0.4 ? weights[0][0] : null;
  }, [profile]);
  const lead = arranged[0];
  const rest = arranged.slice(1);
  const markets = edition.markets_snapshot;

  const telemetry = useEditorialTelemetry(active);
  const { registerCardInViewport, registerCardLeftViewport, registerCardClick, thesisRef, markTranslationToggled } = telemetry;
  const thesisRefA = useMemo(() => thesisRef('A'), [thesisRef]);
  const thesisRefB = useMemo(() => thesisRef('B'), [thesisRef]);

  // Exposición de tarjetas: ≥ 50% visible (IntersectionObserver, MD #4 §2.1).
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.dossierId;
          if (!id) continue;
          if (entry.isIntersecting) registerCardInViewport(id);
          else registerCardLeftViewport(id);
        }
      },
      { threshold: 0.5 },
    );
    document.querySelectorAll<HTMLElement>('main [data-dossier-id]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [arranged, registerCardInViewport, registerCardLeftViewport]);

  const openDossier = useCallback(
    (d: DossierSemaform) => {
      registerCardClick(d.id);
      setLang('ES');
      setFocusedId(d.id);
      setActive(d);
      markRead(edition.edition_date, d.id);
    },
    [registerCardClick, edition.edition_date],
  );
  const toggleLang = useCallback(() => {
    setLang((l) => (l === 'ES' ? 'EN' : 'ES'));
    markTranslationToggled();
  }, [markTranslationToggled]);

  useKeyboardNavigation({
    dossierIds: arranged.map((a) => a.dossier.id),
    focusedId,
    setFocusedId,
    onOpen: (id) => {
      const d = dossiers.find((x) => x.id === id);
      if (d) openDossier(d);
    },
    drawerOpen: Boolean(active),
    onToggleLanguage: toggleLang,
    onEscape: () => {
      if (consoleState.open) setConsoleState((s) => ({ ...s, open: false }));
      else setActive(null);
    },
    onCommandK: () => setConsoleState({ open: true, mode: 'GLOBAL_HEMEROTECA' }),
  });

  return (
    <>
      <MastheadAndTicker
        editionDate={edition.edition_date}
        editionNumber={editionNumber}
        elasticityMode={edition.elasticity_mode}
        weather={edition.lima_weather}
        markets={markets}
        filters={filters}
        onFilters={setFilters}
        mainDossierCount={Math.min(MAIN_DOSSIERS, dossiers.length)}
        intradayCount={dossiers.filter((d) => d.isIntradayUpdate).length}
        outletCount={new Set(dossiers.flatMap((d) => d.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, '')))).size}
        onOpenConsole={(mode) => setConsoleState({ open: true, mode })}
      />

      <main className="meridiano-shell">
        {notice ? <p className="type-kicker border-b border-rule bg-amber px-3 py-1.5 [overflow-wrap:anywhere] text-paper">{notice}</p> : null}

        <div className="flex flex-col lg:grid lg:grid-cols-12">
          {/* Columna central dominante (4–9) */}
          <section aria-label="Dossiers del día" className="order-1 py-4 lg:order-2 lg:col-span-6 lg:px-5">
            {lead ? (
              <>
                <div className={focusedId === lead.dossier.id ? 'outline-2 outline-solid outline-offset-4 outline-navy' : ''}>
                  <LeadHeroDossier dossier={lead.dossier} onOpen={openDossier} />
                </div>
                {rest.length ? (
                  <div className="mt-6 grid grid-cols-1 gap-x-5 md:grid-cols-2 md:divide-x md:divide-rule">
                    {rest.slice(0, 2).map((a) => (
                      <div key={a.dossier.id} className="md:[&+div]:pl-5">
                        <DossierCard dossier={a.dossier} onOpen={openDossier} focused={focusedId === a.dossier.id} isBlindSpot={a.isBlindSpot} formatEmphasis={a.dossier.headlineFormat === preferredFormat} />
                      </div>
                    ))}
                  </div>
                ) : null}
                {rest.slice(2).map((a) => (
                  <DossierCard key={a.dossier.id} dossier={a.dossier} onOpen={openDossier} focused={focusedId === a.dossier.id} isBlindSpot={a.isBlindSpot} formatEmphasis={a.dossier.headlineFormat === preferredFormat} />
                ))}
                <p className="type-meta mt-4 border-t border-rule pt-2 text-[10.5px]">J / K para moverte · Enter abre · L alterna ES ⇄ EN · Esc cierra · ⌘K pregunta a la IA</p>
              </>
            ) : (
              <div className="border-t-[3px] border-crimson pt-3">
                <p className="type-kicker text-crimson">{dossiers.length ? 'Sin coincidencias' : 'Síntesis editorial pendiente'}</p>
                <p className="type-dossier mt-2 text-ink">
                  {dossiers.length ? 'Ningún dossier de hoy coincide con los filtros activos.' : 'Esta edición aún no tiene dossiers sintetizados.'}
                </p>
                <p className="type-deck mt-2">
                  {dossiers.length
                    ? 'Quita filtros de geografía, categoría, hilo o búsqueda para ver la portada completa.'
                    : 'Los mercados, los 4 bancos, el deporte y la cultura de abajo son datos reales de la ingesta. Los dossiers se generan con la síntesis de la Edición Maestra.'}
                </p>
              </div>
            )}
          </section>

          {/* Columna derecha (10–12): Terminal Financiera y Espejo Cognitivo */}
          <aside aria-label="Terminal financiera" className="order-2 space-y-4 border-t border-rule py-4 lg:order-3 lg:col-span-3 lg:border-t-0 lg:border-l lg:pl-4">
            <CausalMarketChart markets={markets} />
            <PeruvianBigFourBanksTable banks={markets.peruvianBigFourBanks} />
            <MarketAssetsTable assets={markets.assets} />
            <CurrencyCalculator markets={markets} />
            <CognitiveMirrorPanel />
          </aside>

          {/* Columna izquierda (1–3): Quiosco, Agenda, Deportes y Cultura */}
          <aside aria-label="Quiosco, agenda, deportes y cultura" className="order-3 space-y-5 border-t border-rule py-4 lg:order-1 lg:col-span-3 lg:border-t-0 lg:border-r lg:pr-4">
            <PrintKioskModal covers={edition.kiosk_covers} />
            <DailyAgendaTimeline agenda={edition.daily_agenda} />
            <SportsAndEsportsHub hub={edition.sports_hub} />
            <LimaCultureAgenda events={edition.culture_lima} />
          </aside>
        </div>

        <footer className="type-meta border-t-2 border-rule-heavy py-4 text-[10.5px]">
          Datos: BCRP, FRED, BVL, NYSE vía Yahoo Finance, SBS, ESPN, Jolpica F1, Kiosko.net, Teleticket, MALI y Open-Meteo
          {dossiers.length ? ` · Prensa: ${new Set(dossiers.flatMap((d) => d.sourceMatrix.map((s) => s.outletName))).size} medios` : ''}. Última actualización:{' '}
          {edition.updated_at.slice(0, 16).replace('T', ' ')} UTC.
        </footer>
      </main>

      <DossierSemaformDrawer
        dossier={active}
        onClose={() => setActive(null)}
        lang={lang}
        onToggleLang={toggleLang}
        telemetry={{ counterweightRef: telemetry.counterweightRef, thesisRefA, thesisRefB, markOutletOpened: telemetry.markOutletOpened }}
      />
      <AskAiConsole open={consoleState.open} initialMode={consoleState.mode} onClose={() => setConsoleState((s) => ({ ...s, open: false }))} />
      <DayOneCalibrationModal />
      <PinDialog />
    </>
  );
}

/**
 * Portada completa (MD #2 §4) con el Drawer Semaform, la telemetría de Doble Eje, la navegación por
 * teclado y la consola IA (Sprint 4).
 */
export function FrontPage(props: FrontPageProps) {
  return (
    <ReaderSessionProvider>
      <TerminalProvider>
        <FrontPageInner {...props} />
      </TerminalProvider>
    </ReaderSessionProvider>
  );
}
