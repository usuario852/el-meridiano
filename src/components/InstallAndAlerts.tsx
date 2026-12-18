'use client';
import { useCallback, useEffect, useState } from 'react';
import { useModalOpen } from '@/hooks/useModalOpen';

/**
 * v1.5 · «Lleva El Meridiano en tu celular»: instalar la app (APK en Android, «Añadir a pantalla de
 * inicio» en iPhone) y activar los avisos (edición lista a las 06:45 y última hora).
 * En iPhone, Apple solo permite avisos cuando la app está instalada en la pantalla de inicio.
 */

type Platform = 'ios' | 'android' | 'desktop';
const APK_URL = '/descargas/el-meridiano.apk';
const DISMISS_KEY = 'meridiano:instalar-oculto';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

function detect(): { platform: Platform; standalone: boolean; pushSupported: boolean } {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { platform: ios ? 'ios' : android ? 'android' : 'desktop', standalone, pushSupported };
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type AlertState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'denied' | 'busy';

function useAlerts(platform: Platform, standalone: boolean, pushSupported: boolean) {
  const [state, setState] = useState<AlertState>('off');
  const refresh = useCallback(async () => {
    if (platform === 'ios' && !standalone) return setState('needs-install');
    if (!pushSupported || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    setState(sub ? 'on' : 'off');
  }, [platform, standalone, pushSupported]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = async () => {
    setState('busy');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return setState(perm === 'denied' ? 'denied' : 'off');
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) as BufferSource });
      const res = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
      setState(res.ok ? 'on' : 'off');
    } catch {
      setState('off');
    }
  };
  const disable = async () => {
    setState('busy');
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch('/api/push', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
      await sub.unsubscribe().catch(() => false);
    }
    setState('off');
  };
  return { state, enable, disable };
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 border-t border-rule py-3 first:border-t-0">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink font-head text-[14px] font-bold text-paper">{n}</span>
      <span className="pt-0.5 text-[16px] leading-[1.45] text-ink">{children}</span>
    </li>
  );
}

/** Hoja con las instrucciones de instalación y el interruptor de avisos. */
export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [env, setEnv] = useState<ReturnType<typeof detect> | null>(null);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [apk, setApk] = useState(false);
  useModalOpen(open);
  useEffect(() => {
    setEnv(detect());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  useEffect(() => {
    if (!open) return;
    void fetch(APK_URL, { method: 'HEAD' }).then((r) => setApk(r.ok)).catch(() => setApk(false));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const alerts = useAlerts(env?.platform ?? 'desktop', env?.standalone ?? false, env?.pushSupported ?? false);
  if (!open || !env) return null;

  return (
    <div className="fixed inset-0 z-[92] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={onClose}>
      <div
        className="modal-scroll max-h-[92dvh] w-full max-w-md rounded-t-sheet bg-paper-hi px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-[0_-14px_40px_rgba(0,0,0,0.22)] sm:rounded-modal sm:pt-5"
        onClick={(e) => e.stopPropagation()}
      >
        <i aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-[2px] bg-rule-2 sm:hidden" />
        <div className="flex items-center gap-3">
          <img src="/brand/icon-192.png" alt="" width={52} height={52} className="rounded-[12px]" />
          <div>
            <h2 id="install-title" className="m-0 font-head text-[21px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
              El Meridiano en tu celular
            </h2>
            <p className="m-0 text-[14px] text-muted">A pantalla completa y con avisos de la edición</p>
          </div>
        </div>

        {env.standalone ? (
          <p className="mt-4 mb-0 rounded-float bg-box px-4 py-3 text-[15px] text-ink">Ya tienes la app instalada.</p>
        ) : env.platform === 'ios' ? (
          <>
            <p className="mt-4 mb-1 font-head text-[15px] font-bold text-ink">En iPhone, con Safari, son 3 toques:</p>
            <ol className="m-0 list-none p-0">
              <Step n={1}>
                Toca el botón <b>Compartir</b>
                <svg viewBox="0 0 16 16" aria-label="(el cuadrado con la flecha hacia arriba)" className="mx-1 inline h-4 w-4 align-[-2px]" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M8 1.5v8M5 4.5l3-3 3 3M3.5 7.5v6h9v-6" />
                </svg>
                , abajo en la barra de Safari.
              </Step>
              <Step n={2}>
                Desliza y elige <b>«Añadir a pantalla de inicio»</b>.
              </Step>
              <Step n={3}>
                Toca <b>«Añadir»</b>. El ícono de El Meridiano aparece junto a tus apps.
              </Step>
            </ol>
            <p className="mt-1 mb-0 text-[13px] text-muted">Si usas Chrome en iPhone, abre esta página en Safari: Apple solo permite instalar desde ahí.</p>
          </>
        ) : env.platform === 'android' ? (
          <div className="mt-4 space-y-2">
            {apk ? (
              <a href={APK_URL} download className="pressable-editorial flex min-h-12 items-center justify-center rounded-cap bg-ink font-head text-[15px] font-bold text-paper">
                Descargar la app para Android
              </a>
            ) : null}
            {deferred ? (
              <button type="button" onClick={() => void deferred.prompt()} className="pressable-editorial min-h-12 w-full rounded-cap border border-rule-2 font-head text-[15px] font-bold text-ink">
                Instalar desde Chrome
              </button>
            ) : (
              <p className="m-0 text-[14px] leading-[1.45] text-ink-2">
                {apk ? 'O, en Chrome: menú ⋮ → «Instalar app».' : 'En Chrome: menú ⋮ → «Instalar app» o «Añadir a pantalla principal».'}
              </p>
            )}
            {apk ? <p className="m-0 text-[13px] leading-[1.45] text-muted">Al abrir el archivo, Android pedirá permitir «instalar apps de esta fuente» una sola vez.</p> : null}
          </div>
        ) : (
          <p className="mt-4 mb-0 text-[15px] leading-[1.45] text-ink-2">
            Abre <b>el-meridiano.vercel.app</b> en tu celular para instalarla. En la computadora, Chrome y Edge muestran un ícono de instalar en la barra de direcciones.
          </p>
        )}

        <div className="mt-5 border-t-[3px] border-ink pt-3">
          <p className="m-0 font-head text-[15px] font-bold text-ink">Avisos</p>
          <p className="mt-1 mb-3 text-[14px] leading-[1.45] text-ink-2">«Tu edición está lista» cada mañana a las 06:45 y «Última hora» solo para hechos muy grandes.</p>
          {alerts.state === 'needs-install' ? (
            <p className="m-0 rounded-float bg-box px-4 py-3 text-[14px] text-ink-2">Primero instala la app con los 3 pasos de arriba; luego ábrela desde su ícono y activa los avisos aquí.</p>
          ) : alerts.state === 'unsupported' ? (
            <p className="m-0 text-[14px] text-muted">Este navegador no admite avisos.</p>
          ) : alerts.state === 'denied' ? (
            <p className="m-0 text-[14px] text-muted">Bloqueaste los avisos para esta web. Actívalos en los ajustes del navegador y vuelve aquí.</p>
          ) : (
            <button
              type="button"
              disabled={alerts.state === 'busy'}
              onClick={() => void (alerts.state === 'on' ? alerts.disable() : alerts.enable())}
              className={`pressable-editorial min-h-12 w-full rounded-cap font-head text-[15px] font-bold disabled:opacity-50 ${alerts.state === 'on' ? 'border border-rule-2 text-ink' : 'bg-ink text-paper'}`}
            >
              {alerts.state === 'busy' ? 'Un momento…' : alerts.state === 'on' ? 'Avisos activados · desactivar' : 'Activar avisos'}
            </button>
          )}
        </div>

        <button type="button" onClick={onClose} className="mt-3 min-h-11 w-full font-head text-[14px] font-semibold text-muted underline underline-offset-2">
          Cerrar
        </button>
      </div>
    </div>
  );
}

/** Franja discreta en el celular (fuera de la app instalada) que abre la hoja. Se puede ocultar. */
export function InstallStrip({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const { platform, standalone } = detect();
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    setShow(platform !== 'desktop' && !standalone && !dismissed);
  }, []);
  if (!show) return null;
  return (
    <div className="install-strip">
      <img src="/brand/icon-192.png" alt="" width={36} height={36} className="rounded-[8px]" />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <b className="block font-head text-[14.5px] text-ink">Instala El Meridiano</b>
        <span className="block text-[13px] text-muted">Pantalla completa y avisos a las 06:45</span>
      </button>
      <button type="button" onClick={onOpen} className="pressable-editorial min-h-9 rounded-cap bg-ink px-4 font-head text-[13.5px] font-bold text-paper">
        Instalar
      </button>
      <button
        type="button"
        aria-label="Ocultar"
        onClick={() => {
          setShow(false);
          try {
            localStorage.setItem(DISMISS_KEY, '1');
          } catch {
            /* sin almacenamiento: se oculta solo en esta visita */
          }
        }}
        className="grid h-9 w-9 place-items-center text-muted"
      >
        ✕
      </button>
    </div>
  );
}
