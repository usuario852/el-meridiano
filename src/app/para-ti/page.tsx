import type { Metadata } from 'next';
import { PortalHeader } from '@/components/PortalHeader';
import { ForYouView } from '@/components/ForYouView';
import { loadDossiersFeed } from '@/lib/edition-loader';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Para ti — El Meridiano',
  description: 'Tu portada personal con los temas, regiones del Perú, secciones y equipos que decides seguir.',
};

export default async function ForYouPage() {
  const { items } = await loadDossiersFeed({ limit: 9, daysBack: 7 });
  return (
    <>
      <PortalHeader
        activeKey="para-ti"
        title="Para ti"
        subtitle="Sigue regiones, empresas, organismos, normas o equipos para ver toda su cobertura reunida en un solo lugar."
        color="ECONOMIA"
      />
      <ForYouView fallbackRecent={items} />
    </>
  );
}
