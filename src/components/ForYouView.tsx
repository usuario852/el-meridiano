'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { DossierSemaform } from '@/types/meridiano';
import { useReaderExtras, type ReaderFollowItem } from '@/components/AppProviders';
import { DossierCard } from '@/components/DossierCard';
import { DossierSemaformDrawer, type LangMode } from '@/components/DossierSemaformDrawer';
import { useEditorialTelemetry } from '@/hooks/useEditorialTelemetry';

const SUGGESTED_FOLLOWS: ReaderFollowItem[] = [
  { kind: 'tag', slug: 'BCRP', label: 'BCRP y Dólar' },
  { kind: 'tag', slug: 'Minería', label: 'Minería y Cobre' },
  { kind: 'section', slug: 'geopolitica', label: 'Geopolítica' },
  { kind: 'region', slug: 'Arequipa', label: 'Arequipa' },
  { kind: 'region', slug: 'Cusco', label: 'Cusco' },
  { kind: 'region', slug: 'Piura', label: 'Piura' },
  { kind: 'region', slug: 'Trujillo', label: 'Trujillo / La Libertad' },
  { kind: 'tag', slug: 'Normas Legales', label: 'Normas Legales' },
  { kind: 'tag', slug: 'Congreso', label: 'Congreso' },
  { kind: 'tag', slug: 'IA', label: 'Inteligencia Artificial' },
  { kind: 'team', slug: 'Alianza Lima', label: 'Alianza Lima' },
  { kind: 'team', slug: 'Universitario', label: 'Universitario' },
  { kind: 'tag', slug: 'F1', label: 'Fórmula 1' },
  { kind: 'tag', slug: 'Wall Street', label: 'Wall Street' },
];

export function ForYouView({ fallbackRecent }: { fallbackRecent: DossierSemaform[] }) {
  const { follows, isFollowing, toggleFollow } = useReaderExtras();
  const [items, setItems] = useState<DossierSemaform[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');

  const termsKey = useMemo(() => follows.map((f) => f.slug).join(','), [follows]);

  useEffect(() => {
    if (!follows.length) {
      setItems([]);
      setHasMore(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams({ terms: termsKey, limit: '24', offset: '0' });
    void fetch(`/api/dossiers?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : { items: [], hasMore: false }))
      .then((json: { items?: DossierSemaform[]; hasMore?: boolean }) => {
        if (!alive) return;
        setItems(json.items ?? []);
        setHasMore(Boolean(json.hasMore));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [follows.length, termsKey]);

  const loadMore = async () => {
    if (loading || !hasMore || !termsKey) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ terms: termsKey, limit: '24', offset: String(items.length) });
      const res = await fetch(`/api/dossiers?${qs.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as { items?: DossierSemaform[]; hasMore?: boolean };
      const next = json.items ?? [];
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...next.filter((x) => !seen.has(x.id))];
      });
      setHasMore(Boolean(json.hasMore));
    } finally {
      setLoading(false);
    }
  };

  const displayList = follows.length ? items : fallbackRecent;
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
    const i = active ? displayList.findIndex((x) => x.id === active.id) : -1;
    return {
      prev: i > 0 ? displayList[i - 1]! : null,
      next: i >= 0 && i < displayList.length - 1 ? displayList[i + 1]! : null,
    };
  }, [active, displayList]);

  return (
    <main className="meridiano-shell pt-5 pb-14">
      <section aria-label="Temas, regiones y equipos que sigues" className="mb-7 border-b-[3px] border-rule-strong pb-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 font-head text-[15px] font-extrabold tracking-[0.04em] text-ink uppercase">
            {follows.length ? `Siguiendo (${follows.length})` : 'Elige qué quieres seguir'}
          </h2>
          <span className="text-[13px] text-muted">
            Se guarda en este dispositivo y se sincroniza si entras con tu cuenta
          </span>
        </div>

        {follows.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {follows.map((f) => (
              <button
                key={`${f.kind}:${f.slug}`}
                type="button"
                onClick={() => void toggleFollow(f)}
                aria-label={`Dejar de seguir ${f.label}`}
                className="pressable-editorial inline-flex min-h-9 items-center gap-1.5 rounded-cap border border-ink bg-ink px-3 font-head text-[13px] font-bold text-paper"
              >
                <span>{f.label}</span>
                <span aria-hidden="true" className="opacity-75">
                  ×
                </span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-4">
          <p className="m-0 mb-2 font-head text-[12px] font-bold tracking-[0.05em] text-muted uppercase">
            {follows.length ? 'Añadir más temas o regiones' : 'Toca uno o varios para armar tu portada personal'}
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_FOLLOWS.filter((s) => !isFollowing(s.kind, s.slug)).map((s) => (
              <button
                key={`${s.kind}:${s.slug}`}
                type="button"
                onClick={() => void toggleFollow(s)}
                className="pressable-editorial inline-flex min-h-9 items-center gap-1.5 rounded-cap border border-rule-2 px-3 font-head text-[13px] font-semibold text-ink hover:bg-box"
              >
                <span aria-hidden="true">+</span>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {follows.length ? (
        loading && !items.length ? (
          <p className="py-10 text-[16px] text-muted">Armando tu cobertura personalizada…</p>
        ) : items.length ? (
          <>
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
                Mostrando <b className="num text-ink">{items.length}</b> noticias que coinciden con tus temas
              </p>
              {hasMore ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadMore()}
                  className="pressable-editorial rounded-cap bg-ink px-6 py-2.5 font-head text-[14.5px] font-bold text-paper disabled:opacity-50"
                >
                  {loading ? 'Cargando más noticias…' : 'Cargar más noticias'}
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="py-10">
            <p className="m-0 text-[17px] text-ink-2">
              Aún no hay noticias recientes con esas combinaciones exactas. Prueba añadir otra sección o explorar{' '}
              <Link href="/en-vivo" className="font-head font-bold text-eco underline">
                En vivo
              </Link>
              .
            </p>
          </div>
        )
      ) : (
        <div>
          <p className="mb-4 font-head text-[13px] font-bold tracking-[0.05em] text-muted uppercase">
            Mientras eliges, lo más importante de hoy
          </p>
          <div className="portal-grid">
            {fallbackRecent.map((d) => (
              <DossierCard key={d.id} dossier={d} onOpen={openDossier} />
            ))}
          </div>
        </div>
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
