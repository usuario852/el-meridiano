import 'server-only';
import crypto from 'crypto';
import { cookies } from 'next/headers';

/**
 * Identidad por PIN (MD #1 v1.1): un PIN de 4 dígitos tiene 10.000 combinaciones, así que nunca se
 * guarda ni se compara un hash simple. `user_pin_hash = HMAC-SHA256(pin, PIN_HASH_SECRET)`, calculado
 * solo en el servidor. La sesión es una cookie httpOnly firmada; el login admite 5 intentos por IP
 * cada 15 minutos.
 */

export const SESSION_COOKIE = 'meridiano_session';
const SESSION_DAYS = 30;

function secret(): string | null {
  return process.env.PIN_HASH_SECRET || null;
}

export function isPinConfigured(): boolean {
  return Boolean(process.env.ADMIN_PERSONAL_PIN && /^\d{4}$/.test(process.env.ADMIN_PERSONAL_PIN) && secret());
}

export function hashPin(pin: string): string {
  return crypto.createHmac('sha256', secret()!).update(pin).digest('hex');
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()!).update(`session:${payload}`).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function verifyPin(pin: string): boolean {
  const expected = process.env.ADMIN_PERSONAL_PIN;
  if (!expected || !secret() || !/^\d{4}$/.test(pin)) return false;
  return safeEqual(hashPin(pin), hashPin(expected));
}

export function createSessionValue(userPinHash: string, now = Date.now()): string {
  const payload = `${userPinHash}.${now + SESSION_DAYS * 86_400_000}`;
  return `${payload}.${sign(payload)}`;
}

/** Devuelve el `user_pin_hash` de una cookie válida y vigente, o null. */
export function readSessionValue(value: string | undefined, now = Date.now()): string | null {
  if (!value || !secret()) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [hash, expiry, signature] = parts as [string, string, string];
  if (!safeEqual(signature, sign(`${hash}.${expiry}`))) return null;
  if (!(Number(expiry) > now)) return null;
  // Si el PIN cambió, las sesiones del PIN anterior dejan de valer.
  const expected = process.env.ADMIN_PERSONAL_PIN;
  if (!expected || hash !== hashPin(expected)) return null;
  return hash;
}

export async function currentUserPinHash(): Promise<string | null> {
  const store = await cookies();
  return readSessionValue(store.get(SESSION_COOKIE)?.value);
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 86_400,
};

// Límite de intentos: memoria del proceso. En Vercel cada instancia lleva su cuenta, lo que basta
// para frenar la fuerza bruta de un solo lector; no es un límite global distribuido.
const attempts = new Map<string, number[]>();
const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

export function consumeLoginAttempt(ip: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_ATTEMPTS) {
    attempts.set(ip, recent);
    return { allowed: false, retryAfterSeconds: Math.ceil((WINDOW_MS - (now - recent[0]!)) / 1000) };
  }
  recent.push(now);
  attempts.set(ip, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearLoginAttempts(ip: string): void {
  attempts.delete(ip);
}

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}
