import { FrontPage } from '@/components/FrontPage';
import { buildFrontPayload } from '@/lib/front-payload';
import { loadFrontPage } from '@/lib/edition-loader';
import { formatMastheadDateLima, hourMinuteLima, todayIsoLima } from '@/lib/lima-time';

// ISR: el webhook /api/revalidate refresca al instante; v1.4: respaldo cada 60 s (antes 300).
export const revalidate = 60;

const STATUS_COPY = {
  NOT_CONFIGURED: 'Conexión a Supabase pendiente: defina NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.',
  EMPTY: 'Aún no hay ediciones publicadas. La primera Edición Maestra se genera a las 06:15 AM.',
  ERROR: 'No se pudo leer la edición desde Supabase.',
} as const;

export default async function HomePage() {
  const result = await loadFrontPage();
  if (result.kind === 'READY') {
    // v1.4 (doc 08 §6.2): aviso honesto si a partir de las 07:00 la edición mostrada no es la de hoy.
    const today = todayIsoLima();
    const stale = result.data.edition.edition_date !== today && hourMinuteLima() >= '07:00';
    const notice = stale
      ? `Estás viendo la edición del ${formatEditionDay(result.data.edition.edition_date)}. La de hoy se está preparando; última comprobación ${hourMinuteLima()}.`
      : undefined;
    const payload = buildFrontPayload(result.data.dossiers, result.data.edition.markets_snapshot);
    return <FrontPage edition={{ ...result.data.edition, markets_snapshot: payload.markets }} dossiers={payload.dossiers} editionNumber={result.data.editionNumber} notice={notice} />;
  }

  return (
    <main className="meridiano-shell">
      <header className="pt-6 pb-4 text-center">
        <p className="type-meta">{formatMastheadDateLima()} · Lima, Perú</p>
        <h1 className="type-masthead mt-3 text-ink">
          El Meridiano<span className="text-eco">.</span>
        </h1>
      </header>
      <div className="border-t-[3px] border-b border-rule-strong py-[3px]" aria-hidden="true" />
      <section aria-live="polite" className="border-b border-rule py-5">
        <p className="type-overline text-eco">Estado de la edición</p>
        <p className="type-deck mt-2">
          {STATUS_COPY[result.kind]}
          {result.kind === 'ERROR' ? <span className="type-meta mt-1 block">{result.message}</span> : null}
        </p>
      </section>
    </main>
  );
}

function formatEditionDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}
