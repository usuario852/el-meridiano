import type { Metadata } from 'next';
import { PortalHeader } from '@/components/PortalHeader';
import { PortalFeedView } from '@/components/PortalFeedView';
import { FollowButton } from '@/components/FollowButton';
import { loadDossiersFeed } from '@/lib/edition-loader';

export const revalidate = 120;

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  const label = decodeURIComponent(tag);
  return {
    title: `${label} · Cronología y cobertura — El Meridiano`,
    description: `Todas las noticias y análisis de El Meridiano sobre ${label}.`,
  };
}

export default async function TopicTimelinePage({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  const label = decodeURIComponent(tag);
  const { items, hasMore } = await loadDossiersFeed({ tag: label, limit: 30, daysBack: 90 });

  return (
    <>
      <PortalHeader
        title={`Tema: ${label}`}
        subtitle={`Cobertura acumulada en El Meridiano sobre ${label} (últimos 90 días).`}
        color="POLITICA"
        action={<FollowButton kind="tag" slug={label} label={label} />}
      />
      <PortalFeedView
        initialItems={items}
        initialHasMore={hasMore}
        apiParams={{ tag: label, mode: 'recent' }}
        emptyMessage={`Aún no hay dossiers registrados para «${label}» en los últimos 90 días.`}
      />
    </>
  );
}
