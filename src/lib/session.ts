import 'server-only';
import crypto from 'crypto';
import { cookies } from 'next/headers';

/**
 * Identidad por PIN (v1.3.1): cada lector crea su propio PIN de 6 dígitos (1 millón de
 * combinaciones). Nunca se guarda el PIN: `user_pin_hash = HMAC-SHA256(pin, PIN_HASH_SECRET)`,
 * calculado solo en el servidor, es la llave de `reader_accounts`, `user_telemetry` y
 * `user_cognitive_state`. El editor es quien usa `ADMIN_PERSONAL_PIN`: solo él consulta al analista.
 * La sesión es una cookie httpOnly firmada; crear o entrar admite 5 intentos por IP cada 15 minutos.
 */

export const SESSION_COOKIE = 'meridiano_session';
const SESSION_DAYS = 60;
export const PIN_PATTERN = /^\d{6}$/;

function secret(): string | null {
  return process.env.PIN_HASH_SECRET || null;
}

/** Las cuentas funcionan con solo el secreto; el PIN de editor es opcional. */
export function isPinConfigured(): boolean {
  return Boolean(secret());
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

/** ¿Este hash es el del editor? (el único con acceso a las preguntas al analista). */
export function isAdminHash(userPinHash: string | null): boolean {
  const adminPin = process.env.ADMIN_PERSONAL_PIN;
  if (!userPinHash || !adminPin || !secret() || !PIN_PATTERN.test(adminPin)) return false;
  return safeEqual(userPinHash, hashPin(adminPin));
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
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  if (!safeEqual(signature, sign(`${hash}.${expiry}`))) return null;
  if (!(Number(expiry) > now)) return null;
  return hash;
}

export async function currentUserPinHash(): Promise<string | null> {
  const store = await cookies();
  return readSessionValue(store.get(SESSION_COOKIE)?.value);
}

/** Hash de la sesión actual solo si es el editor; null para cualquier otro lector. */
export async function currentAdminPinHash(): Promise<string | null> {
  const hash = await currentUserPinHash();
  return isAdminHash(hash) ? hash : null;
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
