'use client';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { DossierSemaform, EditionMasterPayload, MarketsSnapshot } from '@/types/meridiano';
import { DossierCard } from '@/components/DossierCard';
import { DossierSemaformDrawer, type LangMode } from '@/components/DossierSemaformDrawer';
import { CausalMarketChart } from '@/components/CausalMarketChart';
import { PeruvianBigFourBanksTable } from '@/components/PeruvianBigFourBanksTable';
import { MarketAssetsTable } from '@/components/MarketAssetsTable';
import { CurrencyCalculator } from '@/components/CurrencyCalculator';
import { SportsAndEsportsHub } from '@/components/SportsAndEsportsHub';
import { useEditorialTelemetry } from '@/hooks/useEditorialTelemetry';

interface PortalFeedViewProps {
  initialItems: DossierSemaform[];
  initialHasMore: boolean;
  /** Parámetros que se reenvían a `/api/dossiers` al pulsar «Cargar más noticias». */
  apiParams: {
    section?: string;
    q?: string;
    tag?: string;
    normas?: boolean;
    mode?: 'recent' | 'live';
  };
  /** Habilita barra de búsqueda superior (página `/buscar`). */
  searchable?: boolean;
  initialQuery?: string;
  /** Módulo financiero embebido (para `/seccion/mercados`). */
  markets?: MarketsSnapshot | null;
  /** Módulo deportivo embebido (para `/seccion/deportes`). */
  sportsHub?: EditionMasterPayload['sportsHub'] | null;
  emptyMessage?: string;
}

function PortalFeedInner({
  initialItems,
  initialHasMore,
  apiParams,
  searchable = false,
  initialQuery = '',
  markets,
  sportsHub,
  emptyMessage = 'No se encontraron noticias para esta selección.',
}: PortalFeedViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [items, setItems] = useState<DossierSemaform[]>(initialItems);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');

  useEffect(() => {
    setItems(initialItems);
    setHasMore(initialHasMore);
    setQueryInput(initialQuery);
  }, [initialItems, initialHasMore, initialQuery]);

  const telemetry = useEditorialTelemetry(active);
  const thesisRefA = useMemo(() => telemetry.thesisRef('A'), [telemetry]);
  const thesisRefB = useMemo(() => telemetry.thesisRef('B'), [telemetry]);

  const openDossier = useCallback(
    (d: DossierSemaform) => {
      telemetry.registerCardClick(d.id);
      setLang('ES');
      setActive(d);
    },
    [telemetry],
  );

  const toggleLang = useCallback(() => {
    setLang((l) => (l === 'ES' ? 'EN' : 'ES'));
    telemetry.markTranslationToggled();
  }, [telemetry]);

  const neighbors = useMemo(() => {
    const i = active ? items.findIndex((x) => x.id === active.id) : -1;
    return { prev: i > 0 ? items[i - 1]! : null, next: i >= 0 && i < items.length - 1 ? items[i + 1]! : null };
  }, [active, items]);

  const loadMore = async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    setLoadError(false);
    try {
      const qs = new URLSearchParams();
      if (apiParams.section) qs.set('section', apiParams.section);
      if (apiParams.q) qs.set('q', apiParams.q);
      if (apiParams.tag) qs.set('tag', apiParams.tag);
      if (apiParams.normas) qs.set('normas', '1');
      if (apiParams.mode) qs.set('mode', apiParams.mode);
      qs.set('offset', String(items.length));
      qs.set('limit', '24');
      const res = await fetch(`/api/dossiers?${qs.toString()}`);
      if (!res.ok) return setLoadError(true);
      const json = (await res.json()) as { items?: DossierSemaform[]; hasMore?: boolean };
      const next = json.items ?? [];
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...next.filter((x) => !seen.has(x.id))];
      });
      setHasMore(Boolean(json.hasMore));
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="meridiano-shell pt-5 pb-14">
      {searchable ? (
        <form
          className="mb-6 flex flex-wrap gap-2 border-b border-rule pb-5"
          onSubmit={(e) => {
            e.preventDefault();
            const q = queryInput.trim();
            startTransition(() => {
              router.push(q ? `/buscar?q=${encodeURIComponent(q)}` : '/buscar');
            });
          }}
        >
          <input
            type="search"
            enterKeyHint="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Busca en todas las ediciones: BCRP, Congreso, Nvidia, cobre, Alianza Lima…"
            aria-label="Buscar en toda la hemeroteca"
            className="min-w-[240px] flex-1 rounded-cap border border-rule-2 bg-paper-hi px-4 py-2 text-[16px] text-ink outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={isPending}
            className="pressable-editorial rounded-cap bg-ink px-5 py-2 font-head text-[14.5px] font-bold text-paper disabled:opacity-60"
          >
            {isPending ? 'Buscando…' : 'Buscar'}
          </button>
        </form>
      ) : null}

      {markets ? (
        <div className="mb-8 grid grid-cols-1 gap-6 border-b-[3px] border-rule-strong pb-6 lg:grid-cols-2">
          <div>
            <CausalMarketChart
              markets={markets}
              onOpenDossier={(id) => {
                const hit = items.find((x) => x.id === id);
                if (hit) openDossier(hit);
                else router.push(`/noticia/${id}`);
              }}
            />
            <CurrencyCalculator markets={markets} />
          </div>
          <div>
            <PeruvianBigFourBanksTable banks={markets.peruvianBigFourBanks} />
            <MarketAssetsTable assets={markets.assets} />
          </div>
        </div>
      ) : null}

      {sportsHub ? (
        <div className="mb-8 border-b-[3px] border-rule-strong pb-4">
          <SportsAndEsportsHub hub={sportsHub} hideHeader />
        </div>
      ) : null}

      {items.length ? (
        <div className={isPending ? 'opacity-55 transition-opacity duration-150' : 'transition-opacity duration-150'}>
          <div className="portal-grid">
            {items.map((d, i) => (
              <DossierCard
                key={d.id}
                dossier={d}
                wide={i === 0 && items.length >= 2 && (items.length + 1) % 3 === 0}
                onOpen={openDossier}
              />
            ))}
          </div>

          <div className="mt-8 flex flex-col items-center gap-2 border-t border-rule pt-6">
            <p className="m-0 text-[13.5px] text-muted">
              Mostrando <b className="num text-ink">{items.length}</b> {items.length === 1 ? 'noticia' : 'noticias'}
            </p>
            {loadError ? (
              <p role="status" className="m-0 text-[14.5px] text-ink-2">
                No se pudieron cargar más noticias. Revisa tu conexión.
              </p>
            ) : null}
            {hasMore ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadMore()}
                className="pressable-editorial rounded-cap border border-ink bg-ink px-6 py-2.5 font-head text-[14.5px] font-bold text-paper disabled:opacity-50"
              >
                {loading ? 'Cargando más noticias…' : loadError ? 'Reintentar' : 'Cargar más noticias'}
              </button>
            ) : (
              <p className="m-0 text-[13px] text-muted">Llegaste al final del archivo en esta vista.</p>
            )}
          </div>
        </div>
      ) : (
        <p className="py-10 text-[17px] text-ink-2">{emptyMessage}</p>
      )}

      <DossierSemaformDrawer
        dossier={active}
        onClose={() => setActive(null)}
        lang={lang}
        onToggleLang={toggleLang}
        telemetry={{ counterweightRef: telemetry.counterweightRef, thesisRefA, thesisRefB, markOutletOpened: telemetry.markOutletOpened }}
        onPrev={active && neighbors.prev ? () => openDossier(neighbors.prev!) : undefined}
        onNext={active && neighbors.next ? () => openDossier(neighbors.next!) : undefined}
      />
    </main>
  );
}

export function PortalFeedView(props: PortalFeedViewProps) {
  return <PortalFeedInner {...props} />;
}
