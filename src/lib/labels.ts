import type { DossierCategory, DossierSemaform, GeographyScope, MacroThreadSlug } from '@/types/meridiano';

export const CATEGORY_LABEL: Record<DossierCategory, string> = {
  ECONOMIA: 'Economía',
  POLITICA: 'Política',
  DEPORTES: 'Deportes',
  CULTURA: 'Cultura',
};

export const GEO_LABEL: Record<GeographyScope, string> = {
  PERU: 'Perú',
  MUNDO: 'Mundo',
  AMBOS: 'Perú y Mundo',
};

export const MACRO_THREAD_LABEL: Record<MacroThreadSlug, string> = {
  'banca-bcrp': 'Banca y BCRP',
  'politica-congreso': 'Congreso y Política',
  'geopolitica-ia-mercados': 'Geopolítica, IA y Mercados',
  'alianza-deportes-elite': 'Alianza Lima y Élite',
};

export function kicker(category: DossierCategory, geography: GeographyScope): string {
  return `${CATEGORY_LABEL[category]} · ${GEO_LABEL[geography]}`;
}

export function sourcesLabel(count: number): string {
  return count === 1 ? '1 medio' : `Dossier consolidado de ${count} medios`;
}

/** Sobrelínea de diario: «Economía · Perú». */
export function overlineLabel(d: Pick<DossierSemaform, 'category' | 'geography'>): string {
  return `${CATEGORY_LABEL[d.category]} · ${GEO_LABEL[d.geography]}`;
}

/** Nombre limpio de un medio sin sufijos internos de RSS como «(Últimas)», «(Portada)» o «(World)». */
export function cleanOutletName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/g, '').trim() || name.trim();
}

/** Limpia marcas Markdown residuales (`*texto*`, `**texto**`) que el modelo pueda dejar en resúmenes breves. */
export function stripInlineMarkdown(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*\n]+)\*/g, '$1').replace(/__([^_]+)__/g, '$1');
}

/** Medios distintos que alimentan un dossier (sin el sufijo entre paréntesis). */
export function outletsOf(d: Pick<DossierSemaform, 'sourceMatrix'>): string[] {
  return [...new Set(d.sourceMatrix.map((s) => cleanOutletName(s.outletName)))];
}

export function sourcesCountLabel(count: number): string {
  return count > 1 ? `Síntesis de ${count} medios` : count === 1 ? 'Una fuente' : 'Sin fuentes de prensa';
}

/**
 * Kicker de color antes del titular («Banca /»): la primera etiqueta temática que no repite
 * la primera palabra del titular; si no hay, la sección.
 */
export function storyKicker(d: Pick<DossierSemaform, 'tags' | 'headlineEs' | 'category'>): string {
  const first = d.headlineEs.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') ?? '';
  const tag = d.tags.find((t) => {
    const clean = t.trim();
    if (!clean || clean.length > 24) return false;
    return !clean.toLowerCase().split(/\s+/).includes(first);
  });
  if (!tag) return CATEGORY_LABEL[d.category];
  return tag.charAt(0).toUpperCase() + tag.slice(1);
}
