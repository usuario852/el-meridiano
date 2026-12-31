'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PinDialog, ReaderSessionProvider, useReaderSession } from '@/components/ReaderSession';
import { TerminalProvider } from '@/components/TerminalContext';
import { DayOneCalibrationModal } from '@/components/DayOneCalibrationModal';
import { InstallSheet } from '@/components/InstallAndAlerts';
import { MobileSectionBar } from '@/components/MobileSectionBar';

// ---------------------------------------------------------------------------
// Guardados («Leer después»), «Siguiendo» (Para ti) y Lectura Offline Real
// ---------------------------------------------------------------------------
const BOOKMARKS_KEY = 'meridiano:guardados';
const FOLLOWS_KEY = 'meridiano:siguiendo';
const FONT_SCALE_KEY = 'meridiano:lectura-escala';
const OFFLINE_META_KEY = 'meridiano:offline-fecha';
const OFFLINE_CACHE_NAME = 'meridiano-offline-v4';

export type FontScale = 'normal' | 'large';
export type OfflineStatus = 'idle' | 'saving' | 'ready' | 'error';

export interface ReaderFollowItem {
  kind: 'tag' | 'region' | 'section' | 'team';
  slug: string;
  label: string;
}

interface ReaderExtrasValue {
  bookmarkIds: string[];
  isBookmarked: (dossierId: string) => boolean;
  toggleBookmark: (dossierId: string) => Promise<boolean>;
  follows: ReaderFollowItem[];
  isFollowing: (kind: ReaderFollowItem['kind'], slug: string) => boolean;
  toggleFollow: (item: ReaderFollowItem) => Promise<boolean>;
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
  openInstallSheet: () => void;
  isOnline: boolean;
  offlineStatus: OfflineStatus;
  offlineSavedAt: string | null;
  downloadEditionOffline: () => Promise<boolean>;
}

const ExtrasCtx = createContext<ReaderExtrasValue | null>(null);

function readLocalBookmarks(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalBookmarks(ids: string[]) {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(ids.slice(0, 60)));
  } catch {}
}

function followKey(item: Pick<ReaderFollowItem, 'kind' | 'slug'>): string {
  return `${item.kind}:${item.slug.toLowerCase()}`;
}

function readLocalFollows(): ReaderFollowItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FOLLOWS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is ReaderFollowItem =>
        Boolean(x) && typeof x.kind === 'string' && typeof x.slug === 'string' && typeof x.label === 'string',
    );
  } catch {
    return [];
  }
}

function writeLocalFollows(items: ReaderFollowItem[]) {
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {}
}

function ReaderExtrasProvider({ children }: { children: ReactNode }) {
  const { authenticated, loaded } = useReaderSession();
  const [bookmarkIds, setBookmarkIds] = useState<string[]>([]);
  const [follows, setFollows] = useState<ReaderFollowItem[]>([]);
  const [fontScale, setFontScaleState] = useState<FontScale>('normal');
  const [installOpen, setInstallOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>('idle');
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);

  // Carga inicial desde localStorage + conectividad + escala de lectura.
  useEffect(() => {
    setBookmarkIds(readLocalBookmarks());
    setFollows(readLocalFollows());
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    try {
      const saved = localStorage.getItem(FONT_SCALE_KEY);
      if (saved === 'large') {
        setFontScaleState('large');
        document.documentElement.dataset.readScale = 'large';
      }
      const savedOffline = localStorage.getItem(OFFLINE_META_KEY);
      if (savedOffline) {
        setOfflineSavedAt(savedOffline);
        setOfflineStatus('ready');
      }
    } catch {}
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Escucha el evento global `meridiano:instalar` desde cualquier cabecera o pie.
  useEffect(() => {
    const open = () => setInstallOpen(true);
    window.addEventListener('meridiano:instalar', open);
    return () => window.removeEventListener('meridiano:instalar', open);
  }, []);

  // Sincroniza guardados y temas seguidos con Supabase cuando el lector tiene sesión activa.
  useEffect(() => {
    if (!loaded || !authenticated) return;
    let active = true;
    void fetch('/api/bookmarks', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { ids?: string[] } | null) => {
        if (!active || !json?.ids) return;
        const local = readLocalBookmarks();
        const merged = [...new Set([...json.ids, ...local])].slice(0, 60);
        setBookmarkIds(merged);
        writeLocalBookmarks(merged);
        const remote = new Set(json.ids);
        for (const id of local) {
          if (!remote.has(id)) {
            void fetch('/api/bookmarks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dossierId: id }) }).catch(() => {});
          }
        }
      })
      .catch(() => {});

    void fetch('/api/follows', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { follows?: ReaderFollowItem[] } | null) => {
        if (!active || !json?.follows) return;
        const local = readLocalFollows();
        const map = new Map<string, ReaderFollowItem>();
        for (const f of [...json.follows, ...local]) map.set(followKey(f), f);
        const merged = [...map.values()].slice(0, 40);
        setFollows(merged);
        writeLocalFollows(merged);
        const remoteKeys = new Set(json.follows.map(followKey));
        for (const f of local) {
          if (!remoteKeys.has(followKey(f))) {
            void fetch('/api/follows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }).catch(() => {});
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [authenticated, loaded]);

  const setFontScale = useCallback((scale: FontScale) => {
    setFontScaleState(scale);
    document.documentElement.dataset.readScale = scale;
    try {
      localStorage.setItem(FONT_SCALE_KEY, scale);
    } catch {}
  }, []);

  const isBookmarked = useCallback((dossierId: string) => bookmarkIds.includes(dossierId), [bookmarkIds]);

  const toggleBookmark = useCallback(
    async (dossierId: string): Promise<boolean> => {
      const exists = bookmarkIds.includes(dossierId);
      const next = exists ? bookmarkIds.filter((x) => x !== dossierId) : [dossierId, ...bookmarkIds].slice(0, 60);
      setBookmarkIds(next);
      writeLocalBookmarks(next);
      if (authenticated) {
        void fetch('/api/bookmarks', {
          method: exists ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dossierId }),
        }).catch(() => {});
      }
      return !exists;
    },
    [bookmarkIds, authenticated],
  );

  const isFollowing = useCallback(
    (kind: ReaderFollowItem['kind'], slug: string) => follows.some((f) => followKey(f) === followKey({ kind, slug })),
    [follows],
  );

  const toggleFollow = useCallback(
    async (item: ReaderFollowItem): Promise<boolean> => {
      const k = followKey(item);
      const exists = follows.some((f) => followKey(f) === k);
      const next = exists ? follows.filter((f) => followKey(f) !== k) : [item, ...follows].slice(0, 40);
      setFollows(next);
      writeLocalFollows(next);
      if (authenticated) {
        void fetch('/api/follows', {
          method: exists ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        }).catch(() => {});
      }
      return !exists;
    },
    [follows, authenticated],
  );

  const downloadEditionOffline = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('caches' in window)) {
      setOfflineStatus('error');
      return false;
    }
    setOfflineStatus('saving');
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_NAME);
      const urls = [
        '/',
        '/en-vivo',
        '/normas',
        '/para-ti',
        '/seccion/peru',
        '/seccion/regiones',
        '/seccion/economia',
        '/seccion/geopolitica',
        '/api/dossiers?limit=40&mode=recent',
        '/api/dossiers?limit=30&mode=live',
      ];
      await Promise.allSettled(
        urls.map(async (u) => {
          const res = await fetch(u, { cache: 'no-cache' });
          if (!res.ok) return;
          await cache.put(u, res.clone());
          if (u.startsWith('/api/')) return;
          // La página sin su código abre, pero no responde: se pide todo lo que nombra y el service worker lo guarda.
          const files = new Set((await res.text()).match(/\/_next\/static\/[\w./%()[\]~-]+\.(?:js|css|woff2)/g) ?? []);
          await Promise.allSettled([...files].map((f) => fetch(f)));
        }),
      );
      const stamp = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
      setOfflineSavedAt(stamp);
      setOfflineStatus('ready');
      try {
        localStorage.setItem(OFFLINE_META_KEY, stamp);
      } catch {}
      return true;
    } catch {
      setOfflineStatus('error');
      return false;
    }
  }, []);

  const openInstallSheet = useCallback(() => setInstallOpen(true), []);

  const value = useMemo<ReaderExtrasValue>(
    () => ({
      bookmarkIds,
      isBookmarked,
      toggleBookmark,
      follows,
      isFollowing,
      toggleFollow,
      fontScale,
      setFontScale,
      openInstallSheet,
      isOnline,
      offlineStatus,
      offlineSavedAt,
      downloadEditionOffline,
    }),
    [
      bookmarkIds,
      isBookmarked,
      toggleBookmark,
      follows,
      isFollowing,
      toggleFollow,
      fontScale,
      setFontScale,
      openInstallSheet,
      isOnline,
      offlineStatus,
      offlineSavedAt,
      downloadEditionOffline,
    ],
  );

  return (
    <ExtrasCtx.Provider value={value}>
      {!isOnline ? (
        <div role="status" className="border-b border-rule bg-box px-4 py-1.5 text-center font-head text-[12.5px] font-semibold text-ink">
          Sin conexión a internet · Estás leyendo la edición guardada en tu dispositivo
        </div>
      ) : null}
      {children}
      <MobileSectionBar />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
      <DayOneCalibrationModal />
      <PinDialog />
    </ExtrasCtx.Provider>
  );
}

export function useReaderExtras(): ReaderExtrasValue {
  const ctx = useContext(ExtrasCtx);
  if (!ctx) throw new Error('useReaderExtras requiere <AppProviders>');
  return ctx;
}

/** Proveedores y capa de app persistente (sesión, guardados, siguiendo, offline, barra móvil y modales globales). */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ReaderSessionProvider>
      <TerminalProvider>
        <ReaderExtrasProvider>{children}</ReaderExtrasProvider>
      </TerminalProvider>
    </ReaderSessionProvider>
  );
}
