'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { HeadlineCognitiveFormat, UserCognitiveProfile } from '@/types/meridiano';
import { useModalOpen } from '@/hooks/useModalOpen';

interface SessionState {
  loaded: boolean;
  pinConfigured: boolean;
  authenticated: boolean;
  /** Solo el editor ve y usa al analista. */
  isAdmin: boolean;
  calibrated: boolean | null;
  storageReady: boolean;
}

interface ProfileState {
  profile: UserCognitiveProfile;
  tagScores: Record<string, number>;
  formatWeights: Record<HeadlineCognitiveFormat, number>;
}

interface ReaderSessionValue extends SessionState {
  profile: ProfileState | null;
  profileError: string | null;
  login: (pin: string, mode?: 'login' | 'create') => Promise<string | null>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  markCalibrated: () => void;
  /** Abre el diálogo de PIN; `then` se ejecuta tras iniciar sesión. */
  requestPin: (reason: string, then?: () => void) => void;
  pinRequest: { reason: string } | null;
  closePinRequest: () => void;
}

const Ctx = createContext<ReaderSessionValue | null>(null);

/** Sesión del lector por PIN (cookie httpOnly firmada en el servidor) y su perfil de Doble Eje. */
export function ReaderSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ loaded: false, pinConfigured: false, authenticated: false, isAdmin: false, calibrated: null, storageReady: false });
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [pinRequest, setPinRequest] = useState<{ reason: string } | null>(null);
  const afterLogin = useRef<(() => void) | null>(null);

  const refreshProfile = useCallback(async () => {
    const res = await fetch('/api/profile', { cache: 'no-store' }).catch(() => null);
    if (!res) return setProfileError('Sin conexión con el servidor');
    const json = (await res.json().catch(() => ({}))) as Partial<ProfileState> & { error?: string };
    if (!res.ok || !json.profile) {
      setProfile(null);
      setProfileError(json.error ?? `HTTP ${res.status}`);
      return;
    }
    setProfile({ profile: json.profile, tagScores: json.tagScores ?? {}, formatWeights: json.formatWeights! });
    setProfileError(null);
  }, []);

  useEffect(() => {
    void fetch('/api/session', { cache: 'no-store' })
      .then((r) => r.json() as Promise<Omit<SessionState, 'loaded'>>)
      .then((s) => {
        setSession({ ...s, loaded: true });
        if (s.authenticated) void refreshProfile();
      })
      .catch(() => setSession((s) => ({ ...s, loaded: true })));
  }, [refreshProfile]);

  const login = useCallback(
    async (pin: string, mode: 'login' | 'create' = 'login') => {
      const res = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, mode }) }).catch(() => null);
      if (!res) return 'Sin conexión. Inténtalo de nuevo.';
      const json = (await res.json().catch(() => ({}))) as { error?: string; calibrated?: boolean | null; isAdmin?: boolean };
      if (!res.ok) return json.error ?? `Error ${res.status}`;
      setSession((s) => ({ ...s, authenticated: true, isAdmin: Boolean(json.isAdmin), calibrated: json.calibrated ?? null }));
      setPinRequest(null);
      void refreshProfile();
      afterLogin.current?.();
      afterLogin.current = null;
      return null;
    },
    [refreshProfile],
  );

  const logout = useCallback(async () => {
    await fetch('/api/session', { method: 'DELETE' }).catch(() => null);
    setSession((s) => ({ ...s, authenticated: false, isAdmin: false, calibrated: null }));
    setProfile(null);
  }, []);

  const requestPin = useCallback(
    (reason: string, then?: () => void) => {
      if (session.authenticated) return then?.();
      afterLogin.current = then ?? null;
      setPinRequest({ reason });
    },
    [session.authenticated],
  );

  const value = useMemo<ReaderSessionValue>(
    () => ({
      ...session,
      profile,
      profileError,
      login,
      logout,
      refreshProfile,
      markCalibrated: () => setSession((s) => ({ ...s, calibrated: true })),
      requestPin,
      pinRequest,
      closePinRequest: () => {
        afterLogin.current = null;
        setPinRequest(null);
      },
    }),
    [session, profile, profileError, login, logout, refreshProfile, requestPin, pinRequest],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReaderSession(): ReaderSessionValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useReaderSession requiere <ReaderSessionProvider>');
  return value;
}

/**
 * Diálogo de cuenta (v1.3.1): «Entrar» con tu PIN de 6 dígitos o «Crear mi PIN». El PIN solo
 * personaliza la portada y guarda tu historial de lectura; la web se lee igual sin él.
 * En el celular es una hoja inferior con el teclado numérico del sistema.
 */
export function PinDialog() {
  const { pinRequest, closePinRequest, login, pinConfigured } = useReaderSession();
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [keyboard, setKeyboard] = useState(0);
  useModalOpen(Boolean(pinRequest));

  // iPhone: el teclado tapa lo que está fijo abajo; la hoja sube lo que mide el teclado.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!pinRequest || !vv) return;
    const update = () => setKeyboard(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      setKeyboard(0);
    };
  }, [pinRequest]);

  useEffect(() => {
    if (!pinRequest) return;
    setPin('');
    setConfirm('');
    setError(null);
    setMode('login');
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePinRequest();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [pinRequest, closePinRequest]);

  if (!pinRequest) return null;
  const ready = pin.length === 6 && (mode === 'login' || confirm.length === 6);
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);
  const field =
    'num mt-1 h-14 w-full rounded-float border border-rule-2 bg-paper text-center font-head text-[28px] font-bold tracking-[0.45em] text-ink outline-none focus:border-ink';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-title"
      onClick={closePinRequest}
      style={keyboard ? { paddingBottom: keyboard } : undefined}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (mode === 'create' && pin !== confirm) return setError('Los dos PIN no coinciden.');
          setBusy(true);
          setError(await login(pin, mode));
          setBusy(false);
        }}
        className="w-full max-w-sm rounded-t-sheet bg-paper-hi px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-[0_-14px_40px_rgba(0,0,0,0.22)] sm:rounded-modal sm:pt-5"
      >
        <i aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-[2px] bg-rule-2 sm:hidden" />
        <h2 id="pin-title" className="m-0 font-head text-[22px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
          {mode === 'login' ? 'Entra con tu PIN' : 'Crea tu PIN'}
        </h2>
        <p className="mt-1.5 mb-0 text-[15px] leading-[1.4] text-ink-2">{pinRequest.reason}</p>

        {pinConfigured ? (
          <>
            <div role="tablist" aria-label="Cuenta" className="mt-4 grid grid-cols-2 rounded-cap border border-rule-2 p-0.5">
              {(
                [
                  ['login', 'Ya tengo PIN'],
                  ['create', 'Crear mi PIN'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => {
                    setMode(key);
                    setError(null);
                    setConfirm('');
                    inputRef.current?.focus();
                  }}
                  className={`instant min-h-10 rounded-cap font-head text-[14px] font-semibold ${mode === key ? 'bg-ink text-paper' : 'text-ink-2'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="mt-4 block font-head text-[13px] font-bold text-ink-2">
              {mode === 'login' ? 'Tu PIN de 6 números' : 'Elige 6 números'}
              <input
                ref={inputRef}
                type="password"
                inputMode="numeric"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                pattern="[0-9]{6}"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(digits(e.target.value))}
                className={field}
              />
            </label>
            {mode === 'create' ? (
              <label className="mt-3 block font-head text-[13px] font-bold text-ink-2">
                Repítelo
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(digits(e.target.value))}
                  className={field}
                />
              </label>
            ) : null}
            {mode === 'create' ? (
              <p className="mt-2 mb-0 text-[13px] leading-[1.4] text-muted">Guárdalo bien: es tu única llave y no se puede recuperar.</p>
            ) : null}
            {error ? (
              <p role="alert" className="mt-3 mb-0 text-[14px] text-down">
                {error}
              </p>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={closePinRequest} className="pressable-editorial min-h-12 flex-1 rounded-cap border border-rule-2 font-head text-[15px] font-bold text-ink">
                Ahora no
              </button>
              <button type="submit" disabled={!ready || busy} className="pressable-editorial min-h-12 flex-[1.4] rounded-cap bg-ink font-head text-[15px] font-bold text-paper disabled:opacity-40">
                {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Crear y entrar'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-3 mb-0 text-[14px] text-muted">Las cuentas aún no están disponibles en este servidor.</p>
            <button type="button" onClick={closePinRequest} className="mt-4 min-h-12 w-full rounded-cap border border-rule-2 font-head text-[15px] font-bold text-ink">
              Cerrar
            </button>
          </>
        )}
      </form>
    </div>
  );
}
