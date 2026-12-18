import type { Metadata } from 'next';
import { PortalHeader } from '@/components/PortalHeader';
import { PortalFeedView } from '@/components/PortalFeedView';
import { loadDossiersFeed } from '@/lib/edition-loader';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Buscar en la Hemeroteca — El Meridiano',
  description: 'Busca noticias, cifras y análisis en todas las ediciones publicadas de El Meridiano.',
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim();
  const { items, hasMore } = await loadDossiersFeed({ query: q || undefined, limit: 30, daysBack: 90 });

  return (
    <>
      <PortalHeader
        title={q ? `Resultados para «${q}»` : 'Buscar en El Meridiano'}
        subtitle={q ? 'Búsqueda sobre todas las ediciones recientes en la hemeroteca.' : 'Explora todas las ediciones recientes o busca por tema, empresa, cifra o persona.'}
        color="ECONOMIA"
      />
      <PortalFeedView
        key={q || '__all__'}
        initialItems={items}
        initialHasMore={hasMore}
        apiParams={{ q: q || undefined, mode: 'recent' }}
        searchable
        initialQuery={q}
        emptyMessage={q ? `No encontramos notas que coincidan con «${q}». Prueba con otra palabra clave.` : 'Aún no hay noticias indexadas.'}
      />
    </>
  );
}
