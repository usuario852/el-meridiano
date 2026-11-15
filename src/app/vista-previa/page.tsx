import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { notFound } from 'next/navigation';
import type { DossierSemaform, PeruvianBankCard, MarketAssetQuote } from '@/types/meridiano';
import type { EditionRow } from '@/lib/edition-mapping';
import { buildInlineTickers } from '@/lib/edition-rules';
import { FrontPage } from '@/components/FrontPage';

/**
 * Vista previa local (solo `next dev`): renderiza la portada con la salida real del último
 * `npm run ingest:master:dry` (`.cache/edition-<fecha>.json`), sin publicarla en Supabase.
 *
 * `?data=` (skill break-ui): `demo` (salida real), `worst` (peor caso de tests/fixtures/worst-case.json),
 * `empty` (sin dossiers, portadas ni cultura) y `one` (un solo dossier). En producción esta ruta no existe.
 */
export const dynamic = 'force-dynamic';

type DataMode = 'demo' | 'worst' | 'empty' | 'one';

interface WorstCaseFixture {
  dossiers: DossierSemaform[];
  bankPatches: Record<string, Partial<PeruvianBankCard>>;
  assetPatches: Record<string, Partial<MarketAssetQuote>>;
  liga1Patch: EditionRow['sports_hub']['liga1TopTable'][number];
  kioskLimit: number;
  cultureTitle: string;
}

function DevDataToggle({ mode }: { mode: DataMode }) {
  const modes: Array<[DataMode, string]> = [
    ['demo', 'Datos reales'],
    ['worst', 'Peor caso'],
    ['empty', 'Vacío'],
    ['one', 'Uno'],
  ];
  // Cromo de desarrollo (break-ui): neutro y fuera del diseño bajo prueba.
  return (
    <nav
      aria-label="Datos de prueba"
      style={{ position: 'fixed', bottom: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 80, display: 'flex', gap: 2, padding: 2, background: '#d4d4d4', fontFamily: 'var(--text)', fontSize: 12 }}
    >
      {modes.map(([key, label]) => (
        <a key={key} href={`/vista-previa?data=${key}`} style={{ padding: '4px 10px', background: key === mode ? '#fff' : 'transparent', color: '#111', textDecoration: 'none' }}>
          {label}
        </a>
      ))}
    </nav>
  );
}

function applyWorstCase(edition: EditionRow, fixture: WorstCaseFixture): { edition: EditionRow; dossiers: DossierSemaform[] } {
  const markets = {
    ...edition.markets_snapshot,
    peruvianBigFourBanks: edition.markets_snapshot.peruvianBigFourBanks.map((b) => ({ ...b, ...(fixture.bankPatches[b.bankCode] ?? {}) })),
    assets: edition.markets_snapshot.assets.map((a) => ({ ...a, ...(fixture.assetPatches[a.symbol] ?? {}) })),
  };
  const table = [...edition.sports_hub.liga1TopTable];
  const index = table.findIndex((r) => r.pos === fixture.liga1Patch.pos);
  if (index >= 0) table[index] = { ...table[index]!, ...fixture.liga1Patch };
  const culture = edition.culture_lima.map((c, i) => (i === 0 ? { ...c, title: fixture.cultureTitle } : c));
  const dossiers = fixture.dossiers.map((d) => ({
    ...d,
    inlineTickers: buildInlineTickers([d.deckSummaryEs, ...d.verifiedFactsParagraphsEs].join(' '), markets),
  }));
  return {
    edition: {
      ...edition,
      markets_snapshot: markets,
      sports_hub: { ...edition.sports_hub, liga1TopTable: table },
      kiosk_covers: edition.kiosk_covers.slice(0, fixture.kioskLimit),
      culture_lima: culture,
    },
    dossiers,
  };
}

export default async function VistaPreviaPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const requested = (await searchParams).data;
  const mode: DataMode = requested === 'worst' || requested === 'empty' || requested === 'one' ? requested : 'demo';

  const dir = path.join(process.cwd(), '.cache');
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^edition-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const latest = files.at(-1);
  if (!latest) {
    return (
      <main className="meridiano-shell py-10">
        <p className="font-head text-[13px] leading-[1.3] font-bold text-eco">Vista previa local</p>
        <p className="type-deck mt-2">No hay salida de dry-run. Ejecuta: npm run ingest:master:dry</p>
      </main>
    );
  }

  const cache = JSON.parse(await readFile(path.join(dir, latest), 'utf8')) as {
    edition: Omit<EditionRow, 'id'>;
    dossiers: DossierSemaform[];
  };
  let edition: EditionRow = { id: 'vista-previa', ...cache.edition };
  let dossiers = cache.dossiers;

  if (mode === 'worst' || mode === 'one') {
    const fixture = JSON.parse(await readFile(path.join(process.cwd(), 'tests', 'fixtures', 'worst-case.json'), 'utf8')) as WorstCaseFixture;
    ({ edition, dossiers } = applyWorstCase(edition, fixture));
    if (mode === 'one') dossiers = dossiers.slice(0, 1);
  } else if (mode === 'empty') {
    edition = { ...edition, kiosk_covers: [], culture_lima: [], daily_agenda: [], sports_hub: { ...edition.sports_hub, matches: [] } };
    dossiers = [];
  }

  const labels: Record<DataMode, string> = { demo: 'datos reales del dry-run', worst: 'PEOR CASO (fixture break-ui)', empty: 'estado vacío', one: 'un solo dossier' };
  return (
    <>
      <FrontPage edition={edition} dossiers={dossiers} notice={`Vista previa local de ${latest} · ${labels[mode]} · no publicada en Supabase`} />
      <DevDataToggle mode={mode} />
    </>
  );
}
