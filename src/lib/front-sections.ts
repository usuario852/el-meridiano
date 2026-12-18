import type { DossierCategory, DossierSemaform } from '@/types/meridiano';

/**
 * Secciones de la portada debajo de las historias principales (v2.0):
 * Economía y negocios → Política y país → América Latina → Mundo → Tecnología e IA → Ciencia y salud → Deportes → Cultura → Breves.
 */
export type SectionKey = 'ECON_PE' | 'POL_PE' | 'LATAM' | 'MUNDO' | 'TECH' | 'CIENCIA' | 'DEPORTES' | 'CULTURA';

export const FRONT_SECTIONS: Array<{ key: SectionKey; slug: string; title: string; note: string; color: DossierCategory }> = [
  { key: 'ECON_PE', slug: 'economia', title: 'Economía y negocios', note: 'Perú', color: 'ECONOMIA' },
  { key: 'POL_PE', slug: 'peru', title: 'Política y país', note: 'Perú', color: 'POLITICA' },
  { key: 'LATAM', slug: 'latam', title: 'América Latina', note: 'La región', color: 'POLITICA' },
  { key: 'MUNDO', slug: 'mundo', title: 'Mundo', note: 'Internacional', color: 'POLITICA' },
  { key: 'TECH', slug: 'tecnologia', title: 'Tecnología e IA', note: 'Innovación y digital', color: 'ECONOMIA' },
  { key: 'CIENCIA', slug: 'ciencia', title: 'Ciencia y salud', note: 'Investigación y clima', color: 'CULTURA' },
  { key: 'DEPORTES', slug: 'deportes', title: 'Deportes', note: 'Perú y el mundo', color: 'DEPORTES' },
  { key: 'CULTURA', slug: 'cultura', title: 'Cultura y vida', note: 'Cine, música y arte', color: 'CULTURA' },
];

/** Países, capitales y gentilicios de América Latina (sin el Perú) para distinguirla del resto del mundo. */
const LATAM =
  /\b(argentin\w*|buenos aires|milei|bolivi\w*|la paz|brasil\w*|brasileñ\w*|lula|chile\w*|chilen\w*|santiago de chile|boric|kast|colombi\w*|bogot\w*|petro|ecuador\w*|ecuatorian\w*|quito|noboa|venezol\w*|caracas|maduro|uruguay\w*|montevideo|paraguay\w*|asunci\w*|m[eé]xic\w*|sheinbaum|guatemal\w*|hondur\w*|salvador\w*|bukele|nicaragu\w*|costa ric\w*|panam[aá]\w*|cuba\w*|habana|rep[uú]blica dominicana|hait[ií]\w*|latinoam[eé]ric\w*|am[eé]rica latina|mercosur|celac)\b/i;

export function isLatinAmerica(d: Pick<DossierSemaform, 'headlineEs' | 'deckSummaryEs' | 'tags'>): boolean {
  return LATAM.test([d.headlineEs, d.deckSummaryEs, ...d.tags].join(' '));
}

export function sectionOf(d: DossierSemaform): SectionKey {
  if (d.category === 'DEPORTES' || d.topic === 'DEPORTES') return 'DEPORTES';
  if (d.topic === 'TECNOLOGIA') return 'TECH';
  if (d.topic === 'CIENCIA_SALUD') return 'CIENCIA';
  if (d.category === 'CULTURA' || d.topic === 'ENTRETENIMIENTO') return 'CULTURA';
  if (d.geography === 'MUNDO') return isLatinAmerica(d) ? 'LATAM' : 'MUNDO';
  if (d.topic === 'ECONOMIA' || d.topic === 'MERCADOS' || (!d.topic && d.category === 'ECONOMIA')) return 'ECON_PE';
  return 'POL_PE';
}

export interface FrontLayout<T> {
  /** Historias principales, debajo de la gran portada. */
  top: T[];
  sections: Array<{ key: SectionKey; items: T[] }>;
  /** Notas de nivel C: se leen de corrido al final. */
  breves: T[];
}

/** Reparte la portada ya ordenada (sin la gran portada) en historias principales, secciones y breves. */
export function buildFrontSections<T extends { dossier: DossierSemaform }>(rest: T[], topCount = 8): FrontLayout<T> {
  const breves = rest.filter((a) => a.dossier.storyTier === 'C');
  const full = rest.filter((a) => a.dossier.storyTier !== 'C');
  const top = full.slice(0, topCount);
  const byKey = new Map<SectionKey, T[]>();
  for (const a of full.slice(topCount)) {
    const k = sectionOf(a.dossier);
    byKey.set(k, [...(byKey.get(k) ?? []), a]);
  }
  return {
    top,
    sections: FRONT_SECTIONS.map((s) => ({ key: s.key, items: byKey.get(s.key) ?? [] })).filter((s) => s.items.length),
    breves,
  };
}
