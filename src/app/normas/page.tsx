import type { Metadata } from 'next';
import { PortalHeader } from '@/components/PortalHeader';
import { PortalFeedView } from '@/components/PortalFeedView';
import { FollowButton } from '@/components/FollowButton';
import { loadDossiersFeed } from '@/lib/edition-loader';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Normas del día · El Peruano — El Meridiano',
  description: 'Decretos supremos, leyes promulgadas y resoluciones del Diario Oficial El Peruano explicados en español claro.',
};

export default async function NormasPage() {
  const { items, hasMore } = await loadDossiersFeed({ normasOnly: true, limit: 30, daysBack: 30 });

  return (
    <>
      <PortalHeader
        activeKey="normas"
        title="Normas del día · El Peruano"
        subtitle="Decretos supremos, leyes y resoluciones oficiales explicados sin jerga jurídica, con enlace al boletín oficial."
        color="POLITICA"
        action={<FollowButton kind="tag" slug="Normas Legales" label="Normas Legales" />}
      />
      <PortalFeedView
        initialItems={items}
        initialHasMore={hasMore}
        apiParams={{ normas: true, mode: 'recent' }}
        emptyMessage="Las nuevas normas del Diario Oficial El Peruano aparecerán aquí automáticamente con el próximo pulso editorial."
      />
    </>
  );
}
