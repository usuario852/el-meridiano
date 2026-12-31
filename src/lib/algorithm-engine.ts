import { leadCandidates } from '@/lib/dossier-basics';
/**
 * src/lib/algorithm-engine.ts — Motor de Doble Eje (MD #4 v1.1). PURO: sin I/O ni reloj interno
 * (`now` siempre llega como parámetro). Tests en tests/unit/algorithm-engine.test.ts.
 *
 * Eje 1 (afinidad temática) ordena la portada. Eje 2 (coordenadas y rigor) es un espejo: su peso en
 * la visibilidad de noticias es 0.00 (Invariante de Imparcialidad, §3.4).
 */
import { prefsAffinity, type ReaderPrefs } from '@/lib/reader-prefs';
import type {
  DossierCategory,
  DossierSemaform,
  ElasticityMode,
  HeadlineCognitiveFormat,
  UserCognitiveProfile,
} from '@/types/meridiano';

// ---------------------------------------------------------------------------
// Eventos de telemetría (filas de user_telemetry ya enriquecidas por el servidor)
// ---------------------------------------------------------------------------

export type AxisTag = 'MARKET_VS_STATE' | 'INSTITUTIONAL_VS_DISRUPTIVE' | 'ATLANTIC_VS_MULTIPOLAR';

export interface TelemetryEvent {
  eventType: 'OPEN' | 'IMPRESSION_NO_CLICK' | 'VOTE';
  dossierId: string | null;
  createdAt: string; // ISO
  category: DossierCategory | string;
  tags: string[];
  headlineFormat: HeadlineCognitiveFormat | string;
  timeToClickMs: number | null;
  activeDwellSeconds: number;
  explicitVote: -1 | 0 | 1;
  counterweightType: 'STEELMAN_DEBATE' | 'OFFICIAL_FACT_CHECK_ONLY' | null;
  ideologicalAxisTag: AxisTag | null;
  thesisADwellSeconds: number;
  thesisBDwellSeconds: number;
  distinctOutletsOpened: number;
  temporalHorizon: number | null;
  openedBothPerspectives: boolean;
}

const DAY_MS = 86_400_000;
export const EVENT_WINDOW_DAYS = 30;
export const EVENT_WINDOW_MAX = 500;

// §3.1 Decaimiento temporal exponencial
export function decayWeight(ageDays: number): number {
  return Math.exp(-0.08 * Math.max(0, ageDays));
}

function ageDays(event: TelemetryEvent, now: number): number {
  return (now - Date.parse(event.createdAt)) / DAY_MS;
}

/** Ventana del algoritmo: últimos 30 días, máximo 500 eventos (los más recientes). */
export function windowEvents(events: TelemetryEvent[], now: number): TelemetryEvent[] {
  return events
    .filter((e) => {
      const age = ageDays(e, now);
      return age >= 0 && age <= EVENT_WINDOW_DAYS;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, EVENT_WINDOW_MAX);
}

// §3.2 Peso bruto por etiqueta W(t)
export function attractionTerm(timeToClickMs: number | null): number {
  return timeToClickMs == null ? 1 : 4000 / Math.max(1000, timeToClickMs);
}

export function depthTerm(activeDwellSeconds: number): number {
  return Math.min(180, Math.max(0, activeDwellSeconds)) / 25;
}

export function computeTagWeights(events: TelemetryEvent[], now: number): Map<string, number> {
  const weights = new Map<string, number>();
  for (const e of windowEvents(events, now)) {
    const lambda = decayWeight(ageDays(e, now));
    let contribution = 0;
    if (e.eventType === 'OPEN') contribution = lambda * (attractionTerm(e.timeToClickMs) + depthTerm(e.activeDwellSeconds));
    else if (e.eventType === 'VOTE') contribution = 1.5 * lambda * e.explicitVote;
    else contribution = -0.35 * lambda;
    for (const tag of new Set(e.tags)) weights.set(tag, (weights.get(tag) ?? 0) + contribution);
  }
  return weights;
}

// §3.3 Puntaje de etiqueta y afinidad del dossier
export function tagScore(weight: number): number {
  return 50 + 50 * Math.tanh(weight / 12);
}

export function computeTagScores(weights: Map<string, number>): Map<string, number> {
  return new Map([...weights].map(([tag, w]) => [tag, tagScore(w)]));
}

/** Promedio de los 3 mayores S(t) del dossier; etiqueta desconocida = 50 (neutro). */
export function userTopicAffinity(tags: string[], scores: Map<string, number>): number {
  if (!tags.length) return 50;
  const top = [...new Set(tags)].map((t) => scores.get(t) ?? 50).sort((a, b) => b - a).slice(0, 3);
  return top.reduce((s, v) => s + v, 0) / top.length;
}

// §3.4 Ecuación maestra
export function layoutScore(objectiveMagnitude: number, affinity: number): number {
  return 0.6 * objectiveMagnitude + 0.4 * affinity;
}

/** Cuotas por modo de elasticidad (MD #1 §2.2). Las claves agrupan categorías de dossier. */
export const ELASTICITY_QUOTAS: Record<Exclude<ElasticityMode, 'MEGA_DOSSIER_OVERRIDE'>, Array<{ categories: DossierCategory[]; share: number }>> = {
  STANDARD_WEEKDAY: [
    { categories: ['ECONOMIA'], share: 0.5 },
    { categories: ['POLITICA'], share: 0.4 },
    { categories: ['DEPORTES', 'CULTURA'], share: 0.1 },
  ],
  WEEKEND_EDITION: [
    { categories: ['DEPORTES'], share: 0.5 },
    { categories: ['CULTURA'], share: 0.3 },
    { categories: ['POLITICA', 'ECONOMIA'], share: 0.2 },
  ],
};

export interface ArrangedDossier {
  dossier: DossierSemaform;
  affinity: number;
  layoutScore: number;
  isBlindSpot: boolean;
}

/**
 * Ordena la portada. `profile` se recibe completo (con coordenadas) para que el test de imparcialidad
 * pueda demostrar que las coordenadas no alteran el resultado: aquí solo se usan las afinidades.
 */
export function arrangeFrontPage(
  dossiers: DossierSemaform[],
  tagScores: Map<string, number>,
  mode: ElasticityMode,
   
  _profile?: Pick<UserCognitiveProfile, 'coordinates'>,
  /** v1.5: temas, equipo y mercados que eligió el lector; la mitad de la afinidad sale de aquí. */
  prefs?: ReaderPrefs | null,
): ArrangedDossier[] {
  if (!dossiers.length) return [];
  const scored = dossiers.map((dossier) => {
    const history = userTopicAffinity(dossier.tags, tagScores);
    const affinity = prefs ? 0.5 * history + 0.5 * prefsAffinity(dossier, prefs) : history;
    return { dossier, affinity, layoutScore: layoutScore(dossier.objectiveMagnitudeScore, affinity), isBlindSpot: false };
  });
  const byScore = (a: ArrangedDossier, b: ArrangedDossier) =>
    b.layoutScore - a.layoutScore || b.dossier.objectiveMagnitudeScore - a.dossier.objectiveMagnitudeScore || a.dossier.id.localeCompare(b.dossier.id);

  // Gran Portada = mayor magnitud objetiva; en empate decide Layout_Score.
  // «Reciente» se mide contra la nota más nueva de la edición, no contra el reloj: así el servidor, el navegador
  // y la Hemeroteca eligen la misma portada.
  const newest = Math.max(...dossiers.map((d) => Date.parse(d.lastSourceAt ?? d.firstReportedAt ?? '')).filter(Number.isFinite), 0);
  const candidates = new Set(leadCandidates(scored.map((s) => s.dossier), newest || undefined));
  const lead = [...scored].filter((s) => candidates.has(s.dossier)).sort((a, b) => b.dossier.objectiveMagnitudeScore - a.dossier.objectiveMagnitudeScore || byScore(a, b))[0]!;
  let pool = scored.filter((s) => s !== lead).sort(byScore);

  // (1) Cuotas de elasticidad + 50% Perú / 50% Mundo deciden CUÁNTOS espacios; (2) Layout_Score ordena dentro.
  const ordered: ArrangedDossier[] = [];
  if (mode === 'MEGA_DOSSIER_OVERRIDE') {
    ordered.push(...pool);
  } else {
    const quotas = ELASTICITY_QUOTAS[mode];
    const taken = quotas.map(() => 0);
    let peru = lead.dossier.geography === 'PERU' ? 1 : 0;
    let mundo = lead.dossier.geography === 'MUNDO' ? 1 : 0;
    while (pool.length) {
      const total = ordered.length + 1;
      // Grupo con mayor déficit respecto a su cuota que aún tenga candidatos.
      const candidates = quotas
        .map((q, i) => ({ i, deficit: q.share * (total + 1) - taken[i]!, has: pool.some((s) => q.categories.includes(s.dossier.category)) }))
        .filter((c) => c.has)
        .sort((a, b) => b.deficit - a.deficit || a.i - b.i);
      const group = candidates[0];
      const inGroup = group ? pool.filter((s) => quotas[group.i]!.categories.includes(s.dossier.category)) : pool;
      // Balance geográfico: si una geografía va atrasada, se prefiere dentro del grupo (AMBOS cuenta para las dos).
      const wantGeo = peru < mundo ? 'PERU' : mundo < peru ? 'MUNDO' : null;
      const pick = (wantGeo && inGroup.find((s) => s.dossier.geography === wantGeo || s.dossier.geography === 'AMBOS')) || inGroup[0]!;
      ordered.push(pick);
      if (group) taken[group.i]! += 1;
      if (pick.dossier.geography !== 'MUNDO') peru += 1;
      if (pick.dossier.geography !== 'PERU') mundo += 1;
      pool = pool.filter((s) => s !== pick);
    }
  }

  // Garantía de Punto Ciego: mayor magnitud ≥ 88 con afinidad < 40 → dentro de las 4 primeras posiciones.
  const blind = [lead, ...ordered]
    .filter((s) => s.dossier.objectiveMagnitudeScore >= 88 && s.affinity < 40)
    .sort((a, b) => b.dossier.objectiveMagnitudeScore - a.dossier.objectiveMagnitudeScore)[0];
  if (blind && blind !== lead) {
    const index = ordered.indexOf(blind);
    if (index > 2) {
      ordered.splice(index, 1);
      ordered.splice(2, 0, blind);
    }
    blind.isBlindSpot = true;
  } else if (blind === lead) {
    lead.isBlindSpot = true;
  }

  return [lead, ...ordered];
}

/** Prominencia de formato (§3.4): tras cada OPEN con ttc < 3500, w_f ← w_f + 0.08(1 − w_f) y se renormaliza. */
export function updateFormatWeights(
  weights: Record<HeadlineCognitiveFormat, number>,
  format: HeadlineCognitiveFormat,
  timeToClickMs: number | null,
): Record<HeadlineCognitiveFormat, number> {
  if (timeToClickMs == null || timeToClickMs >= 3500) return { ...weights };
  const next = { ...weights, [format]: weights[format] + 0.08 * (1 - weights[format]) };
  const sum = Object.values(next).reduce((s, v) => s + v, 0);
  return Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v / sum])) as Record<HeadlineCognitiveFormat, number>;
}

// ---------------------------------------------------------------------------
// §4 Eje 2: coordenadas por atención y rigor epistémico
// ---------------------------------------------------------------------------

const AXIS_TO_COORD: Record<AxisTag, keyof UserCognitiveProfile['coordinates']> = {
  MARKET_VS_STATE: 'marketVsState',
  INSTITUTIONAL_VS_DISRUPTIVE: 'institutionalVsDisruptive',
  ATLANTIC_VS_MULTIPOLAR: 'atlanticVsMultipolar',
};

export function computeCoordinates(events: TelemetryEvent[], now: number): UserCognitiveProfile['coordinates'] {
  const acc: Record<AxisTag, { num: number; den: number }> = {
    MARKET_VS_STATE: { num: 0, den: 0 },
    INSTITUTIONAL_VS_DISRUPTIVE: { num: 0, den: 0 },
    ATLANTIC_VS_MULTIPOLAR: { num: 0, den: 0 },
  };
  let horizonNum = 0;
  let horizonDen = 0;
  for (const e of windowEvents(events, now)) {
    if (e.eventType !== 'OPEN') continue;
    const lambda = decayWeight(ageDays(e, now));
    const a = e.thesisADwellSeconds;
    const b = e.thesisBDwellSeconds;
    if (e.ideologicalAxisTag && a + b >= 8) {
      const s = (b - a) / (a + b);
      const w = lambda * Math.min(1, (a + b) / 40);
      acc[e.ideologicalAxisTag].num += w * s;
      acc[e.ideologicalAxisTag].den += w;
    }
    if (e.temporalHorizon != null) {
      horizonNum += lambda * e.activeDwellSeconds * e.temporalHorizon;
      horizonDen += lambda * e.activeDwellSeconds;
    }
  }
  const coord = (tag: AxisTag) => acc[tag].num / (acc[tag].den + 3); // prior de encogimiento +3
  return {
    [AXIS_TO_COORD.MARKET_VS_STATE]: coord('MARKET_VS_STATE'),
    [AXIS_TO_COORD.INSTITUTIONAL_VS_DISRUPTIVE]: coord('INSTITUTIONAL_VS_DISRUPTIVE'),
    [AXIS_TO_COORD.ATLANTIC_VS_MULTIPOLAR]: coord('ATLANTIC_VS_MULTIPOLAR'),
    shortTermVsStructural: horizonNum / (horizonDen + 60),
  } as UserCognitiveProfile['coordinates'];
}

export function isDebateRead(e: TelemetryEvent): boolean {
  return e.eventType === 'OPEN' && e.counterweightType === 'STEELMAN_DEBATE';
}

export function isBilateralRead(e: TelemetryEvent): boolean {
  return (
    isDebateRead(e) &&
    e.activeDwellSeconds >= 20 &&
    (Math.min(e.thesisADwellSeconds, e.thesisBDwellSeconds) >= 4 || e.distinctOutletsOpened >= 2)
  );
}

/** §4.3: null hasta 5 lecturas de debate en 30 días. */
export function epistemicRigour(events: TelemetryEvent[], now: number): { percent: number | null; debateReads: number } {
  const debates = windowEvents(events, now).filter(isDebateRead);
  if (debates.length < 5) return { percent: null, debateReads: debates.length };
  return { percent: (100 * debates.filter(isBilateralRead).length) / debates.length, debateReads: debates.length };
}

/** Alerta silenciosa: debate cerrado en < 12 s sin abrir la Cámara 4, agrupado por etiqueta. */
export function silentAlertsByTag(events: TelemetryEvent[], now: number): Map<string, { alerts: number; debates: number }> {
  const out = new Map<string, { alerts: number; debates: number }>();
  for (const e of windowEvents(events, now).filter(isDebateRead)) {
    const alert = e.activeDwellSeconds < 12 && !e.openedBothPerspectives;
    for (const tag of new Set(e.tags)) {
      const cur = out.get(tag) ?? { alerts: 0, debates: 0 };
      cur.debates += 1;
      if (alert) cur.alerts += 1;
      out.set(tag, cur);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Perfil completo y Auditoría Dominical
// ---------------------------------------------------------------------------

const FORMAT_LABEL: Record<HeadlineCognitiveFormat, string> = {
  DATA_DRIVEN: 'Cifras Duras',
  CONFLICT_DRIVEN: 'Fricción Institucional',
  STRATEGIC_ACTOR: 'Jugadas de Actores Clave',
};

const COORD_LABEL: Record<keyof UserCognitiveProfile['coordinates'], [string, string, string]> = {
  marketVsState: ['Economía', 'la tesis de Estado', 'la tesis de Mercado'],
  institutionalVsDisruptive: ['Política', 'la continuidad institucional', 'la ruptura/fiscalización'],
  atlanticVsMultipolar: ['Geopolítica', 'el enfoque atlantista', 'el enfoque multipolar'],
  shortTermVsStructural: ['Horizonte', 'el pulso táctico', 'el análisis estructural'],
};

function fmtSigned(v: number): string {
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
}

export function generateSundayCognitiveAudit(
  events: TelemetryEvent[],
  weekDossiers: Pick<DossierSemaform, 'id' | 'headlineEs' | 'objectiveMagnitudeScore'>[],
  now: number,
): string {
  const week = events.filter((e) => {
    const age = ageDays(e, now);
    return age >= 0 && age <= 7;
  });
  const opens = week.filter((e) => e.eventType === 'OPEN');
  if (!opens.length) return 'Esta semana no registraste lecturas con tu PIN activo: no hay radiografía que mostrar.';

  const avgDwell = Math.round(opens.reduce((s, e) => s + e.activeDwellSeconds, 0) / opens.length);
  const fast = opens.filter((e) => e.timeToClickMs != null && e.timeToClickMs < 2800);
  const formatCounts = new Map<string, number>();
  for (const e of fast) formatCounts.set(e.headlineFormat, (formatCounts.get(e.headlineFormat) ?? 0) + 1);
  const fastestFormat = [...formatCounts].sort((a, b) => b[1] - a[1])[0]?.[0] as HeadlineCognitiveFormat | undefined;
  const parts = [
    `Esta semana analizaste ${opens.length} dossiers con un tiempo activo promedio de ${avgDwell}s por lectura.` +
      (fastestFormat ? ` Los titulares que dispararon tu clic más rápido (<2.8s) fueron los de ${FORMAT_LABEL[fastestFormat] ?? fastestFormat}.` : ''),
  ];

  const coords = computeCoordinates(week, now);
  const strongest = (Object.keys(coords) as Array<keyof typeof coords>)
    .map((k) => ({ k, v: coords[k] }))
    .filter((c) => Math.abs(c.v) >= 0.05)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
  if (strongest) {
    const [area, neg, pos] = COORD_LABEL[strongest.k];
    parts.push(`En ${area} tu atención se inclinó ${fmtSigned(strongest.v)} hacia ${strongest.v < 0 ? neg : pos}.`);
  }

  const rigour = epistemicRigour(week, now);
  if (rigour.percent != null) {
    const worst = [...silentAlertsByTag(week, now)]
      .filter(([, v]) => v.debates >= 2 && v.alerts > 0)
      .sort((a, b) => b[1].alerts / b[1].debates - a[1].alerts / a[1].debates)[0];
    parts.push(
      `Examinaste el Contrapeso Steelman en el ${Math.round(rigour.percent)}% de los temas polémicos.` +
        (worst ? ` En noticias sobre ${worst[0]}, cerraste el ${Math.round((100 * worst[1].alerts) / worst[1].debates)}% sin revisar la otra tesis.` : ''),
    );
  } else {
    parts.push(`Rigor epistémico en calibración: ${rigour.debateReads} de 5 lecturas de debate necesarias.`);
  }

  const opened = new Set(week.filter((e) => e.eventType === 'OPEN').map((e) => e.dossierId));
  const blind = weekDossiers
    .filter((d) => d.objectiveMagnitudeScore > 88 && !opened.has(d.id))
    .sort((a, b) => b.objectiveMagnitudeScore - a.objectiveMagnitudeScore)
    .slice(0, 3);
  if (blind.length) parts.push(`Tus puntos ciegos de la semana: ${blind.map((d) => `“${d.headlineEs}”`).join('; ')}.`);
  return parts.join(' ');
}

export function buildCognitiveProfile(input: {
  events: TelemetryEvent[];
  formatWeights: Record<HeadlineCognitiveFormat, number>;
  todayDossiers: DossierSemaform[];
  weekDossiers: Pick<DossierSemaform, 'id' | 'headlineEs' | 'objectiveMagnitudeScore'>[];
  now: number;
  isSunday: boolean;
}): UserCognitiveProfile {
  const { events, formatWeights, todayDossiers, weekDossiers, now, isSunday } = input;
  const windowed = windowEvents(events, now);
  const opens = windowed.filter((e) => e.eventType === 'OPEN');
  const ttc = opens.map((e) => e.timeToClickMs).filter((v): v is number => v != null);
  const scores = computeTagScores(computeTagWeights(events, now));
  const openedToday = new Set(opens.map((e) => e.dossierId));
  const rigour = epistemicRigour(events, now);
  const preferred = (Object.entries(formatWeights) as Array<[HeadlineCognitiveFormat, number]>).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'DATA_DRIVEN';

  return {
    totalDossiersRead30d: new Set(opens.map((e) => e.dossierId).filter(Boolean)).size,
    avgTimeToClickMs: ttc.length ? Math.round(ttc.reduce((s, v) => s + v, 0) / ttc.length) : 0,
    preferredHeadlineFormat: preferred,
    topAffinityTopics: [...scores]
      .filter(([, s]) => s > 50)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag, score]) => ({ tag, score: Math.round(score) })),
    blindSpotTopics: todayDossiers
      .filter((d) => d.objectiveMagnitudeScore >= 88 && !openedToday.has(d.id) && userTopicAffinity(d.tags, scores) < 40)
      .map((d) => d.headlineEs),
    coordinates: computeCoordinates(events, now),
    epistemicRigourScorePercent: rigour.percent == null ? null : Math.round(rigour.percent),
    debateReadsCount30d: rigour.debateReads,
    sundayAuditSummaryEs: isSunday ? generateSundayCognitiveAudit(events, weekDossiers, now) : undefined,
  };
}
