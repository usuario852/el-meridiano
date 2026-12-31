import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PortalHeader } from '@/components/PortalHeader';
import { PortalFeedView } from '@/components/PortalFeedView';
import { FollowButton } from '@/components/FollowButton';
import { slimMarkets } from '@/lib/front-payload';
import { loadDossiersFeed, loadLatestEditionMeta, PORTAL_SECTIONS, type PortalSectionSlug } from '@/lib/edition-loader';

export const revalidate = 60;

export function generateStaticParams() {
  return Object.keys(PORTAL_SECTIONS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const def = PORTAL_SECTIONS[slug.toLowerCase() as PortalSectionSlug];
  if (!def) return { title: 'Sección — El Meridiano' };
  return {
    title: `${def.title} — El Meridiano`,
    description: def.subtitle,
  };
}

export default async function SectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = slug.toLowerCase() as PortalSectionSlug;
  const def = PORTAL_SECTIONS[key];
  if (!def) notFound();

  const [{ items, hasMore }, edition] = await Promise.all([
    loadDossiersFeed({ section: key, limit: 30 }),
    key === 'mercados' || key === 'deportes' ? loadLatestEditionMeta() : Promise.resolve(null),
  ]);

  return (
    <>
      <PortalHeader
        activeKey={key}
        title={def.title}
        subtitle={def.subtitle}
        color={def.color}
        action={<FollowButton kind="section" slug={key} label={def.title} />}
      />
      <PortalFeedView
        initialItems={items}
        initialHasMore={hasMore}
        apiParams={{ section: key, mode: 'recent' }}
        markets={key === 'mercados' && edition?.markets_snapshot ? slimMarkets(edition.markets_snapshot) : null}
        sportsHub={key === 'deportes' ? edition?.sports_hub ?? null : null}
      />
    </>
  );
}
