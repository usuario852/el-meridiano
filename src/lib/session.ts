import 'server-only';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

/**
 * Cuentas de lector (v1.5): **usuario + PIN de 4 dígitos** (tabla `reader_users`).
 *
 * - `identity_hash` es la llave del historial (`user_telemetry`, `user_cognitive_state`); no cambia
 *   aunque el lector cambie su PIN. Para lectores nuevos es HMAC("id:" + usuario).
 * - `pin_hash` = HMAC(usuario + ":" + PIN). El PIN nunca se guarda.
 * - El editor es el usuario `ADMIN_USERNAME` (por defecto «editor») con `ADMIN_PERSONAL_PIN`; solo él
 *   consulta al analista. La cookie de sesión va firmada e incluye si es editor.
 * - Crear o entrar admite 5 intentos por IP y por usuario cada 15 minutos, y 30 al día.
 */

export const SESSION_COOKIE = 'meridiano_session';
const SESSION_DAYS = 90;
export const PIN_PATTERN = /^\d{4}$/;
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,24}$/;

function secret(): string | null {
  return process.env.PIN_HASH_SECRET || null;
}

export function isPinConfigured(): boolean {
  return Boolean(secret());
}

function hmac(value: string): string {
  return crypto.createHmac('sha256', secret()!).update(value).digest('hex');
}

/** Normaliza el usuario: minúsculas, sin espacios ni tildes. */
export function normalizeUsername(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.');
}

export function identityFor(username: string): string {
  return hmac(`id:${username}`);
}

export function pinHashFor(username: string, pin: string): string {
  return hmac(`${username}:${pin}`);
}

export function adminUsername(): string {
  return normalizeUsername(process.env.ADMIN_USERNAME || 'editor');
}

/** ¿Son estas credenciales las del editor configuradas en el servidor? */
export function isAdminLogin(username: string, pin: string): boolean {
  const adminPin = process.env.ADMIN_PERSONAL_PIN;
  if (!adminPin || !PIN_PATTERN.test(adminPin) || !secret()) return false;
  return username === adminUsername() && safeEqual(pinHashFor(username, pin), pinHashFor(username, adminPin));
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()!).update(`session:${payload}`).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export interface ReaderSessionData {
  identity: string;
  username: string;
  isAdmin: boolean;
}

export function createSessionValue(s: ReaderSessionData, now = Date.now()): string {
  const payload = [s.identity, Buffer.from(s.username).toString('base64url'), s.isAdmin ? '1' : '0', String(now + SESSION_DAYS * 86_400_000)].join('.');
  return `${payload}.${sign(payload)}`;
}

/** Devuelve la sesión de una cookie válida y vigente, o null (las cookies de versiones anteriores no valen). */
export function readSessionValue(value: string | undefined, now = Date.now()): ReaderSessionData | null {
  if (!value || !secret()) return null;
  const parts = value.split('.');
  if (parts.length !== 5) return null;
  const [identity, user64, admin, expiry, signature] = parts as [string, string, string, string, string];
  if (!/^[0-9a-f]{64}$/.test(identity)) return null;
  if (!safeEqual(signature, sign([identity, user64, admin, expiry].join('.')))) return null;
  if (!(Number(expiry) > now)) return null;
  return { identity, username: Buffer.from(user64, 'base64url').toString('utf8'), isAdmin: admin === '1' };
}

export async function currentSession(): Promise<ReaderSessionData | null> {
  const store = await cookies();
  return readSessionValue(store.get(SESSION_COOKIE)?.value);
}

/** Llave del historial del lector con sesión (compatibilidad con telemetría y perfil). */
export async function currentUserPinHash(): Promise<string | null> {
  return (await currentSession())?.identity ?? null;
}

/** Sesión del editor, o null para cualquier otro lector. */
export async function currentAdmin(): Promise<ReaderSessionData | null> {
  const s = await currentSession();
  return s?.isAdmin ? s : null;
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 86_400,
};

// Límite de intentos. La cuenta compartida vive en Postgres (`consume_login_attempt`, migración v3.1): un PIN de
// 4 dígitos tiene 10.000 combinaciones y en Vercel cada instancia tiene su propia memoria. La memoria queda como
// primera barrera y como respaldo si la base no responde.
const attempts = new Map<string, number[]>();
const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

export function consumeLoginAttempt(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_ATTEMPTS) {
    attempts.set(key, recent);
    return { allowed: false, retryAfterSeconds: Math.ceil((WINDOW_MS - (now - recent[0]!)) / 1000) };
  }
  recent.push(now);
  attempts.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearLoginAttempts(key: string): void {
  attempts.delete(key);
}

/** Cuenta un intento en la base, común a todas las instancias. Devuelve los segundos de espera (0 = permitido). */
export async function consumeSharedLoginAttempt(supabase: SupabaseClient, key: string): Promise<number> {
  const { data, error } = await supabase.rpc('consume_login_attempt', { p_key: hmac(`attempt:${key}`) });
  if (error) {
    console.error('[session] límite compartido no disponible, queda el de memoria:', error.message);
    return 0;
  }
  return typeof data === 'number' ? data : 0;
}

export async function clearSharedLoginAttempts(supabase: SupabaseClient, key: string): Promise<void> {
  await supabase.from('login_attempts').delete().eq('key_hash', hmac(`attempt:${key}`));
}

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}
