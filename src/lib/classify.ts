/**
 * Coherencia de sección y tema. Los modelos baratos que redactan los cables a veces mandan una novela a
 * «Política» o la literatura peruana a «Clima»: estas reglas corrigen solo lo evidente por el texto y
 * alinean `category` (color y cuota) con `topic` (sección y etiqueta).
 */
import type { DossierCategory, DossierSemaform, StoryTopic } from '@/types/meridiano';

type Classified = Pick<DossierSemaform, 'category' | 'topic'>;

const SPORTS_RE =
  /\b(premier league|liga\s?1|liga 2|champions|laliga|serie a|bundesliga|copa libertadores|copa sudamericana|mundial de clubes|nba|f[oó]rmula 1|gran premio|futbolistas?|delantero|mediocampista|arquero|director t[eé]cnico|universitario de deportes|alianza lima|sporting cristal|fbc melgar|cienciano|fichajes?|goleador|tenista|atp|wta|ufc)\b/i;

const CULTURE_RE =
  /\b(novelas?|novelistas?|escritor(?:a|es|as)?|literatura|literari[oa]s?|poetas?|poemario|poes[ií]a|cineastas?|pel[ií]culas?|rodaje|taquilla|actriz|cantantes?|[aá]lbum|conciertos?|festival de cine|museos?|artes esc[eé]nicas|teatro|telenovela|streaming)\b/i;

const CLIMATE_RE =
  /(lluvia|llov|sismo|terremoto|temblor|huaico|inundaci|el ni[ñn]o|la ni[ñn]a|tormenta|nieve|nevada|avalancha|alud|hurac[aá]n|cicl[oó]n|tornado|incendio|sequ[ií]a|clima|temperatura|ola de calor|friaje|helada|granizad|volc[aá]n|tsunami|desborde|crecida|caudal|r[ií]o |derrumbe|deslizamiento|senamhi|indeci|noaa|enfen|quebrada|desastre|damnificad)/i;

const CATEGORY_BY_TOPIC: Partial<Record<StoryTopic, DossierCategory>> = {
  POLITICA: 'POLITICA',
  ECONOMIA: 'ECONOMIA',
  MERCADOS: 'ECONOMIA',
  TECNOLOGIA: 'ECONOMIA',
  DEPORTES: 'DEPORTES',
  CIENCIA_SALUD: 'CULTURA',
  ENTRETENIMIENTO: 'CULTURA',
  CLIMA_DESASTRES: 'POLITICA',
  EDUCACION_TRABAJO: 'POLITICA',
};

const TOPIC_BY_CATEGORY: Record<DossierCategory, StoryTopic> = {
  ECONOMIA: 'ECONOMIA',
  POLITICA: 'POLITICA',
  DEPORTES: 'DEPORTES',
  CULTURA: 'ENTRETENIMIENTO',
};

export function reconcileClassification({ category, topic }: Classified, headline: string, deck = ''): { category: DossierCategory; topic: StoryTopic } {
  const text = `${headline} ${deck}`;
  let next: StoryTopic = topic ?? TOPIC_BY_CATEGORY[category];

  if (category === 'DEPORTES' || (SPORTS_RE.test(headline) && next !== 'ECONOMIA' && next !== 'MERCADOS')) {
    next = 'DEPORTES';
  } else if (CULTURE_RE.test(headline) && ['POLITICA', 'CIENCIA_SALUD', 'CLIMA_DESASTRES', 'LIMA_REGIONES'].includes(next) && !CLIMATE_RE.test(headline)) {
    next = 'ENTRETENIMIENTO';
  } else if (next === 'CLIMA_DESASTRES' && !CLIMATE_RE.test(text)) {
    next = category === 'POLITICA' ? 'MUNDO' : TOPIC_BY_CATEGORY[category];
  }

  return { topic: next, category: CATEGORY_BY_TOPIC[next] ?? category };
}
