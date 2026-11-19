import { NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentUserPinHash } from '@/lib/session';

/** v1.5 · Guarda (POST) o borra (DELETE) la suscripción a avisos de este navegador. No exige cuenta. */
export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: 'Avisos no disponibles.' }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; kinds?: unknown };
  const endpoint = typeof body.endpoint === 'string' && body.endpoint.startsWith('https://') ? body.endpoint : null;
  const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : null;
  const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : null;
  if (!endpoint || !p256dh || !auth || endpoint.length > 1000) return NextResponse.json({ error: 'Suscripción inválida.' }, { status: 400 });
  const kinds = Array.isArray(body.kinds) ? body.kinds.filter((k): k is string => k === 'edicion' || k === 'ultima_hora') : ['edicion', 'ultima_hora'];
  const { error } = await createSupabaseServiceClient()
    .from('push_subscriptions')
    .upsert({ endpoint, p256dh, auth, kinds: kinds.length ? kinds : ['edicion'], identity_hash: await currentUserPinHash() });
  if (error) return NextResponse.json({ error: 'No se pudo guardar la suscripción.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ ok: true });
  const body = (await req.json().catch(() => ({}))) as { endpoint?: unknown };
  if (typeof body.endpoint === 'string') await createSupabaseServiceClient().from('push_subscriptions').delete().eq('endpoint', body.endpoint);
  return NextResponse.json({ ok: true });
}
