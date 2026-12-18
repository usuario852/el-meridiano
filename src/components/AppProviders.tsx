'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PinDialog, ReaderSessionProvider, useReaderSession } from '@/components/ReaderSession';
import { TerminalProvider } from '@/components/TerminalContext';
import { DayOneCalibrationModal } from '@/components/DayOneCalibrationModal';
import { InstallSheet } from '@/components/InstallAndAlerts';
import { MobileSectionBar } from '@/components/MobileSectionBar';

// ---------------------------------------------------------------------------
// Guardados («Leer después») sincronizados con Supabase + respaldo localStorage
// ---------------------------------------------------------------------------
const BOOKMARKS_KEY = 'meridiano:guardados';
const FONT_SCALE_KEY = 'meridiano:lectura-escala';

export type FontScale = 'normal' | 'large';

interface ReaderExtrasValue {
  bookmarkIds: string[];
  isBookmarked: (dossierId: string) => boolean;
  toggleBookmark: (dossierId: string) => Promise<boolean>;
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
  openInstallSheet: () => void;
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

function ReaderExtrasProvider({ children }: { children: ReactNode }) {
  const { authenticated, loaded } = useReaderSession();
  const [bookmarkIds, setBookmarkIds] = useState<string[]>([]);
  const [fontScale, setFontScaleState] = useState<FontScale>('normal');
  const [installOpen, setInstallOpen] = useState(false);

  // Carga inicial desde localStorage + escala de lectura.
  useEffect(() => {
    setBookmarkIds(readLocalBookmarks());
    try {
      const saved = localStorage.getItem(FONT_SCALE_KEY);
      if (saved === 'large') {
        setFontScaleState('large');
        document.documentElement.dataset.readScale = 'large';
      }
    } catch {}
  }, []);

  // Escucha el evento global `meridiano:instalar` desde cualquier cabecera o pie.
  useEffect(() => {
    const open = () => setInstallOpen(true);
    window.addEventListener('meridiano:instalar', open);
    return () => window.removeEventListener('meridiano:instalar', open);
  }, []);

  // Sincroniza guardados con Supabase cuando el lector tiene sesión activa.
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
        // Sube a Supabase cualquier nota guardada antes de iniciar sesión.
        const remote = new Set(json.ids);
        for (const id of local) {
          if (!remote.has(id)) {
            void fetch('/api/bookmarks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dossierId: id }) }).catch(() => {});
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

  const openInstallSheet = useCallback(() => setInstallOpen(true), []);

  const value = useMemo<ReaderExtrasValue>(
    () => ({ bookmarkIds, isBookmarked, toggleBookmark, fontScale, setFontScale, openInstallSheet }),
    [bookmarkIds, isBookmarked, toggleBookmark, fontScale, setFontScale, openInstallSheet],
  );

  return (
    <ExtrasCtx.Provider value={value}>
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

/** Proveedores y capa de app persistente (sesión, guardados, barra móvil y modales globales). */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ReaderSessionProvider>
      <TerminalProvider>
        <ReaderExtrasProvider>{children}</ReaderExtrasProvider>
      </TerminalProvider>
    </ReaderSessionProvider>
  );
}
