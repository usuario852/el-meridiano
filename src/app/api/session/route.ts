import { NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { loadCognitiveState } from '@/lib/telemetry-store';
import {
  PIN_PATTERN,
  SESSION_COOKIE,
  clearLoginAttempts,
  clientIp,
  consumeLoginAttempt,
  createSessionValue,
  currentUserPinHash,
  hashPin,
  isAdminHash,
  isPinConfigured,
  sessionCookieOptions,
} from '@/lib/session';

async function calibrationState(userPinHash: string): Promise<boolean | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    return (await loadCognitiveState(createSupabaseServiceClient(), userPinHash)).isDayOneCalibrated;
  } catch {
    return null;
  }
}

/** Estado de la sesión del lector. `isAdmin` solo es true para el editor (acceso al analista). */
export async function GET() {
  const hash = await currentUserPinHash();
  return NextResponse.json({
    pinConfigured: isPinConfigured(),
    authenticated: Boolean(hash),
    isAdmin: isAdminHash(hash),
    calibrated: hash ? await calibrationState(hash) : null,
    storageReady: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
}

/**
 * `mode: 'create'` registra un PIN nuevo de 6 dígitos (falla si ya existe); `mode: 'login'` entra
 * con uno existente. El editor (ADMIN_PERSONAL_PIN) siempre puede entrar. 5 intentos por IP / 15 min.
 */
export async function POST(req: Request) {
  if (!isPinConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Las cuentas aún no están configuradas en el servidor.' }, { status: 503 });
  }
  const ip = clientIp(req);
  const limit = consumeLoginAttempt(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Demasiados intentos. Vuelve a intentar en ${Math.ceil(limit.retryAfterSeconds / 60)} min.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { pin?: unknown; mode?: unknown };
  const pin = typeof body.pin === 'string' ? body.pin : '';
  const mode = body.mode === 'create' ? 'create' : 'login';
  if (!PIN_PATTERN.test(pin)) return NextResponse.json({ error: 'El PIN debe tener 6 números.' }, { status: 400 });

  const hash = hashPin(pin);
  const admin = isAdminHash(hash);
  const supabase = createSupabaseServiceClient();
  const { data: existing, error: readError } = await supabase.from('reader_accounts').select('pin_hash').eq('pin_hash', hash).maybeSingle();
  if (readError) return NextResponse.json({ error: 'No se pudo consultar las cuentas. Inténtalo de nuevo.' }, { status: 500 });

  if (mode === 'create') {
    if (existing || admin) return NextResponse.json({ error: 'Ese PIN ya está en uso. Elige otro.' }, { status: 409 });
    if (/^(\d)\1{5}$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
      return NextResponse.json({ error: 'Elige un PIN menos obvio (sin números repetidos ni seguidos).' }, { status: 400 });
    }
    const { error } = await supabase.from('reader_accounts').insert({ pin_hash: hash, last_seen_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: 'No se pudo crear tu PIN. Inténtalo de nuevo.' }, { status: 500 });
  } else {
    if (!existing && !admin) return NextResponse.json({ error: 'No hay ninguna cuenta con ese PIN.' }, { status: 401 });
    await supabase
      .from('reader_accounts')
      .upsert(admin ? { pin_hash: hash, display_name: 'editor', is_admin: true, last_seen_at: new Date().toISOString() } : { pin_hash: hash, last_seen_at: new Date().toISOString() });
  }

  clearLoginAttempts(ip);
  const res = NextResponse.json({ authenticated: true, isAdmin: admin, created: mode === 'create', calibrated: await calibrationState(hash) });
  res.cookies.set(SESSION_COOKIE, createSessionValue(hash), sessionCookieOptions);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return res;
}
