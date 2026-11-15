import manifest from '../../public/logos/manifest.json';

/**
 * Resuelve la ruta real de un logo. La spec fija extensiones (`/logos/ft.svg`, `/logos/gestion.png`)
 * pero `scripts/fetch-logos.ts` guarda el formato que la fuente oficial ofrece. Esta función busca en
 * `public/logos/manifest.json` el mismo slug con cualquier extensión disponible.
 * Devuelve `null` si no hay logo verificado: la UI muestra entonces el nombre del medio en texto.
 */
type ManifestEntry = { primary: string; files: Record<string, string> };
const LOGOS = (manifest as { logos: Record<string, ManifestEntry>; clubs: Record<string, ManifestEntry> }).logos;
const CLUBS = (manifest as { clubs: Record<string, ManifestEntry> }).clubs;

export function resolveLogoPath(specPath: string): string | null {
  const file = specPath.split('/').pop() ?? '';
  const dot = file.lastIndexOf('.');
  const slug = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot + 1) : '';
  const entry = LOGOS[slug];
  if (!entry) return null;
  return entry.files[ext] ?? entry.files.svg ?? entry.files.png ?? entry.primary;
}

export function logoForSlug(slug: string): string | null {
  return LOGOS[slug]?.primary ?? null;
}

/** Escudo de un club de Liga 1 (descargado desde ESPN) por nombre visible. */
export function clubCrest(displayName: string): string | null {
  const slug = displayName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return CLUBS[slug]?.primary ?? null;
}
