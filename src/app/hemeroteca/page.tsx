import Link from 'next/link';
import { loadEditionIndex } from '@/lib/edition-loader';
import { formatMastheadDateLima } from '@/lib/lima-time';

export const revalidate = 300;

const MODE_LABEL: Record<string, string> = {
  STANDARD_WEEKDAY: 'Edición estándar',
  WEEKEND_EDITION: 'Edición de fin de semana',
  MEGA_DOSSIER_OVERRIDE: 'Cobertura especial',
};

/** Hemeroteca: índice de ediciones publicadas (Masthead → [📅 Hemeroteca], MD #2 §4.1). */
export default async function HemerotecaPage() {
  const index = await loadEditionIndex();
  return (
    <main className="meridiano-shell pb-10">
      <header className="border-b-[3px] border-rule-strong pt-6 pb-4 text-center">
        <Link href="/" className="font-head text-[13px] leading-[1.3] font-bold text-ink">
          ← Edición de hoy
        </Link>
        <h1 className="type-masthead mt-3 text-ink">HEMEROTECA</h1>
        <p className="type-deck mt-2 italic">Ediciones publicadas de El Meridiano</p>
      </header>
      <div className="mt-[2px] border-t border-rule-strong" aria-hidden="true" />
      {'error' in index ? (
        <p className="type-deck py-6">No se pudo leer la hemeroteca: {index.error}</p>
      ) : index.length === 0 ? (
        <p className="type-deck py-6">Aún no hay ediciones publicadas.</p>
      ) : (
        <ol className="divide-y divide-rule">
          {index.map((e) => (
            <li key={e.editionDate}>
              <Link href={`/hemeroteca/${e.editionDate}`} className="group grid gap-1 py-4 sm:grid-cols-[16rem_1fr] sm:gap-6">
                <span>
                  <time dateTime={e.editionDate} className="num text-[14px] block font-semibold text-ink">
                    {formatMastheadDateLima(new Date(`${e.editionDate}T12:00:00-05:00`))}
                  </time>
                  <span className="type-meta block">
                    {MODE_LABEL[e.elasticityMode] ?? e.elasticityMode} · {e.dossierCount} dossiers
                  </span>
                </span>
                <span className="font-head text-[22px] leading-[1.12] font-bold tracking-[-0.018em] text-ink group-hover:text-ink">{e.leadHeadline ?? 'Edición sin dossiers sintetizados'}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
