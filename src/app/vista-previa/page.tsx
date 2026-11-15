import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { notFound } from 'next/navigation';
import type { DossierSemaform } from '@/types/meridiano';
import type { EditionRow } from '@/lib/edition-mapping';
import { FrontPage } from '@/components/FrontPage';

/**
 * Vista previa local (solo `next dev`): renderiza la portada con la salida real del último
 * `npm run ingest:master:dry` (`.cache/edition-<fecha>.json`), sin publicarla en Supabase.
 * En producción esta ruta no existe.
 */
export const dynamic = 'force-dynamic';

export default async function VistaPreviaPage() {
  if (process.env.NODE_ENV !== 'development') notFound();

  const dir = path.join(process.cwd(), '.cache');
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^edition-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const latest = files.at(-1);
  if (!latest) {
    return (
      <main className="meridiano-shell py-10">
        <p className="type-kicker text-crimson">Vista previa local</p>
        <p className="type-deck mt-2">No hay salida de dry-run. Ejecuta: npm run ingest:master:dry</p>
      </main>
    );
  }

  const cache = JSON.parse(await readFile(path.join(dir, latest), 'utf8')) as {
    edition: Omit<EditionRow, 'id'>;
    dossiers: DossierSemaform[];
  };
  return (
    <FrontPage
      edition={{ id: 'vista-previa', ...cache.edition }}
      dossiers={cache.dossiers}
      notice={`Vista previa local de ${latest} (dry-run, no publicada en Supabase)`}
    />
  );
}
