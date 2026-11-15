import { FrontPage } from '@/components/FrontPage';
import { loadFrontPage } from '@/lib/edition-loader';
import { formatMastheadDateLima } from '@/lib/lima-time';

// ISR: el webhook /api/revalidate (Sprint 4) refresca al instante; este es el respaldo.
export const revalidate = 300;

const STATUS_COPY = {
  NOT_CONFIGURED: 'Conexión a Supabase pendiente: defina NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.',
  EMPTY: 'Aún no hay ediciones publicadas. La primera Edición Maestra se genera a las 06:15 AM.',
  ERROR: 'No se pudo leer la edición desde Supabase.',
} as const;

export default async function HomePage() {
  const result = await loadFrontPage();
  if (result.kind === 'READY') return <FrontPage edition={result.data.edition} dossiers={result.data.dossiers} />;

  return (
    <main className="meridiano-shell">
      <header className="border-b-[3px] border-rule-heavy pt-6 pb-4 text-center">
        <p className="type-meta">{formatMastheadDateLima()} · LIMA, PERÚ</p>
        <h1 className="type-masthead mt-3 text-ink">EL MERIDIANO</h1>
        <p className="type-deck mt-2 italic">Síntesis Multi-Fuente, Mercados y Análisis de Doble Eje</p>
      </header>
      <div className="mt-[2px] border-t border-rule-heavy" aria-hidden="true" />
      <section aria-live="polite" className="border-b border-rule py-5">
        <p className="type-kicker text-crimson">Estado de la edición</p>
        <p className="type-deck mt-2">
          {STATUS_COPY[result.kind]}
          {result.kind === 'ERROR' ? <span className="type-meta mt-1 block">{result.message}</span> : null}
        </p>
      </section>
    </main>
  );
}
