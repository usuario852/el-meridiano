import { NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { loadCognitiveState } from '@/lib/telemetry-store';
import {
  PIN_PATTERN,
  SESSION_COOKIE,
  USERNAME_PATTERN,
  adminUsername,
  clearLoginAttempts,
  clearSharedLoginAttempts,
  clientIp,
  consumeLoginAttempt,
  consumeSharedLoginAttempt,
  createSessionValue,
  currentSession,
  identityFor,
  isAdminLogin,
  isPinConfigured,
  normalizeUsername,
  pinHashFor,
  safeEqual,
  sessionCookieOptions,
} from '@/lib/session';
import { normalizePrefs, type ReaderPrefs } from '@/lib/reader-prefs';

async function calibrationState(identity: string): Promise<boolean | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    return (await loadCognitiveState(createSupabaseServiceClient(), identity)).isDayOneCalibrated;
  } catch {
    return null;
  }
}

async function loadPrefs(username: string): Promise<ReaderPrefs | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { data } = await createSupabaseServiceClient().from('reader_users').select('prefs').eq('username', username).maybeSingle();
  return data ? normalizePrefs(data.prefs) : null;
}

/** Estado de la sesión: usuario, si es editor, preferencias y si ya eligió sus temas. */
export async function GET() {
  const s = await currentSession();
  return NextResponse.json({
    pinConfigured: isPinConfigured(),
    authenticated: Boolean(s),
    username: s?.username ?? null,
    isAdmin: Boolean(s?.isAdmin),
    calibrated: s ? await calibrationState(s.identity) : null,
    prefs: s ? await loadPrefs(s.username) : null,
    storageReady: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
}

/**
 * `mode: 'create'` registra un usuario nuevo con PIN de 4 dígitos; `mode: 'login'` entra.
 * 5 intentos por IP y por usuario cada 15 minutos, y 30 al día.
 */
export async function POST(req: Request) {
  if (!isPinConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Las cuentas aún no están configuradas en el servidor.' }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { username?: unknown; pin?: unknown; mode?: unknown };
  const username = normalizeUsername(typeof body.username === 'string' ? body.username : '');
  const pin = typeof body.pin === 'string' ? body.pin : '';
  const mode = body.mode === 'create' ? 'create' : 'login';

  if (!USERNAME_PATTERN.test(username)) return NextResponse.json({ error: 'El usuario debe tener de 3 a 24 letras o números, sin espacios.' }, { status: 400 });
  if (!PIN_PATTERN.test(pin)) return NextResponse.json({ error: 'El PIN debe tener 4 números.' }, { status: 400 });

  const supabase = createSupabaseServiceClient();
  const limitKeys = [`ip:${clientIp(req)}`, `user:${username}`];
  for (const key of limitKeys) {
    const local = consumeLoginAttempt(key);
    const wait = local.allowed ? await consumeSharedLoginAttempt(supabase, key) : local.retryAfterSeconds;
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60);
      return NextResponse.json(
        { error: `Demasiados intentos. Vuelve a intentar en ${minutes > 90 ? `${Math.ceil(minutes / 60)} horas` : `${minutes} min`}.` },
        { status: 429, headers: { 'Retry-After': String(wait) } },
      );
    }
  }

  const { data: user, error: readError } = await supabase.from('reader_users').select('username, identity_hash, pin_hash, is_admin').eq('username', username).maybeSingle();
  if (readError) return NextResponse.json({ error: 'No se pudo consultar las cuentas. Inténtalo de nuevo.' }, { status: 500 });

  const now = new Date().toISOString();
  let identity: string;
  let isAdmin = false;

  if (mode === 'create') {
    if (user || username === adminUsername()) return NextResponse.json({ error: 'Ese usuario ya existe. Elige otro o entra con tu PIN.' }, { status: 409 });
    if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '9876'].includes(pin)) {
      return NextResponse.json({ error: 'Elige un PIN menos obvio (sin 1234 ni números repetidos).' }, { status: 400 });
    }
    identity = identityFor(username);
    const { error } = await supabase.from('reader_users').insert({ username, identity_hash: identity, pin_hash: pinHashFor(username, pin), display_name: username, last_seen_at: now });
    if (error) return NextResponse.json({ error: 'No se pudo crear tu cuenta. Inténtalo de nuevo.' }, { status: 500 });
  } else if (isAdminLogin(username, pin)) {
    // El editor entra con las credenciales del servidor; su fila guarda el PIN vigente y su identidad de siempre.
    identity = user?.identity_hash ?? identityFor(username);
    isAdmin = true;
    const { error } = await supabase.from('reader_users').upsert({ username, identity_hash: identity, pin_hash: pinHashFor(username, pin), display_name: username, is_admin: true, last_seen_at: now });
    if (error) return NextResponse.json({ error: 'No se pudo actualizar la sesión del editor.' }, { status: 500 });
  } else {
    if (!user || !safeEqual(user.pin_hash, pinHashFor(username, pin))) return NextResponse.json({ error: 'Usuario o PIN incorrectos.' }, { status: 401 });
    identity = user.identity_hash;
    const { error } = await supabase.from('reader_users').update({ last_seen_at: now }).eq('username', username);
    if (error) return NextResponse.json({ error: 'No se pudo registrar el inicio de sesión.' }, { status: 500 });
  }

  limitKeys.forEach(clearLoginAttempts);
  await Promise.all(limitKeys.map((key) => clearSharedLoginAttempts(supabase, key)));
  const res = NextResponse.json({
    authenticated: true,
    username,
    isAdmin,
    created: mode === 'create',
    calibrated: await calibrationState(identity),
    prefs: await loadPrefs(username),
  });
  res.cookies.set(SESSION_COOKIE, createSessionValue({ identity, username, isAdmin }), sessionCookieOptions);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return res;
}
