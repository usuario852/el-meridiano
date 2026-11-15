import { NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { loadCognitiveState } from '@/lib/telemetry-store';
import {
  SESSION_COOKIE,
  clearLoginAttempts,
  clientIp,
  consumeLoginAttempt,
  createSessionValue,
  currentUserPinHash,
  hashPin,
  isPinConfigured,
  sessionCookieOptions,
  verifyPin,
} from '@/lib/session';

async function calibrationState(userPinHash: string): Promise<boolean | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    return (await loadCognitiveState(createSupabaseServiceClient(), userPinHash)).isDayOneCalibrated;
  } catch {
    return null;
  }
}

/** Estado de la sesión del lector. `calibrated` es null si no hay service role para consultarlo. */
export async function GET() {
  const hash = await currentUserPinHash();
  return NextResponse.json({
    pinConfigured: isPinConfigured(),
    authenticated: Boolean(hash),
    calibrated: hash ? await calibrationState(hash) : null,
    storageReady: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
}

/** Inicio de sesión con el PIN de 4 dígitos (5 intentos por IP cada 15 minutos). */
export async function POST(req: Request) {
  if (!isPinConfigured()) {
    return NextResponse.json({ error: 'El PIN no está configurado en el servidor (ADMIN_PERSONAL_PIN y PIN_HASH_SECRET).' }, { status: 503 });
  }
  const ip = clientIp(req);
  const limit = consumeLoginAttempt(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Demasiados intentos. Vuelve a intentar en ${Math.ceil(limit.retryAfterSeconds / 60)} min.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { pin?: unknown };
  const pin = typeof body.pin === 'string' ? body.pin : '';
  if (!verifyPin(pin)) return NextResponse.json({ error: 'PIN incorrecto.' }, { status: 401 });

  clearLoginAttempts(ip);
  const hash = hashPin(pin);
  const res = NextResponse.json({ authenticated: true, calibrated: await calibrationState(hash) });
  res.cookies.set(SESSION_COOKIE, createSessionValue(hash), sessionCookieOptions);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return res;
}
