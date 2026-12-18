import Link from 'next/link';
import { PortalHeader } from '@/components/PortalHeader';
import { loadEditionIndex } from '@/lib/edition-loader';
import { formatMastheadDateLima } from '@/lib/lima-time';

export const revalidate = 300;

const MODE_LABEL: Record<string, string> = {
  STANDARD_WEEKDAY: 'Edición diaria',
  WEEKEND_EDITION: 'Edición de fin de semana',
  MEGA_DOSSIER_OVERRIDE: 'Cobertura especial',
};

/** Hemeroteca: índice completo de ediciones publicadas con conteo exacto y titular de portada. */
export default async function HemerotecaPage() {
  const index = await loadEditionIndex();
  return (
    <>
      <PortalHeader
        title="Hemeroteca"
        subtitle="Ediciones diarias publicadas de El Meridiano, tal como salieron a portada."
        color="POLITICA"
      />
      <main className="meridiano-shell pt-2 pb-16">
        {'error' in index ? (
          <p className="type-deck py-6">No se pudo leer la hemeroteca: {index.error}</p>
        ) : index.length === 0 ? (
          <p className="type-deck py-6">Aún no hay ediciones publicadas.</p>
        ) : (
          <ol className="m-0 list-none divide-y divide-rule p-0">
            {index.map((e) => (
              <li key={e.editionDate}>
                <Link
                  href={`/hemeroteca/${e.editionDate}`}
                  className="group grid gap-1.5 py-4 no-underline sm:grid-cols-[17rem_1fr] sm:items-baseline sm:gap-6"
                >
                  <span>
                    <time dateTime={e.editionDate} className="num block font-head text-[14px] font-bold text-ink">
                      {formatMastheadDateLima(new Date(`${e.editionDate}T12:00:00-05:00`))}
                    </time>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {MODE_LABEL[e.elasticityMode] ?? e.elasticityMode} · <b className="num font-semibold text-ink-2">{e.dossierCount}</b>{' '}
                      {e.dossierCount === 1 ? 'noticia' : 'noticias'}
                    </span>
                  </span>
                  <span className="font-head text-[21px] leading-[1.15] font-bold tracking-[-0.018em] text-ink group-hover:underline">
                    {e.leadHeadline ?? 'Edición en archivo'}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </main>
    </>
  );
}
