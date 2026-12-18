'use client';
import { useReaderExtras, type ReaderFollowItem } from '@/components/AppProviders';

/** Botón editorial sobrio para seguir una sección, tema, región o equipo en «Para ti». */
export function FollowButton({
  kind,
  slug,
  label,
  compact = false,
}: ReaderFollowItem & { compact?: boolean }) {
  const { isFollowing, toggleFollow } = useReaderExtras();
  const active = isFollowing(kind, slug);

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => void toggleFollow({ kind, slug, label })}
      className={`pressable-editorial inline-flex items-center gap-1.5 rounded-cap border font-head font-bold whitespace-nowrap ${
        compact ? 'min-h-8 px-2.5 text-[12.5px]' : 'min-h-10 px-3.5 text-[13.5px]'
      } ${
        active
          ? 'border-ink bg-ink text-paper'
          : 'border-rule-2 bg-transparent text-ink hover:bg-box'
      }`}
    >
      <span aria-hidden="true">{active ? '✓' : '+'}</span>
      <span>{active ? 'Siguiendo' : `Seguir ${compact ? '' : label}`.trim()}</span>
    </button>
  );
}
