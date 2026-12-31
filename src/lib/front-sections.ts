import type { DossierCategory, DossierSemaform } from '@/types/meridiano';
import { cleanOutletName } from '@/lib/labels';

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
  /\b(argentin\w*|buenos aires|milei|bolivi\w*|la paz|brasil\w*|brasileñ\w*|lula|chile\w*|chilen\w*|santiago de chile|boric|kast|colombi\w*|bogot\w*|petro|ecuador\w*|ecuatorian\w*|quito|noboa|venezol\w*|caracas|maduro|uruguay\w*|montevideo|paraguay\w*|asunci\w*|(?<!nuevo )(?<!new )m[eé]xic\w*|sheinbaum|guatemal\w*|hondur\w*|salvador\w*|bukele|nicaragu\w*|costa ric\w*|panam[aá]\w*|cuba\w*|habana|rep[uú]blica dominicana|hait[ií]\w*|latinoam[eé]ric\w*|am[eé]rica latina|mercosur|celac)\b/i;

export function isLatinAmerica(d: Pick<DossierSemaform, 'headlineEs' | 'deckSummaryEs' | 'tags'>): boolean {
  return LATAM.test([d.headlineEs, d.deckSummaryEs, ...d.tags].join(' '));
}

/** Lo mínimo para ubicar una nota; `/api/health` lo usa con filas ligeras. */
export type SectionFields = Pick<DossierSemaform, 'category' | 'geography' | 'topic' | 'headlineEs' | 'deckSummaryEs' | 'tags'> &
  Partial<Pick<DossierSemaform, 'verifiedFactsParagraphsEs'>>;

const PERU = /\b(per[uú]|peruan\w*|lima|limeñ\w*|callao|bcrp|sunat|congreso de la rep[uú]blica)\b/i;

/** «Perú y Mundo» solo va a las secciones del Perú si la nota habla del Perú: el Año Nuevo en Sídney no es «Política y país». */
function isAbroad(d: SectionFields): boolean {
  if (d.geography !== 'AMBOS') return d.geography === 'MUNDO';
  return !PERU.test([d.headlineEs, d.deckSummaryEs, ...d.tags, ...(d.verifiedFactsParagraphsEs ?? [])].join(' '));
}

export function sectionOf(d: SectionFields): SectionKey {
  if (d.category === 'DEPORTES' || d.topic === 'DEPORTES') return 'DEPORTES';
  if (d.topic === 'TECNOLOGIA') return 'TECH';
  if (d.topic === 'CIENCIA_SALUD') return 'CIENCIA';
  if (d.category === 'CULTURA' || d.topic === 'ENTRETENIMIENTO') return 'CULTURA';
  if (isAbroad(d)) return isLatinAmerica(d) ? 'LATAM' : 'MUNDO';
  if (d.topic === 'ECONOMIA' || d.topic === 'MERCADOS' || (!d.topic && d.category === 'ECONOMIA')) return 'ECON_PE';
  return 'POL_PE';
}

export interface FrontLayout<T> {
  /** Historias principales, debajo de la gran portada. */
  top: T[];
  sections: Array<{ key: SectionKey; items: T[] }>;
  /** Cables que no completaron una sección: se leen de corrido. */
  breves: T[];
}

/** Tamaños que llenan la retícula de 3 columnas con la primera nota ancha (1 ancha + 1, y filas de 3). */
const FULL_GRID = [2, 5, 8, 11, 14, 17, 20];
const SECTION_TARGET = 5;

const outletCount = (d: DossierSemaform): number => new Set((d.sourceMatrix ?? []).map((s) => cleanOutletName(s.outletName))).size;

/** Qué tan bien se sostiene un cable como tarjeta: varias redacciones, foto e importancia. */
function cardWorth(d: DossierSemaform): number {
  return Math.min(4, outletCount(d)) * 12 + (d.mediaAsset?.assetType === 'REAL_PRESS_PHOTO' ? 18 : 0) + (d.objectiveMagnitudeScore ?? 0) * 0.5;
}

/** Una noticia grande que llegó con el pulso compite por las historias principales aunque naciera como cable. */
function isBreakingWorthy(d: DossierSemaform): boolean {
  return d.storyTier === 'C' && d.isIntradayUpdate && outletCount(d) >= 3 && d.objectiveMagnitudeScore >= 60;
}

/**
 * Reparte la portada ya ordenada (sin la gran portada) en historias principales, secciones y breves.
 * Las notas A y B siempre entran completas; los mejores cables completan cada sección hasta una fila llena,
 * para que ninguna quede con una sola nota ni con huecos.
 */
export function buildFrontSections<T extends { dossier: DossierSemaform }>(rest: T[], topCount = 8): FrontLayout<T> {
  const full = rest.filter((a) => a.dossier.storyTier !== 'C' || isBreakingWorthy(a.dossier));
  const top = full.slice(0, topCount);
  const used = new Set<T>(top);
  const byKey = new Map<SectionKey, { full: T[]; cables: T[] }>(FRONT_SECTIONS.map((s) => [s.key, { full: [], cables: [] }]));
  for (const a of rest) {
    if (used.has(a)) continue;
    const bucket = byKey.get(sectionOf(a.dossier))!;
    if (a.dossier.storyTier === 'C') bucket.cables.push(a);
    else bucket.full.push(a);
  }

  const sections = FRONT_SECTIONS.map(({ key }) => {
    const { full: own, cables } = byKey.get(key)!;
    const ranked = cables
      .map((a, i) => ({ a, i, worth: cardWorth(a.dossier) }))
      .sort((x, y) => y.worth - x.worth || x.i - y.i)
      .map((x) => x.a);
    const available = own.length + ranked.length;
    const wanted = Math.max(own.length, SECTION_TARGET);
    const size = FULL_GRID.find((n) => n >= wanted && n <= available) ?? Math.max(own.length, FULL_GRID.filter((n) => n <= available).at(-1) ?? 0);
    const items = [...own, ...ranked.slice(0, Math.max(0, size - own.length))];
    items.forEach((a) => used.add(a));
    return { key, items };
  }).filter((s) => s.items.length);

  return { top, sections, breves: rest.filter((a) => !used.has(a)) };
}

const RAIL_PERU = 11;
const RAIL_MUNDO = 13;

/**
 * En escritorio las columnas laterales terminan mucho antes que la central: ahí van las primeras breves,
 * Perú a la izquierda y el mundo a la derecha. En pantallas chicas se leen en la lista de abajo.
 */
export function splitBrevesForRails<T extends { dossier: DossierSemaform }>(breves: T[]): { peru: T[]; mundo: T[]; ids: Set<string> } {
  const peru = breves.filter((a) => a.dossier.geography !== 'MUNDO').slice(0, RAIL_PERU);
  const mundo = breves.filter((a) => a.dossier.geography === 'MUNDO').slice(0, RAIL_MUNDO);
  return { peru, mundo, ids: new Set([...peru, ...mundo].map((a) => a.dossier.id)) };
}
