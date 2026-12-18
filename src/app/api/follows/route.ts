import { NextResponse } from 'next/server';
import { currentSession } from '@/lib/session';
import { createSupabaseServiceClient } from '@/lib/supabase-server';

export interface ReaderFollowItem {
  kind: 'tag' | 'region' | 'section' | 'team';
  slug: string;
  label: string;
}

const VALID_KINDS = new Set(['tag', 'region', 'section', 'team']);

/** Lista los temas, regiones, secciones y equipos que sigue el lector autenticado. */
export async function GET() {
  const session = await currentSession();
  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ follows: [], synced: false });
  }
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from('reader_follows')
    .select('kind, slug, label')
    .eq('identity_hash', session.identity)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) return NextResponse.json({ follows: [], synced: false });
  return NextResponse.json({ follows: (data ?? []) as ReaderFollowItem[], synced: true });
}

export async function POST(req: Request) {
  const session = await currentSession();
  const body = (await req.json().catch(() => ({}))) as Partial<ReaderFollowItem>;
  const kind = typeof body.kind === 'string' && VALID_KINDS.has(body.kind) ? (body.kind as ReaderFollowItem['kind']) : 'tag';
  const slug = typeof body.slug === 'string' ? body.slug.trim().slice(0, 80) : '';
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : slug;
  if (!slug) return NextResponse.json({ error: 'Slug inválido' }, { status: 400 });

  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ followed: true, synced: false });
  }
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from('reader_follows')
    .upsert({ identity_hash: session.identity, kind, slug, label }, { onConflict: 'identity_hash,kind,slug' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ followed: true, synced: true });
}

export async function DELETE(req: Request) {
  const session = await currentSession();
  const body = (await req.json().catch(() => ({}))) as Partial<ReaderFollowItem>;
  const kind = typeof body.kind === 'string' && VALID_KINDS.has(body.kind) ? (body.kind as ReaderFollowItem['kind']) : 'tag';
  const slug = typeof body.slug === 'string' ? body.slug.trim().slice(0, 80) : '';
  if (!slug) return NextResponse.json({ error: 'Slug inválido' }, { status: 400 });

  if (!session || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ removed: true, synced: false });
  }
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from('reader_follows')
    .delete()
    .eq('identity_hash', session.identity)
    .eq('kind', kind)
    .eq('slug', slug);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ removed: true, synced: true });
}
