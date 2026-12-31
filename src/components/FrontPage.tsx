'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import type { EditionRow } from '@/lib/edition-mapping';
import { arrangeFrontPage } from '@/lib/algorithm-engine';
import { outletsOf } from '@/lib/labels';
import { MastheadAndTicker, type FrontFilters } from '@/components/MastheadAndTicker';
import { LeadHeroDossier } from '@/components/LeadHeroDossier';
import { OneMinuteBrief } from '@/components/OneMinuteBrief';
import { BrevesRail, FrontSections } from '@/components/FrontSections';
import { InstallStrip } from '@/components/InstallAndAlerts';
import { buildFrontSections, splitBrevesForRails } from '@/lib/front-sections';
import { needsSourceDetail } from '@/lib/dossier-basics';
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
import type { ConsoleMode } from '@/components/AskAiConsole';
import { CognitiveMirrorPanel } from '@/components/CognitiveMirrorPanel';
import { useReaderSession } from '@/components/ReaderSession';
import { useReaderExtras } from '@/components/AppProviders';
import { useEditorialTelemetry } from '@/hooks/useEditorialTelemetry';
import { useKeyboardNavigation } from '@/hooks/useKeyboardNavigation';

/** Solo la usa el editor: no viaja con la portada de los demás lectores. */
const AskAiConsole = dynamic(() => import('@/components/AskAiConsole').then((m) => m.AskAiConsole), { ssr: false });

const MAIN_DOSSIERS = 12;

interface FrontPageProps {
  edition: EditionRow;
  dossiers: DossierSemaform[];
  notice?: string;
  editionNumber?: number;
}

function matchesFilters(d: DossierSemaform, f: FrontFilters): boolean {
  if (f.geo === 'PERU' && d.geography === 'MUNDO') return false;
  if (f.geo === 'MUNDO' && d.geography === 'PERU') return false;
  if (f.category && d.category !== f.category) return false;
  if (f.thread && d.macroThreadSlug !== f.thread) return false;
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
    // Sin almacenamiento local: la lectura continúa.
  }
  window.dispatchEvent(new Event('meridiano:leido'));
}

type Arranged = ReturnType<typeof arrangeFrontPage>[number];
type StoryItem = { kind: 'story'; a: Arranged; wide: boolean } | { kind: 'audit' };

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

/**
 * v2.0 · Continuidad al final de la portada: permite cargar noticias de ediciones previas
 * directamente sin chocar con un muro vacío al terminar de scrollear la edición de hoy.
 */
function ArchiveContinuation({
  editionDate,
  readIds,
  onOpen,
}: {
  editionDate: string;
  readIds: Set<string>;
  onOpen: (d: DossierSemaform) => void;
}) {
  const [extra, setExtra] = useState<DossierSemaform[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);

  const loadMore = async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/dossiers?excludeDate=${encodeURIComponent(editionDate)}&offset=${extra.length}&limit=18`);
      if (!res.ok) return setHasMore(false);
      const json = (await res.json()) as { items?: DossierSemaform[]; hasMore?: boolean };
      const next = json.items ?? [];
      setExtra((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...next.filter((x) => !seen.has(x.id))];
      });
      setHasMore(Boolean(json.hasMore) && next.length > 0);
    } catch {
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section aria-label="Seguir leyendo ediciones recientes" className="front-section border-t-[3px] border-rule-strong pt-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="m-0 font-head text-[24px] font-extrabold tracking-[-0.02em] text-ink">Seguir leyendo</h2>
          <p className="m-0 text-[14.5px] text-muted">Notas de los últimos días, o entra a una sección completa.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/en-vivo" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            En vivo →
          </Link>
          <Link href="/seccion/regiones" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Regiones →
          </Link>
          <Link href="/seccion/geopolitica" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Geopolítica →
          </Link>
          <Link href="/normas" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Normas del día →
          </Link>
          <Link href="/para-ti" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Para ti →
          </Link>
          <Link href="/buscar" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Buscar en archivo →
          </Link>
          <Link href="/hemeroteca" className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box">
            Hemeroteca →
          </Link>
        </div>
      </div>

      {extra.length ? (
        <div className="portal-grid mb-6">
          {extra.map((d) => (
            <DossierCard key={d.id} dossier={d} read={readIds.has(d.id)} onOpen={onOpen} />
          ))}
        </div>
      ) : null}

      {hasMore ? (
        <div className="flex justify-center py-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMore()}
            className="pressable-editorial rounded-cap bg-ink px-6 py-2.5 font-head text-[14.5px] font-bold text-paper disabled:opacity-50"
          >
            {loading ? 'Cargando noticias…' : extra.length ? 'Cargar más noticias recientes' : 'Cargar noticias de los últimos días'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function FrontPageInner({ edition, dossiers, notice, editionNumber }: FrontPageProps) {
  const { profile, isAdmin, prefs } = useReaderSession();
  const { openInstallSheet, offlineStatus, offlineSavedAt, downloadEditionOffline } = useReaderExtras();
  const showMarkets = isAdmin || Boolean(prefs?.showMarkets) || Boolean(prefs?.topics.includes('MERCADOS'));
  const [filters, setFilters] = useState<FrontFilters>({ geo: 'TODO', category: null, thread: null, query: '' });
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [detail, setDetail] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [consoleState, setConsoleState] = useState<{ open: boolean; mode: ConsoleMode }>({ open: false, mode: 'GLOBAL_HEMEROTECA' });

  const tagScores = useMemo(() => new Map(Object.entries(profile?.tagScores ?? {})), [profile]);
  const arranged = useMemo(() => {
    const filtered = dossiers.filter((d) => matchesFilters(d, filters));
    return arrangeFrontPage(filtered, tagScores, edition.elasticity_mode, undefined, prefs);
  }, [dossiers, filters, tagScores, edition.elasticity_mode, prefs]);

  const preferredFormat = useMemo(() => {
    const weights = Object.entries(profile?.formatWeights ?? {}).sort((a, b) => b[1] - a[1]);
    return weights[0] && weights[0][1] >= 0.4 ? weights[0][0] : null;
  }, [profile]);

  const lead = arranged[0];
  const rest = arranged.slice(1);
  const hasAudit = Boolean(profile?.profile.sundayAuditSummaryEs);
  const unfiltered = !filters.query && !filters.category && !filters.thread && filters.geo === 'TODO';
  const front = useMemo(() => (unfiltered ? buildFrontSections(rest) : null), [unfiltered, rest]);
  const storyLayout = useMemo(() => layoutStories(front ? front.top : rest, hasAudit), [front, rest, hasAudit]);
  const rails = useMemo(() => splitBrevesForRails(front?.breves ?? []), [front]);
  const readIds = useReadIds(edition.edition_date);
  const markets = edition.markets_snapshot;

  // Conteo unificado de medios reales (sin duplicar por sufijo de sección; mismo número en cabecera y pie).
  const totalOutlets = useMemo(() => new Set(dossiers.flatMap((d) => outletsOf(d))).size, [dossiers]);

  const telemetry = useEditorialTelemetry(active);
  const { registerCardInViewport, registerCardLeftViewport, registerCardClick, thesisRef, markTranslationToggled } = telemetry;
  const thesisRefA = useMemo(() => thesisRef('A'), [thesisRef]);
  const thesisRefB = useMemo(() => thesisRef('B'), [thesisRef]);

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
      if (needsSourceDetail(d)) {
        // La nota se abre al instante; el párrafo original de cada fuente llega un momento después.
        void fetch(`/api/dossiers?id=${d.id}`)
          .then((r) => (r.ok ? (r.json() as Promise<{ items?: DossierSemaform[] }>) : null))
          .then((json) => json?.items?.[0] && setDetail({ ...d, sourceMatrix: json.items[0].sourceMatrix }))
          .catch(() => {});
      }
    },
    [registerCardClick, edition.edition_date],
  );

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
        lastPulseHourLima={edition.last_pulse_hour_lima}
        elasticityMode={edition.elasticity_mode}
        weather={edition.lima_weather}
        markets={markets}
        filters={filters}
        onFilters={setFilters}
        mainDossierCount={Math.min(MAIN_DOSSIERS, dossiers.length)}
        intradayCount={dossiers.filter((d) => d.isIntradayUpdate).length}
        outletCount={totalOutlets}
        onOpenConsole={(mode) => setConsoleState({ open: true, mode })}
      />

      <main className="meridiano-shell">
        {notice ? <p className="update mt-3 mb-0 [overflow-wrap:anywhere]">{notice}</p> : null}

        {/* Bloque superior en 3 columnas: Quiosco/Deportes/Cultura · Gran Portada + 8 Principales · Mercados/Bancos */}
        <div className={`front ${showMarkets ? '' : 'markets-last'}`}>
          <aside aria-label="Quiosco, agenda, deportes y cultura" className="col col-left">
            <PrintKioskModal covers={edition.kiosk_covers} />
            <DailyAgendaTimeline agenda={edition.daily_agenda} />
            <SportsAndEsportsHub hub={edition.sports_hub} team={prefs?.team ?? null} />
            <LimaCultureAgenda events={edition.culture_lima} />
            <BrevesRail title="Breves del Perú" items={rails.peru} readIds={readIds} onOpen={openDossier} />
          </aside>

          <section id="portada" aria-label="Dossiers del día" className="col col-center">
            {!unfiltered ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5 text-[14px]">
                <span className="text-ink-2">
                  Mostrando <b className="num text-ink">{arranged.length}</b> {arranged.length === 1 ? 'noticia' : 'noticias'} con filtro activo
                </span>
                <button
                  type="button"
                  onClick={() => setFilters({ geo: 'TODO', category: null, thread: null, query: '' })}
                  className="pressable-editorial rounded-cap border border-rule-2 px-3 py-1 font-head text-[13px] font-bold text-ink hover:bg-box"
                >
                  Ver toda la portada ✕
                </button>
              </div>
            ) : null}
            {lead ? (
              <>
                {unfiltered ? <OneMinuteBrief items={edition.one_minute_brief ?? []} onOpen={openById} /> : null}
                <LeadHeroDossier dossier={lead.dossier} onOpen={openDossier} focused={focusedId === lead.dossier.id} />
                {unfiltered ? <InstallStrip onOpen={openInstallSheet} /> : null}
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
                {filters.query.trim() ? (
                  <p className="mt-4 border-t border-rule pt-3 text-[14.5px] text-ink-2">
                    ¿Buscas notas anteriores?{' '}
                    <Link href={`/buscar?q=${encodeURIComponent(filters.query.trim())}`} className="font-head font-bold text-eco underline">
                      Buscar «{filters.query.trim()}» en toda la Hemeroteca →
                    </Link>
                  </p>
                ) : null}
              </>
            ) : (
              <div className="sec-ECONOMIA border-t-[3px] border-sec pt-3">
                <p className="sobrelinea">{dossiers.length ? 'Sin coincidencias' : 'Síntesis editorial pendiente'}</p>
                <p className="m-0 font-head text-[27px] leading-[1.12] font-bold tracking-[-0.018em] text-ink">
                  {dossiers.length ? 'Ningún dossier de hoy coincide con los filtros activos.' : 'Esta edición aún no tiene dossiers sintetizados.'}
                </p>
                <p className="mt-2 text-[16px] leading-[1.5] text-ink-2">
                  {dossiers.length ? (
                    filters.query.trim() ? (
                      <>
                        Prueba buscar en todo el archivo:{' '}
                        <Link href={`/buscar?q=${encodeURIComponent(filters.query.trim())}`} className="font-head font-bold text-eco underline">
                          Buscar «{filters.query.trim()}» en la Hemeroteca →
                        </Link>
                      </>
                    ) : (
                      'Quita filtros de geografía, sección, tema o búsqueda para ver la portada completa.'
                    )
                  ) : (
                    'Los mercados, los cuatro bancos, el deporte y la cultura de esta página son datos reales de la ingesta.'
                  )}
                </p>
              </div>
            )}
          </section>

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
            <CognitiveMirrorPanel
              onOpenHeadline={(h) => {
                const d = dossiers.find((x) => x.headlineEs === h);
                if (d) openDossier(d);
              }}
            />
            <BrevesRail title="Breves del mundo" items={rails.mundo} readIds={readIds} onOpen={openDossier} />
          </aside>
        </div>

        {/* v2.0: Secciones editoriales, Breves y Continuidad a todo el ancho (elimina el vacío lateral en escritorio). */}
        {front ? (
          <div className="front-lower">
            <FrontSections layout={front} railIds={rails.ids} readIds={readIds} focusedId={focusedId} preferredFormat={preferredFormat} onOpen={openDossier} />
            <ArchiveContinuation editionDate={edition.edition_date} readIds={readIds} onOpen={openDossier} />
          </div>
        ) : null}

        <p className="mt-4 hidden border-t border-rule pt-2 text-[12.5px] text-muted [@media(pointer:fine)]:block">
          J / K para moverte · Enter abre · L alterna ES ⇄ EN · Esc cierra{isAdmin ? ' · Ctrl K pregunta al analista' : ''}
        </p>

        <footer className="border-t-[3px] border-rule-strong py-4 text-[13px] leading-[1.45] text-muted">
          Datos: BCRP, FRED, BVL, NYSE vía Yahoo Finance, SBS, ESPN, Jolpica F1, Kiosko.net, Teleticket, MALI y Open-Meteo
          {totalOutlets ? ` · Prensa: ${totalOutlets} medios` : ''}. Última actualización:{' '}
          {edition.updated_at.slice(0, 16).replace('T', ' ')} UTC.{' '}
          <button type="button" onClick={openInstallSheet} className="font-semibold text-ink underline underline-offset-2">
            App para tu celular y avisos
          </button>
          {' · '}
          <button
            type="button"
            disabled={offlineStatus === 'saving'}
            onClick={() => void downloadEditionOffline()}
            className="font-semibold text-ink underline underline-offset-2 disabled:opacity-50"
          >
            {offlineStatus === 'saving'
              ? 'Guardando edición sin señal…'
              : offlineStatus === 'ready' && offlineSavedAt
                ? `Edición lista sin señal (${offlineSavedAt}) ✓`
                : 'Descargar para leer sin señal'}
          </button>
        </footer>
      </main>

      <DossierSemaformDrawer
        dossier={detail && detail.id === active?.id ? detail : active}
        onClose={() => setActive(null)}
        lang={lang}
        onToggleLang={toggleLang}
        telemetry={{ counterweightRef: telemetry.counterweightRef, thesisRefA, thesisRefB, markOutletOpened: telemetry.markOutletOpened }}
        onPrev={active && neighbors.prev ? () => openDossier(neighbors.prev!) : undefined}
        onNext={active && neighbors.next ? () => openDossier(neighbors.next!) : undefined}
      />
      {isAdmin && consoleState.open ? (
        <AskAiConsole open initialMode={consoleState.mode} onClose={() => setConsoleState((s) => ({ ...s, open: false }))} />
      ) : null}
    </>
  );
}

export function FrontPage(props: FrontPageProps) {
  return <FrontPageInner {...props} />;
}
