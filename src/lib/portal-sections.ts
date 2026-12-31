import type { DossierSemaform } from '@/types/meridiano';
import { isLatinAmerica } from '@/lib/front-sections';

export type PortalSectionSlug =
  | 'peru'
  | 'regiones'
  | 'economia'
  | 'mercados'
  | 'politica'
  | 'geopolitica'
  | 'latam'
  | 'mundo'
  | 'tecnologia'
  | 'ciencia'
  | 'deportes'
  | 'cultura';

export interface SectionDefinition {
  slug: PortalSectionSlug;
  title: string;
  subtitle: string;
  color: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
}

export const PORTAL_SECTIONS: Record<PortalSectionSlug, SectionDefinition> = {
  peru: { slug: 'peru', title: 'Perú', subtitle: 'Política nacional, Lima, regiones, leyes y servicios', color: 'POLITICA' },
  regiones: { slug: 'regiones', title: 'Regiones del Perú', subtitle: 'Arequipa, Cusco, Piura, Trujillo, Amazonía, Puno y todo el interior del país', color: 'POLITICA' },
  economia: { slug: 'economia', title: 'Economía y negocios', subtitle: 'Bolsillo, empleo, empresas, minería y finanzas en el Perú', color: 'ECONOMIA' },
  mercados: { slug: 'mercados', title: 'Mercados y banca', subtitle: 'Dólar BCRP, BVL, cuatro grandes bancos, materias primas y Wall Street', color: 'ECONOMIA' },
  politica: { slug: 'politica', title: 'Política y Congreso', subtitle: 'Ejecutivo, Congreso, justicia, elecciones y fiscalización', color: 'POLITICA' },
  geopolitica: { slug: 'geopolitica', title: 'Geopolítica y comercio', subtitle: 'Potencias, diplomacia, defensa, aranceles, Asia, Europa y Medio Oriente', color: 'POLITICA' },
  latam: { slug: 'latam', title: 'América Latina', subtitle: 'Economía, elecciones y actualidad en la región', color: 'POLITICA' },
  mundo: { slug: 'mundo', title: 'Mundo', subtitle: 'Actualidad internacional, potencias, mercados globales y sociedad', color: 'POLITICA' },
  tecnologia: { slug: 'tecnologia', title: 'Tecnología e IA', subtitle: 'Inteligencia artificial, semiconductores, ciberseguridad e industria digital', color: 'ECONOMIA' },
  ciencia: { slug: 'ciencia', title: 'Ciencia y salud', subtitle: 'Medicina, clima, medioambiente e investigación científica', color: 'CULTURA' },
  deportes: { slug: 'deportes', title: 'Deportes', subtitle: 'Liga 1, Selección peruana, Europa, F1, NBA, tenis y esports', color: 'DEPORTES' },
  cultura: { slug: 'cultura', title: 'Cultura y vida', subtitle: 'Cine, música, libros, arte y espectáculos en Lima y el mundo', color: 'CULTURA' },
};

const PERU_REGION_RE =
  /\b(arequipa|cusco|cuzco|piura|trujillo|la libertad|loreto|iquitos|amazon[ií]a|amazonas|puno|juliaca|jun[ií]n|huancayo|lambayeque|chiclayo|tacna|[aá]ncash|chimbote|huaraz|cajamarca|ayacucho|ucayali|pucallpa|madre de dios|tumbes|moquegua|ilo|pasco|apur[ií]mac|abancay|san mart[ií]n|tarapoto|hu[aá]nuco|huancavelica|ica|paracas|chancay|regiones|gore|gobierno regional)\b/i;

const GEOPOLITICS_RE =
  /\b(geopol[ií]tic|diplomacia|arancel|sanciones|otan|nato|onu|g7|g20|brics|pent[aá]gono|kremlin|casa blanca|pekin|pek[ií]n|beijing|taiw[aá]n|ucrania|rusia|ir[aá]n|israel|gaza|medio oriente|mar rojo|indo-pac[ií]fico|corea del norte|uni[oó]n europea|comercio exterior|tratado|cumbre|guerra comercial|seguridad global|china y ee\.?\s*uu)\b/i;

const NORMA_LEGAL_RE =
  /\b(decreto supremo|decreto legislativo|decreto de urgencia|resoluci[oó]n ministerial|resoluci[oó]n suprema|resoluci[oó]n directoral|ley n\.?°?\s*\d|normas? legales?|diario oficial el peruano|reglamento de la ley|promulga ley|publican decreto)\b/i;

export function isNormaLegalDossier(d: DossierSemaform): boolean {
  if (d.category === 'CULTURA' || d.category === 'DEPORTES') return false;
  if (d.tags.some((t) => /normas?\s*legales?|el peruano|decreto supremo|decreto legislativo|decreto de urgencia/i.test(t))) return true;
  if (d.sourceMatrix.some((s) => /el peruano/i.test(s.outletName) || /elperuano\.pe/i.test(s.url))) {
    return NORMA_LEGAL_RE.test(`${d.headlineEs} ${d.deckSummaryEs} ${d.sourceMatrix.map((s) => s.originalHeadline).join(' ')}`);
  }
  return NORMA_LEGAL_RE.test(`${d.headlineEs} ${d.deckSummaryEs}`);
}

export function matchesPortalSection(d: DossierSemaform, section: PortalSectionSlug): boolean {
  const text = `${d.headlineEs} ${d.deckSummaryEs} ${d.tags.join(' ')} ${d.sourceMatrix.map((s) => s.outletName).join(' ')}`;
  switch (section) {
    case 'peru':
      return d.geography === 'PERU' || d.geography === 'AMBOS';
    case 'regiones':
      return (
        (d.geography === 'PERU' || d.geography === 'AMBOS') &&
        (PERU_REGION_RE.test(text) ||
          d.sourceMatrix.some((s) => /el b[uú]ho|el tiempo.*piura|inforegi[oó]n|pachamama|sin fronteras|andina regiones/i.test(s.outletName)))
      );
    case 'economia':
      return d.category === 'ECONOMIA' || d.topic === 'ECONOMIA' || d.topic === 'MERCADOS';
    case 'mercados':
      return (
        d.topic === 'MERCADOS' ||
        d.macroThreadSlug === 'banca-bcrp' ||
        /\b(bcrp|bvl|d[oó]lar|banco|banca|bolsa|cobre|oro|tasa|inflaci[oó]n|acciones|bonos|fed)\b/i.test(`${d.headlineEs} ${d.tags.join(' ')}`)
      );
    case 'politica':
      return (d.topic ? d.topic === 'POLITICA' : d.category === 'POLITICA') && d.geography !== 'MUNDO';
    case 'geopolitica':
      if (d.geography === 'PERU' || d.category === 'DEPORTES' || d.category === 'CULTURA') return false;
      return (
        d.macroThreadSlug === 'geopolitica-ia-mercados' ||
        GEOPOLITICS_RE.test(text) ||
        d.sourceMatrix.some((s) => /the diplomat|foreign|nikkei|scmp|economist|politico|reuters.*geopol|al jazeera/i.test(s.outletName))
      );
    case 'latam':
      return d.geography === 'MUNDO' && isLatinAmerica(d);
    case 'mundo':
      return d.geography === 'MUNDO' && !isLatinAmerica(d);
    case 'tecnologia':
      return (
        d.topic === 'TECNOLOGIA' ||
        /\b(inteligencia artificial|\bia\b|openai|nvidia|google|apple|microsoft|chips?\b|semiconduct|ciber|software|tecnolog)/i.test(
          `${d.headlineEs} ${d.tags.join(' ')}`,
        )
      );
    case 'ciencia':
      return (
        d.topic === 'CIENCIA_SALUD' ||
        d.topic === 'CLIMA_DESASTRES' ||
        /\b(salud|minsa|oms|ciencia|dengue|vacuna|c[aá]ncer|clima|sismo|senamhi|el ni[ñn]o|nasa|amazon[ií]a)\b/i.test(
          `${d.headlineEs} ${d.tags.join(' ')}`,
        )
      );
    case 'deportes':
      return d.category === 'DEPORTES' || d.topic === 'DEPORTES';
    case 'cultura':
      return d.topic === 'ENTRETENIMIENTO' || (d.category === 'CULTURA' && d.topic !== 'CIENCIA_SALUD');
  }
}
