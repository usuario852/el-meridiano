'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { HeadlineCognitiveFormat, UserCognitiveProfile } from '@/types/meridiano';

interface SessionState {
  loaded: boolean;
  pinConfigured: boolean;
  authenticated: boolean;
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
  login: (pin: string) => Promise<string | null>;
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
  const [session, setSession] = useState<SessionState>({ loaded: false, pinConfigured: false, authenticated: false, calibrated: null, storageReady: false });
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
    async (pin: string) => {
      const res = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string; calibrated?: boolean | null };
      if (!res.ok) return json.error ?? `HTTP ${res.status}`;
      setSession((s) => ({ ...s, authenticated: true, calibrated: json.calibrated ?? null }));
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
    setSession((s) => ({ ...s, authenticated: false, calibrated: null }));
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

/** Diálogo de PIN de 4 dígitos. */
export function PinDialog() {
  const { pinRequest, closePinRequest, login, pinConfigured } = useReaderSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pinRequest) return;
    setPin('');
    setError(null);
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePinRequest();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinRequest, closePinRequest]);

  if (!pinRequest) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(17,17,17,0.55)] p-4" role="dialog" aria-modal="true" aria-labelledby="pin-title" onClick={closePinRequest}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await login(pin));
          setBusy(false);
        }}
        className="overlay-surface w-full max-w-sm border border-ink p-5"
      >
        <p id="pin-title" className="font-head text-[13px] leading-[1.3] font-bold text-eco">
          PIN personal
        </p>
        <p className="type-deck mt-2 text-ink">{pinRequest.reason}</p>
        {pinConfigured ? (
          <>
            <input
              ref={inputRef}
              inputMode="numeric"
              autoComplete="current-password"
              pattern="\d{4}"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              aria-label="PIN de 4 dígitos"
              className="tabular mt-4 h-11 w-full border border-ink bg-paper text-center text-[24px] tracking-[0.6em] text-ink outline-none"
            />
            {error ? <p className="type-meta mt-2 text-down">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={closePinRequest} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-rule px-3 py-2 text-ink-2">
                Cancelar
              </button>
              <button type="submit" disabled={pin.length !== 4 || busy} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-ink bg-ink px-3 py-2 text-paper disabled:opacity-40">
                {busy ? 'Verificando…' : 'Entrar'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="type-meta mt-3">El servidor aún no tiene PIN configurado (ADMIN_PERSONAL_PIN en .env.local).</p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={closePinRequest} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-rule px-3 py-2 text-ink-2">
                Cerrar
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
