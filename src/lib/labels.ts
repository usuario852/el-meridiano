import type { DossierCategory, GeographyScope, MacroThreadSlug } from '@/types/meridiano';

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
