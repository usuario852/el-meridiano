/**
 * v1.5 · Envío de avisos (Web Push) desde la ingesta: «Tu edición está lista» y «Última hora».
 * Las suscripciones que el navegador ya dio de baja (404/410) se borran solas.
 */
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PushKind = 'edicion' | 'ultima_hora';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export async function sendPush(supabase: SupabaseClient, kind: PushKind, payload: PushPayload): Promise<{ sent: number; removed: number; failed: number }> {
  if (!isPushConfigured()) return { sent: 0, removed: 0, failed: 0 };
  webpush.setVapidDetails('https://el-meridiano.vercel.app', process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const { data: subs, error } = await supabase.from('push_subscriptions').select('endpoint, p256dh, auth').contains('kinds', [kind]);
  if (error) throw new Error(`push_subscriptions: ${error.message}`);
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  const body = JSON.stringify({ ...payload, renotify: kind === 'ultima_hora' });
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: kind === 'edicion' ? 6 * 3600 : 2 * 3600, urgency: kind === 'ultima_hora' ? 'high' : 'normal' });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
        else failed++;
      }
    }),
  );
  if (dead.length) await supabase.from('push_subscriptions').delete().in('endpoint', dead);
  if (sent) await supabase.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).contains('kinds', [kind]);
  return { sent, removed: dead.length, failed };
}
