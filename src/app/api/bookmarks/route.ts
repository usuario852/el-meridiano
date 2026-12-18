import { NextResponse } from 'next/server';
import { currentSession } from '@/lib/session';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { loadDossiersByIds } from '@/lib/edition-loader';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lista los IDs (y opcionalmente dossiers completos con `?hydrate=1`) guardados por el lector autenticado. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const hydrate = url.searchParams.get('hydrate') === '1';
  const idsParam = url.searchParams.get('ids');

  // Permite hidratar guardados locales (modo invitado) sin exigir cuenta.
  if (idsParam) {
    const requested = idsParam.split(',').map((s) => s.trim()).filter((id) => UUID_RE.test(id)).slice(0, 60);
    const items = await loadDossiersByIds(requested);
    return NextResponse.json({ ids: requested, items });
  }

  const session = await currentSession();
  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ ids: [], items: [], synced: false });
  }

  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from('reader_bookmarks')
    .select('dossier_id')
    .eq('identity_hash', session.identity)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) return NextResponse.json({ ids: [], items: [], synced: false });
  const ids = (data ?? []).map((r: { dossier_id: string }) => r.dossier_id);
  const items = hydrate ? await loadDossiersByIds(ids) : [];
  return NextResponse.json({ ids, items, synced: true });
}

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ saved: true, synced: false });
  }
  const body = (await req.json().catch(() => ({}))) as { dossierId?: unknown };
  const dossierId = typeof body.dossierId === 'string' ? body.dossierId.trim() : '';
  if (!UUID_RE.test(dossierId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from('reader_bookmarks')
    .upsert({ identity_hash: session.identity, dossier_id: dossierId }, { onConflict: 'identity_hash,dossier_id' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ saved: true, synced: true });
}

export async function DELETE(req: Request) {
  const session = await currentSession();
  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ removed: true, synced: false });
  }
  const body = (await req.json().catch(() => ({}))) as { dossierId?: unknown };
  const dossierId = typeof body.dossierId === 'string' ? body.dossierId.trim() : '';
  if (!UUID_RE.test(dossierId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from('reader_bookmarks')
    .delete()
    .eq('identity_hash', session.identity)
    .eq('dossier_id', dossierId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ removed: true, synced: true });
}
