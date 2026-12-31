/**
 * Reglas que comparten el servidor y el navegador. Aquí no puede entrar nada que dependa de Node: importar
 * `edition-rules` desde un componente empaquetaba `crypto` completo (325 KB) en cada página.
 */
import type { DossierSemaform } from '@/types/meridiano';

/** Slug estable y legible para la URL canónica `/noticia/[slug]` (termina con 8 hex del UUID). */
export function dossierSlug(headlineEs: string, id: string): string {
  const base = headlineEs
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/, '');
  const shortId = id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
  return `${base || 'nota'}-${shortId}`;
}

/**
 * v2.0: la gran portada sale de hechos confirmados por 2+ medios Y recientes (≤ 26 h) si los hay,
 * para que una nota vieja de ayer nunca desplace las noticias principales de hoy.
 */
export function leadCandidates<T extends Pick<DossierSemaform, 'sourceMatrix' | 'firstReportedAt'>>(dossiers: T[], nowMs = Date.now()): T[] {
  const confirmed = dossiers.filter((d) => new Set((d.sourceMatrix ?? []).map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size >= 2);
  const pool = confirmed.length ? confirmed : dossiers;
  const fresh = pool.filter((d) => {
    const t = d.firstReportedAt ? Date.parse(d.firstReportedAt) : NaN;
    return !Number.isFinite(t) || nowMs - t <= 26 * 3_600_000;
  });
  return fresh.length ? fresh : pool;
}

/** Las breves llegan a la portada sin el párrafo original de sus fuentes (ver `front-payload`). */
export const needsSourceDetail = (d: DossierSemaform): boolean =>
  d.storyTier === 'C' && d.sourceMatrix.length > 0 && d.sourceMatrix.every((s) => !s.originalLeadParagraph);
