'use client';
import { useState } from 'react';
import type { SourceDivergenceItem } from '@/types/meridiano';
import { SourceHoverPeek } from '@/components/SourceHoverPeek';

function SourceLogo({ source, onOpenOriginal }: { source: SourceDivergenceItem; onOpenOriginal?: (s: SourceDivergenceItem) => void }) {
  const [failed, setFailed] = useState(false);
  const hasLogo = source.logoSlug.startsWith('/logos/') && !failed;
  return (
    <SourceHoverPeek
      source={source}
      onOpenOriginal={onOpenOriginal}
      className="pressable-editorial inline-flex h-7 items-center gap-1.5 border border-rule bg-paper px-2 hover:bg-box"
    >
      {hasLogo ? <img src={source.logoSlug} alt="" className="h-4 w-auto max-w-[72px] object-contain" onError={() => setFailed(true)} /> : null}
      <span className="font-head text-[13px] leading-[1.3] font-bold text-ink-2">{source.outletName.replace(/\s*\(.*\)$/, '')}</span>
      <span aria-hidden="true" className="type-meta">
        ↗
      </span>
    </SourceHoverPeek>
  );
}

/** Barra de fuentes originales con logos reales y Hover Peek (MD #2 §4.1, MD #3 §2.2). */
export function SourceLogoBar({
  sources,
  limit = 4,
  onOpenOriginal,
}: {
  sources: SourceDivergenceItem[];
  limit?: number;
  onOpenOriginal?: (s: SourceDivergenceItem) => void;
}) {
  const unique = [...new Map(sources.map((s) => [s.outletName.replace(/\s*\(.*\)$/, ''), s])).values()].slice(0, limit);
  if (!unique.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {unique.map((s) => (
        <SourceLogo key={s.url} source={s} onOpenOriginal={onOpenOriginal} />
      ))}
    </div>
  );
}
