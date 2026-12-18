import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';

/** Webhook ISR (MD #7): los workflows lo llaman tras publicar la edición o un pulso. */
export async function POST(req: Request) {
  const expected = process.env.REVALIDATION_SECRET;
  if (!expected) return NextResponse.json({ error: 'REVALIDATION_SECRET no configurado' }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { secret?: unknown };
  const given = Buffer.from(typeof body.secret === 'string' ? body.secret : '');
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return NextResponse.json({ error: 'Secreto inválido' }, { status: 401 });
  }
  revalidatePath('/', 'layout');
  revalidatePath('/en-vivo');
  revalidatePath('/normas');
  revalidatePath('/hemeroteca');
  return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
}
