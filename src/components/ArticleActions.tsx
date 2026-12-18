'use client';
import { useState } from 'react';
import { useReaderExtras } from '@/components/AppProviders';

/** Barra editorial de acciones en `/noticia/[slug]`: Guardar, Compartir y Tamaño de lectura. */
export function ArticleActions({ dossierId, title }: { dossierId: string; title: string }) {
  const { isBookmarked, toggleBookmark, fontScale, setFontScale } = useReaderExtras();
  const [shared, setShared] = useState(false);
  const saved = isBookmarked(dossierId);

  const share = async () => {
    const url = window.location.href;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // El usuario canceló o el navegador bloqueó share; cae a copiar enlace.
      }
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    setShared(true);
    setTimeout(() => setShared(false), 2000);
  };

  return (
    <div className="my-4 flex flex-wrap items-center gap-2 border-y border-rule py-2.5">
      <button
        type="button"
        aria-pressed={saved}
        onClick={() => void toggleBookmark(dossierId)}
        className={`pressable-editorial inline-flex min-h-10 items-center gap-1.5 rounded-cap border px-3.5 font-head text-[13.5px] font-semibold ${
          saved ? 'border-ink bg-ink text-paper' : 'border-rule-2 text-ink hover:bg-box'
        }`}
      >
        <svg viewBox="0 0 16 16" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
          <path d="M3.5 2.5h9v11.5L8 11l-4.5 3V2.5z" />
        </svg>
        {saved ? 'Guardada' : 'Guardar'}
      </button>

      <button
        type="button"
        onClick={() => void share()}
        className="pressable-editorial inline-flex min-h-10 items-center gap-1.5 rounded-cap border border-rule-2 px-3.5 font-head text-[13.5px] font-semibold text-ink hover:bg-box"
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
          <path d="M8 2v7.5M5 5l3-3 3 3M3 9.5v4h10v-4" />
        </svg>
        {shared ? 'Enlace copiado ✓' : 'Compartir'}
      </button>

      <button
        type="button"
        aria-pressed={fontScale === 'large'}
        onClick={() => setFontScale(fontScale === 'large' ? 'normal' : 'large')}
        className="pressable-editorial ml-auto inline-flex min-h-10 items-center rounded-cap border border-rule-2 px-3 font-head text-[13px] font-bold text-ink hover:bg-box"
        title="Alternar tamaño de letra"
      >
        {fontScale === 'large' ? 'A− Normal' : 'A+ Grande'}
      </button>
    </div>
  );
}
