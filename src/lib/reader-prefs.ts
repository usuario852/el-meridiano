import type { DossierSemaform, StoryTopic } from '@/types/meridiano';

/**
 * Preferencias de cada lector (v1.5): temas, su equipo de fútbol y si quiere ver mercados y bancos.
 * Se guardan en `reader_users.prefs` y solo modulan la portada (nunca ocultan una noticia grande).
 */
export interface ReaderPrefs {
  topics: StoryTopic[];
  team: string | null;
  showMarkets: boolean;
}

export const ALL_TOPICS: Array<{ id: StoryTopic; label: string; hint: string }> = [
  { id: 'POLITICA', label: 'Política y Congreso', hint: 'Gobierno, Congreso, justicia, elecciones' },
  { id: 'ECONOMIA', label: 'Economía y bolsillo', hint: 'Precios, empleo, pensiones, impuestos, empresas' },
  { id: 'MERCADOS', label: 'Mercados y bancos', hint: 'Bolsa, dólar, tasas, bancos, cobre' },
  { id: 'DEPORTES', label: 'Deportes', hint: 'Fútbol peruano, selección, internacional y más' },
  { id: 'TECNOLOGIA', label: 'Tecnología', hint: 'Inteligencia artificial, apps, internet' },
  { id: 'CIENCIA_SALUD', label: 'Ciencia y salud', hint: 'Medicina, ciencia, bienestar' },
  { id: 'LIMA_REGIONES', label: 'Lima y regiones', hint: 'Tránsito, seguridad, servicios, provincias' },
  { id: 'ENTRETENIMIENTO', label: 'Entretenimiento', hint: 'Cine, series, música, espectáculos' },
  { id: 'CLIMA_DESASTRES', label: 'Clima y desastres', hint: 'Sismos, lluvias, El Niño, alertas' },
  { id: 'EDUCACION_TRABAJO', label: 'Educación y trabajo', hint: 'Becas, universidades, convocatorias' },
  { id: 'MUNDO', label: 'Mundo', hint: 'Lo más importante fuera del Perú' },
];

export const TEAMS = ['Alianza Lima', 'Universitario', 'Sporting Cristal', 'Melgar', 'Cienciano', 'Cusco FC', 'Sport Huancayo', 'ADT', 'Garcilaso'] as const;

export const DEFAULT_PREFS: ReaderPrefs = { topics: [], team: null, showMarkets: false };

const TOPIC_IDS = new Set(ALL_TOPICS.map((t) => t.id));

export function normalizePrefs(raw: unknown): ReaderPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReaderPrefs>;
  return {
    topics: Array.isArray(r.topics) ? r.topics.filter((t): t is StoryTopic => TOPIC_IDS.has(t as StoryTopic)) : [],
    team: typeof r.team === 'string' && r.team.trim() ? r.team.trim().slice(0, 40) : null,
    showMarkets: Boolean(r.showMarkets),
  };
}

/**
 * Afinidad 0–100 de una nota con las preferencias del lector. Sin preferencias es neutra (50):
 * la portada por defecto es la misma para todos y la ordena la importancia del día.
 */
export function prefsAffinity(d: Pick<DossierSemaform, 'topic' | 'team' | 'tags'>, prefs: ReaderPrefs | null): number {
  if (!prefs || (!prefs.topics.length && !prefs.team)) return 50;
  let score = 30;
  if (d.topic && prefs.topics.includes(d.topic)) score = 85;
  if (d.topic === 'MERCADOS' && !prefs.showMarkets && !prefs.topics.includes('MERCADOS')) score = Math.min(score, 20);
  const team = prefs.team?.toLowerCase();
  if (team && (d.team?.toLowerCase() === team || d.tags.some((t) => t.toLowerCase() === team))) score = 100;
  return score;
}
