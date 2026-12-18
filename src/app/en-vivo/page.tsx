import type { Metadata } from 'next';
import { PortalHeader } from '@/components/PortalHeader';
import { PortalFeedView } from '@/components/PortalFeedView';
import { loadDossiersFeed } from '@/lib/edition-loader';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'En vivo · Últimas noticias — El Meridiano',
  description: 'Flujo continuo de noticias verificadas en Perú y el mundo, actualizado durante todo el día.',
};

export default async function LiveWirePage() {
  const { items, hasMore } = await loadDossiersFeed({ mode: 'live', limit: 30, daysBack: 5 });
  return (
    <>
      <PortalHeader
        activeKey="en-vivo"
        title="En vivo · Último minuto"
        subtitle="Flujo cronológico continuo de las últimas horas en el Perú y el mundo, verificado contra múltiples fuentes."
        color="ECONOMIA"
      />
      <PortalFeedView
        initialItems={items}
        initialHasMore={hasMore}
        apiParams={{ mode: 'live' }}
        emptyMessage="Aún no hay despachos publicados en las últimas horas."
      />
    </>
  );
}
