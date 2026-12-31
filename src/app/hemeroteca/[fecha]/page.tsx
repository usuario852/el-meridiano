import Link from 'next/link';
import { FrontPage } from '@/components/FrontPage';
import { buildFrontPayload } from '@/lib/front-payload';
import { loadFrontPageByDate } from '@/lib/edition-loader';

export const revalidate = 3600;

/** Una edición pasada, tal como se publicó (Hemeroteca). */
export default async function HemerotecaEditionPage({ params }: { params: Promise<{ fecha: string }> }) {
  const { fecha } = await params;
  const result = await loadFrontPageByDate(fecha);
  if (result.kind === 'READY') {
    const payload = buildFrontPayload(result.data.dossiers, result.data.edition.markets_snapshot);
    return <FrontPage edition={{ ...result.data.edition, markets_snapshot: payload.markets }} dossiers={payload.dossiers} editionNumber={result.data.editionNumber} notice={`Hemeroteca · edición del ${fecha}`} />;
  }
  return (
    <main className="meridiano-shell py-10">
      <Link href="/hemeroteca" className="font-head text-[13px] leading-[1.3] font-bold text-ink">
        ← Hemeroteca
      </Link>
      <p className="type-deck mt-4">
        {result.kind === 'ERROR' ? `No se pudo leer la edición: ${result.message}` : `No hay edición publicada para ${fecha}.`}
      </p>
    </main>
  );
}
