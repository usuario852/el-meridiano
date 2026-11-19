'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import type { EditionRow } from '@/lib/edition-mapping';
import { arrangeFrontPage } from '@/lib/algorithm-engine';
import { TerminalProvider } from '@/components/TerminalContext';
import { MastheadAndTicker, type FrontFilters } from '@/components/MastheadAndTicker';
import { LeadHeroDossier } from '@/components/LeadHeroDossier';
import { OneMinuteBrief } from '@/components/OneMinuteBrief';
import { FrontSections } from '@/components/FrontSections';
import { InstallSheet, InstallStrip } from '@/components/InstallAndAlerts';
import { buildFrontSections } from '@/lib/front-sections';
import { MobileSectionBar } from '@/components/MobileSectionBar';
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

type Arranged = ReturnType<typeof arrangeFrontPage>[number];
type StoryItem = { kind: 'story'; a: Arranged; wide: boolean } | { kind: 'audit' };

/**
 * Compás de la columna central (prototipo v1.2): la primera historia va ancha, luego parejas;
 * la auditoría dominical entra tras la quinta y la última historia sin pareja se ensancha.
 */
function layoutStories(rest: Arranged[], withAudit: boolean): StoryItem[] {
  const items: StoryItem[] = [];
  let col = 0;
  rest.forEach((a, i) => {
    const lastAlone = i === rest.length - 1 && col === 0;
    const wide = i === 0 || lastAlone;
    items.push({ kind: 'story', a, wide });
    col = wide ? 0 : (col + 1) % 2;
    if (withAudit && i === 4) {
      items.push({ kind: 'audit' });
      col = 0;
    }
  });
  if (withAudit && rest.length <= 4) items.push({ kind: 'audit' });
  return items;
}

/** Dossiers ya abiertos en esta edición (marca «✓ Leído»); se guardan solo en este navegador. */
function useReadIds(editionDate: string): Set<string> {
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const load = () => {
      try {
        setIds(new Set(JSON.parse(localStorage.getItem(`meridiano:leidos:${editionDate}`) ?? '[]') as string[]));
      } catch {
        setIds(new Set());
      }
    };
    load();
    window.addEventListener('meridiano:leido', load);
    return () => window.removeEventListener('meridiano:leido', load);
  }, [editionDate]);
  return ids;
}

/** Auditoría dominical (MD #4 §4) como recuadro de la columna central; solo con datos del lector. */
function SundayAuditBox() {
  const { profile } = useReaderSession();
  const summary = profile?.profile.sundayAuditSummaryEs;
  if (!summary) return null;
  const rigour = profile.profile.epistemicRigourScorePercent;
  const sentences = summary.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((s) => s.trim()) ?? [summary];
  const [headline, ...restSentences] = sentences;
  return (
    <section className="audit" aria-label="Tu semana como lector">
      <div>
        <div className="over">Domingo · tu radiografía semanal</div>
        <h3>{headline}</h3>
        {rigour != null ? (
          <div className="big num">
            {rigour}%<small>de los debates los leíste por los dos lados</small>
          </div>
        ) : null}
      </div>
      <div>
        {restSentences.length ? restSentences.map((s, i) => <p key={i}>{s}</p>) : <p>{summary}</p>}
      </div>
    </section>
  );
}

function FrontPageInner({ edition, dossiers, notice, editionNumber }: FrontPageProps) {
  const { profile, isAdmin, prefs } = useReaderSession();
  // v1.5: hoja «El Meridiano en tu celular» (instalar + avisos); también se abre desde el menú de cuenta.
  const [installOpen, setInstallOpen] = useState(false);
  useEffect(() => {
    const open = () => setInstallOpen(true);
    window.addEventListener('meridiano:instalar', open);
    return () => window.removeEventListener('meridiano:instalar', open);
  }, []);
  // v1.5: los mercados se destacan solo para quien los pidió (y para el editor).
  const showMarkets = isAdmin || Boolean(prefs?.showMarkets) || Boolean(prefs?.topics.includes('MERCADOS'));
  const [filters, setFilters] = useState<FrontFilters>({ geo: 'TODO', category: null, thread: null, query: '', timeMode: 'EDICION' });
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [consoleState, setConsoleState] = useState<{ open: boolean; mode: ConsoleMode }>({ open: false, mode: 'GLOBAL_HEMEROTECA' });

  // Eje 1: cuotas de elasticidad → Layout_Score (60% magnitud + 40% afinidad). Coordenadas: peso 0.
  const tagScores = useMemo(() => new Map(Object.entries(profile?.tagScores ?? {})), [profile]);
  const arranged = useMemo(() => {
    const filtered = dossiers.filter((d) => matchesFilters(d, filters));
    const list = arrangeFrontPage(filtered, tagScores, edition.elasticity_mode, undefined, prefs);
    return filters.timeMode === 'PULSO' ? [...list].sort((a, b) => b.dossier.pulseHour.localeCompare(a.dossier.pulseHour)) : list;
  }, [dossiers, filters, tagScores, edition.elasticity_mode, prefs]);
  // Prominencia de formato: el formato con mayor peso (si ya se diferenció, ≥ 0.40) resalta su titular.
  const preferredFormat = useMemo(() => {
    const weights = Object.entries(profile?.formatWeights ?? {}).sort((a, b) => b[1] - a[1]);
    return weights[0] && weights[0][1] >= 0.4 ? weights[0][0] : null;
  }, [profile]);
  const lead = arranged[0];
  const rest = arranged.slice(1);
  const hasAudit = Boolean(profile?.profile.sundayAuditSummaryEs);
  const unfiltered = filters.timeMode === 'EDICION' && !filters.query && !filters.category && !filters.thread && filters.geo === 'TODO';
  const front = useMemo(() => (unfiltered ? buildFrontSections(rest) : null), [unfiltered, rest]);
  const storyLayout = useMemo(() => layoutStories(front ? front.top : rest, hasAudit), [front, rest, hasAudit]);
  const readIds = useReadIds(edition.edition_date);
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
  // v1.5: noticia anterior y siguiente en el orden de la portada (para deslizar dentro del dossier).
  const neighbors = useMemo(() => {
    const i = active ? arranged.findIndex((a) => a.dossier.id === active.id) : -1;
    return { prev: i > 0 ? arranged[i - 1]!.dossier : null, next: i >= 0 && i < arranged.length - 1 ? arranged[i + 1]!.dossier : null };
  }, [active, arranged]);
  const openById = useCallback(
    (id: string) => {
      const d = dossiers.find((x) => x.id === id);
      if (d) openDossier(d);
    },
    [dossiers, openDossier],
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
    onCommandK: () => {
      if (isAdmin) setConsoleState({ open: true, mode: 'GLOBAL_HEMEROTECA' });
    },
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
        {notice ? <p className="update mt-3 mb-0 [overflow-wrap:anywhere]">{notice}</p> : null}

        <div className={`front ${showMarkets ? '' : 'markets-last'}`}>
          {/* Columna izquierda: Quiosco, Agenda, Deportes y Cultura */}
          <aside aria-label="Quiosco, agenda, deportes y cultura" className="col col-left">
            <PrintKioskModal covers={edition.kiosk_covers} />
            <DailyAgendaTimeline agenda={edition.daily_agenda} />
            <SportsAndEsportsHub hub={edition.sports_hub} team={prefs?.team ?? null} />
            <LimaCultureAgenda events={edition.culture_lima} />
          </aside>

          {/* Columna central dominante: gran portada e historias */}
          <section id="portada" aria-label="Dossiers del día" className="col col-center">
            {lead ? (
              <>
                {filters.timeMode === 'EDICION' && !filters.query && !filters.category && !filters.thread && filters.geo === 'TODO' ? (
                  <>
                    <InstallStrip onOpen={() => setInstallOpen(true)} />
                    <OneMinuteBrief items={edition.one_minute_brief ?? []} onOpen={openById} />
                  </>
                ) : null}
                <LeadHeroDossier dossier={lead.dossier} onOpen={openDossier} focused={focusedId === lead.dossier.id} />
                <div className="stories">
                  {storyLayout.map((item) =>
                    item.kind === 'audit' ? (
                      <SundayAuditBox key="audit" />
                    ) : (
                      <DossierCard
                        key={item.a.dossier.id}
                        dossier={item.a.dossier}
                        wide={item.wide}
                        read={readIds.has(item.a.dossier.id)}
                        onOpen={openDossier}
                        focused={focusedId === item.a.dossier.id}
                        isBlindSpot={item.a.isBlindSpot}
                        formatEmphasis={item.a.dossier.headlineFormat === preferredFormat}
                      />
                    ),
                  )}
                </div>
                {front ? (
                  <FrontSections layout={front} readIds={readIds} focusedId={focusedId} preferredFormat={preferredFormat} onOpen={openDossier} />
                ) : null}
                <p className="mt-4 hidden border-t border-rule pt-2 text-[12.5px] text-muted [@media(pointer:fine)]:block">
                  J / K para moverte · Enter abre · L alterna ES ⇄ EN · Esc cierra · Ctrl K pregunta al analista
                </p>
              </>
            ) : (
              <div className="sec-ECONOMIA border-t-[3px] border-sec pt-3">
                <p className="sobrelinea">{dossiers.length ? 'Sin coincidencias' : 'Síntesis editorial pendiente'}</p>
                <p className="m-0 font-head text-[27px] leading-[1.12] font-bold tracking-[-0.018em] text-ink">
                  {dossiers.length ? 'Ningún dossier de hoy coincide con los filtros activos.' : 'Esta edición aún no tiene dossiers sintetizados.'}
                </p>
                <p className="mt-2 text-[16px] leading-[1.5] text-ink-2">
                  {dossiers.length
                    ? 'Quita filtros de geografía, sección, tema o búsqueda para ver la portada completa.'
                    : 'Los mercados, los cuatro bancos, el deporte y la cultura de esta página son datos reales de la ingesta. Los dossiers se escriben con la síntesis de la Edición Maestra.'}
                </p>
              </div>
            )}
          </section>

          {/* Columna derecha: mercados y espejo del lector */}
          <aside aria-label="Mercados y tu forma de leer" className="col col-right">
            <CausalMarketChart markets={markets} onOpenDossier={openById} />
            <PeruvianBigFourBanksTable banks={markets.peruvianBigFourBanks} />
            {showMarkets ? (
              <>
                <MarketAssetsTable assets={markets.assets} />
                <CurrencyCalculator markets={markets} />
              </>
            ) : (
              <details className="markets-more sect">
                <summary>Más mercados: divisas, metales, cripto y calculadora</summary>
                <MarketAssetsTable assets={markets.assets} />
                <CurrencyCalculator markets={markets} />
              </details>
            )}
            <CognitiveMirrorPanel onOpenHeadline={(h) => { const d = dossiers.find((x) => x.headlineEs === h); if (d) openDossier(d); }} />
          </aside>
        </div>

        <footer className="border-t-[3px] border-rule-strong py-4 text-[13px] leading-[1.45] text-muted">
          Datos: BCRP, FRED, BVL, NYSE vía Yahoo Finance, SBS, ESPN, Jolpica F1, Kiosko.net, Teleticket, MALI y Open-Meteo
          {dossiers.length ? ` · Prensa: ${new Set(dossiers.flatMap((d) => d.sourceMatrix.map((s) => s.outletName))).size} medios` : ''}. Última actualización:{' '}
          {edition.updated_at.slice(0, 16).replace('T', ' ')} UTC.{' '}
          <button type="button" onClick={() => setInstallOpen(true)} className="font-semibold text-ink underline underline-offset-2">
            App para tu celular y avisos
          </button>
        </footer>
      </main>

      <DossierSemaformDrawer
        dossier={active}
        onClose={() => setActive(null)}
        lang={lang}
        onToggleLang={toggleLang}
        telemetry={{ counterweightRef: telemetry.counterweightRef, thesisRefA, thesisRefB, markOutletOpened: telemetry.markOutletOpened }}
        onPrev={active && neighbors.prev ? () => openDossier(neighbors.prev!) : undefined}
        onNext={active && neighbors.next ? () => openDossier(neighbors.next!) : undefined}
      />
      <AskAiConsole open={isAdmin && consoleState.open} initialMode={consoleState.mode} onClose={() => setConsoleState((s) => ({ ...s, open: false }))} />
      <MobileSectionBar />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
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
