'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import { PortalHeader } from '@/components/PortalHeader';
import { DossierCard } from '@/components/DossierCard';
import { DossierSemaformDrawer, type LangMode } from '@/components/DossierSemaformDrawer';
import { useReaderExtras } from '@/components/AppProviders';
import { useReaderSession } from '@/components/ReaderSession';
import { useEditorialTelemetry } from '@/hooks/useEditorialTelemetry';

/** Página «Guardados» («Leer después»): funciona tanto en modo invitado (localStorage) como sincronizada con cuenta. */
export default function GuardadosPage() {
  const { authenticated } = useReaderSession();
  const { bookmarkIds } = useReaderExtras();
  const [items, setItems] = useState<DossierSemaform[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<DossierSemaform | null>(null);
  const [lang, setLang] = useState<LangMode>('ES');

  const telemetry = useEditorialTelemetry(active);
  const thesisRefA = useMemo(() => telemetry.thesisRef('A'), [telemetry]);
  const thesisRefB = useMemo(() => telemetry.thesisRef('B'), [telemetry]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!bookmarkIds.length) {
        setItems([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/bookmarks?ids=${encodeURIComponent(bookmarkIds.join(','))}`, { cache: 'no-store' });
        const json = (await res.json().catch(() => ({}))) as { items?: DossierSemaform[] };
        if (alive) setItems(json.items ?? []);
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [bookmarkIds]);

  const openDossier = useCallback(
    (d: DossierSemaform) => {
      telemetry.registerCardClick(d.id);
      setLang('ES');
      setActive(d);
    },
    [telemetry],
  );

  const neighbors = useMemo(() => {
    const i = active ? items.findIndex((x) => x.id === active.id) : -1;
    return { prev: i > 0 ? items[i - 1]! : null, next: i >= 0 && i < items.length - 1 ? items[i + 1]! : null };
  }, [active, items]);

  return (
    <>
      <PortalHeader
        title="Noticias guardadas"
        subtitle={
          authenticated
            ? 'Sincronizadas con tu cuenta en todos tus dispositivos.'
            : 'Guardadas en este navegador. Entra a tu cuenta si quieres sincronizarlas en tu celular y computadora.'
        }
        color="ECONOMIA"
      />
      <main className="meridiano-shell pt-5 pb-16">
        {loading ? (
          <p className="py-10 text-[16px] text-muted">Cargando tus noticias guardadas…</p>
        ) : items.length ? (
          <div className="portal-grid">
            {items.map((d) => (
              <DossierCard key={d.id} dossier={d} onOpen={openDossier} />
            ))}
          </div>
        ) : (
          <div className="border-t-[3px] border-rule-strong py-8">
            <p className="m-0 font-head text-[22px] font-extrabold text-ink">Aún no has guardado ninguna noticia.</p>
            <p className="mt-2 mb-5 max-w-lg text-[16px] leading-[1.5] text-ink-2">
              Abre cualquier titular y toca <b>Guardar</b> para leerlo con calma más tarde.
            </p>
            <Link href="/" className="pressable-editorial inline-flex min-h-11 items-center rounded-cap bg-ink px-5 font-head text-[14.5px] font-bold text-paper no-underline">
              Ir a la portada →
            </Link>
          </div>
        )}

        <DossierSemaformDrawer
          dossier={active}
          onClose={() => setActive(null)}
          lang={lang}
          onToggleLang={() => setLang((l) => (l === 'ES' ? 'EN' : 'ES'))}
          telemetry={{ counterweightRef: telemetry.counterweightRef, thesisRefA, thesisRefB, markOutletOpened: telemetry.markOutletOpened }}
          onPrev={active && neighbors.prev ? () => openDossier(neighbors.prev!) : undefined}
          onNext={active && neighbors.next ? () => openDossier(neighbors.next!) : undefined}
        />
      </main>
    </>
  );
}
