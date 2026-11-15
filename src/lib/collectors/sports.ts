/**
 * Recolector deportivo (MD #5 §3): ESPN (sin clave), Jolpica/Ergast F1 (sin clave) y PandaScore (clave).
 * Resultados directos, sin ocultar marcadores (MD #3 §5.2).
 */
import type { EditionMasterPayload, MatchScoreItem, MotorsportAndCombatWidget } from '@/types/meridiano';
import { clubCrest } from '@/lib/logos';
import { LIMA_TIME_ZONE, todayIsoLima } from '@/lib/lima-time';
import { fetchJson, type RunLog } from '@/lib/net';

type Competition = MatchScoreItem['competition'];

const ESPN_SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const ALIANZA_LIMA_ESPN_ID = '2680';

const ESPN_FEEDS: Array<{ competition: Competition; path: string }> = [
  { competition: 'LIGA_1', path: 'soccer/per.1' },
  { competition: 'LIBERTADORES', path: 'soccer/conmebol.libertadores' },
  { competition: 'CHAMPIONS', path: 'soccer/uefa.champions' },
  { competition: 'PREMIER', path: 'soccer/eng.1' },
  { competition: 'LALIGA', path: 'soccer/esp.1' },
  { competition: 'SERIE_A', path: 'soccer/ita.1' },
  { competition: 'BUNDESLIGA', path: 'soccer/ger.1' },
  { competition: 'ARGENTINA', path: 'soccer/arg.1' },
  { competition: 'NBA', path: 'basketball/nba' },
  { competition: 'TENNIS', path: 'tennis/atp' },
];

interface EspnCompetitor {
  homeAway?: 'home' | 'away';
  score?: string | { displayValue?: string };
  winner?: boolean;
  team?: { displayName?: string; logo?: string };
  athlete?: { displayName?: string; flag?: { href?: string } };
  linescores?: Array<{ value?: number }>;
  records?: Array<{ summary?: string }>;
}

interface EspnCompetition {
  id: string;
  date: string;
  status?: { type?: { state?: 'pre' | 'in' | 'post'; completed?: boolean; description?: string } };
  competitors?: EspnCompetitor[];
  type?: { abbreviation?: string };
}

interface EspnEvent {
  id: string;
  name?: string;
  date: string;
  status?: EspnCompetition['status'];
  competitions?: EspnCompetition[];
  groupings?: Array<{ competitions?: EspnCompetition[] }>;
}

function limaKickoff(iso: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: LIMA_TIME_ZONE }).format(date);
  const time = new Intl.DateTimeFormat('es-PE', { timeZone: LIMA_TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  if (day === todayIsoLima()) return time;
  const label = new Intl.DateTimeFormat('es-PE', { timeZone: LIMA_TIME_ZONE, day: 'numeric', month: 'short' }).format(date);
  return `${label} ${time}`;
}

function competitorName(c: EspnCompetitor | undefined): string {
  return c?.team?.displayName ?? c?.athlete?.displayName ?? '';
}

function competitorScore(c: EspnCompetitor | undefined): string | undefined {
  if (!c) return undefined;
  if (typeof c.score === 'string') return c.score;
  if (c.score?.displayValue) return c.score.displayValue;
  if (c.linescores?.length) return c.linescores.map((l) => l.value ?? '').join(' ');
  return undefined;
}

function competitorLogo(c: EspnCompetitor | undefined): string {
  const name = competitorName(c);
  return clubCrest(name) ?? c?.team?.logo ?? c?.athlete?.flag?.href ?? '';
}

function mapStatus(state: string | undefined): MatchScoreItem['status'] {
  if (state === 'post') return 'FINALIZADO';
  if (state === 'in') return 'EN_VIVO';
  return 'PROGRAMADO_HOY';
}

function toMatchItem(competition: Competition, comp: EspnCompetition): MatchScoreItem | null {
  const competitors = comp.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const away = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
  const homeTeam = competitorName(home);
  const awayTeam = competitorName(away);
  if (!homeTeam || !awayTeam) return null;
  const status = mapStatus(comp.status?.type?.state);
  const homeScore = status === 'PROGRAMADO_HOY' ? undefined : competitorScore(home);
  const awayScore = status === 'PROGRAMADO_HOY' ? undefined : competitorScore(away);
  const kickoffTimeLima = limaKickoff(comp.date);
  const summaryHeadlineEs =
    status === 'PROGRAMADO_HOY'
      ? `${homeTeam} vs. ${awayTeam} · ${kickoffTimeLima}`
      : `${homeTeam} ${homeScore ?? ''}-${awayScore ?? ''} ${awayTeam} · ${status === 'EN_VIVO' ? 'En vivo' : 'Final'}`;
  return {
    id: `${competition}-${comp.id}`,
    competition,
    isAlianzaLimaHighlight: /alianza lima/i.test(`${homeTeam} ${awayTeam}`),
    status,
    kickoffTimeLima,
    homeTeam,
    homeLogoUrl: competitorLogo(home),
    awayTeam,
    awayLogoUrl: competitorLogo(away),
    homeScore,
    awayScore,
    summaryHeadlineEs,
  };
}

/** Partidos de las últimas y próximas 36 h de cada competición. */
async function fetchEspnMatches(feed: { competition: Competition; path: string }): Promise<MatchScoreItem[]> {
  const data = await fetchJson<{ events?: EspnEvent[] }>(`${ESPN_SITE}/${feed.path}/scoreboard`);
  const now = Date.now();
  const window = 36 * 3_600_000;
  return (data.events ?? [])
    .flatMap((event) => event.competitions ?? event.groupings?.flatMap((g) => g.competitions ?? []) ?? [])
    .filter((comp) => Math.abs(Date.parse(comp.date) - now) <= window)
    .map((comp) => toMatchItem(feed.competition, comp))
    .filter((m): m is MatchScoreItem => m !== null);
}

async function fetchAlianzaBanner(): Promise<MatchScoreItem> {
  const data = await fetchJson<{ events?: EspnEvent[] }>(`${ESPN_SITE}/soccer/per.1/teams/${ALIANZA_LIMA_ESPN_ID}/schedule`);
  const comps = (data.events ?? [])
    .flatMap((e) => e.competitions ?? [])
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const live = comps.find((c) => c.status?.type?.state === 'in');
  const lastPlayed = [...comps].reverse().find((c) => c.status?.type?.completed);
  const next = comps.find((c) => c.status?.type?.state === 'pre');
  const chosen = live ?? lastPlayed ?? next;
  if (!chosen) throw new Error('ESPN sin partidos de Alianza Lima');
  const item = toMatchItem('LIGA_1', chosen);
  if (!item) throw new Error('ESPN: partido de Alianza Lima sin equipos');
  if (!live && next && lastPlayed) {
    const nextItem = toMatchItem('LIGA_1', next);
    if (nextItem) {
      const rival = /alianza lima/i.test(nextItem.homeTeam) ? nextItem.awayTeam : nextItem.homeTeam;
      item.summaryHeadlineEs = `${item.summaryHeadlineEs} · Próximo: vs. ${rival}, ${nextItem.kickoffTimeLima}`;
    }
  }
  return item;
}

async function fetchLiga1Table(): Promise<EditionMasterPayload['sportsHub']['liga1TopTable']> {
  const data = await fetchJson<{
    children?: Array<{
      standings?: {
        entries?: Array<{
          team?: { displayName?: string; logos?: Array<{ href?: string }> };
          stats?: Array<{ name: string; value?: number; displayValue?: string }>;
        }>;
      };
    }>;
  }>('https://site.api.espn.com/apis/v2/sports/soccer/per.1/standings');
  const entries = data.children?.[0]?.standings?.entries ?? [];
  const stat = (e: (typeof entries)[number], name: string) => e.stats?.find((s) => s.name === name);
  return entries
    .map((e) => ({
      pos: stat(e, 'rank')?.value ?? 0,
      team: e.team?.displayName ?? '',
      logo: clubCrest(e.team?.displayName ?? '') ?? e.team?.logos?.[0]?.href ?? '',
      pts: stat(e, 'points')?.value ?? 0,
      gd: stat(e, 'pointDifferential')?.displayValue ?? '0',
    }))
    .filter((r) => r.team && r.pos > 0)
    .sort((a, b) => a.pos - b.pos)
    .slice(0, 5);
}

// ---------------------------------------------------------------------------
// F1 (Jolpica/Ergast) y UFC (ESPN)
// ---------------------------------------------------------------------------

interface ErgastRace {
  raceName: string;
  date: string;
  time?: string;
  Circuit: { circuitName: string };
  Results?: Array<{ position: string; Driver: { givenName: string; familyName: string }; Constructor: { name: string }; Time?: { time: string }; status: string }>;
}

async function fetchF1(): Promise<MotorsportAndCombatWidget['f1LatestOrNext']> {
  const [last, next] = await Promise.all([
    fetchJson<{ MRData: { RaceTable: { Races: ErgastRace[] } } }>('https://api.jolpi.ca/ergast/f1/current/last/results.json'),
    fetchJson<{ MRData: { RaceTable: { Races: ErgastRace[] } } }>('https://api.jolpi.ca/ergast/f1/current/next.json').catch(() => null),
  ]);
  const race = last.MRData.RaceTable.Races[0];
  if (!race) throw new Error('Jolpica sin resultados de la última carrera');
  const nextRace = next?.MRData.RaceTable.Races[0];
  const raceInstant = (r: ErgastRace) => new Date(`${r.date}T${r.time ?? '00:00:00Z'}`);
  const nextLabel = nextRace ? ` · Próximo: ${nextRace.raceName}, ${limaKickoff(raceInstant(nextRace).toISOString())}` : '';
  return {
    grandPrixName: race.raceName,
    circuitName: race.Circuit.circuitName,
    sessionStatus: `Resultado final${nextLabel}`,
    raceTimeLima: limaKickoff(raceInstant(race).toISOString()),
    topThreeOrGrid: (race.Results ?? []).slice(0, 3).map((r) => ({
      position: Number.parseInt(r.position, 10),
      driver: `${r.Driver.givenName} ${r.Driver.familyName}`,
      team: r.Constructor.name,
      timeOrGap: r.Time?.time ?? r.status,
    })),
  };
}

async function fetchUfc(): Promise<MotorsportAndCombatWidget['ufcLatestOrNext']> {
  const data = await fetchJson<{ events?: EspnEvent[] }>(`${ESPN_SITE}/mma/ufc/scoreboard`);
  const event = data.events?.[0];
  if (!event) throw new Error('ESPN sin evento UFC');
  // ESPN lista los combates del preliminar al estelar: los 5 últimos son la cartelera principal.
  const bouts = (event.competitions ?? []).slice(-5).reverse();
  return {
    eventName: event.name ?? 'UFC',
    dateTimeLima: limaKickoff(event.date),
    mainCardBouts: bouts.map((bout) => {
      const [a, b] = bout.competitors ?? [];
      const winner = (bout.competitors ?? []).find((c) => c.winner);
      return {
        fighterA: competitorName(a),
        recordA: a?.records?.[0]?.summary ?? '',
        fighterB: competitorName(b),
        recordB: b?.records?.[0]?.summary ?? '',
        weightClass: bout.type?.abbreviation ?? '',
        resultSummary: bout.status?.type?.completed && winner ? `Gana ${competitorName(winner)}` : undefined,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Esports (PandaScore — requiere PANDASCORE_API_KEY)
// ---------------------------------------------------------------------------

interface PandaMatch {
  id: number;
  begin_at: string | null;
  status: 'finished' | 'running' | 'not_started' | string;
  league?: { name?: string };
  tournament?: { tier?: string };
  opponents?: Array<{ opponent?: { name?: string; image_url?: string | null } }>;
  results?: Array<{ score?: number }>;
}

async function fetchEsports(): Promise<MatchScoreItem[]> {
  const key = process.env.PANDASCORE_API_KEY;
  if (!key) return [];
  const get = (path: string) => fetchJson<PandaMatch[]>(`https://api.pandascore.co${path}${path.includes('?') ? '&' : '?'}token=${key}`);
  const [lolRunning, lolPast, csPast] = await Promise.all([
    get('/lol/matches/running'),
    get('/lol/matches/past?per_page=8'),
    get('/csgo/matches/past?per_page=5'),
  ]);
  const map = (competition: Competition) => (m: PandaMatch): MatchScoreItem | null => {
    const [a, b] = m.opponents ?? [];
    if (!a?.opponent?.name || !b?.opponent?.name) return null;
    const status: MatchScoreItem['status'] = m.status === 'finished' ? 'FINALIZADO' : m.status === 'running' ? 'EN_VIVO' : 'PROGRAMADO_HOY';
    const homeScore = m.results?.[0]?.score;
    const awayScore = m.results?.[1]?.score;
    return {
      id: `${competition}-${m.id}`,
      competition,
      isAlianzaLimaHighlight: false,
      status,
      kickoffTimeLima: m.begin_at ? limaKickoff(m.begin_at) : '',
      homeTeam: a.opponent.name,
      homeLogoUrl: a.opponent.image_url ?? '',
      awayTeam: b.opponent.name,
      awayLogoUrl: b.opponent.image_url ?? '',
      homeScore,
      awayScore,
      summaryHeadlineEs: `${m.league?.name ?? ''}: ${a.opponent.name} ${homeScore ?? ''}-${awayScore ?? ''} ${b.opponent.name}`.trim(),
    };
  };
  const tierOk = (m: PandaMatch) => m.tournament?.tier === 's' || m.tournament?.tier === 'a';
  return [
    ...[...lolRunning, ...lolPast].filter(tierOk).map(map('ESPORTS_LOL')),
    ...csPast.filter(tierOk).map(map('ESPORTS_CS2')),
  ].filter((m): m is MatchScoreItem => m !== null);
}

// ---------------------------------------------------------------------------

export async function collectSports(log: RunLog, previous?: EditionMasterPayload['sportsHub'] | null): Promise<EditionMasterPayload['sportsHub']> {
  const [bannerR, tableR, f1R, ufcR, esportsR, ...matchResults] = await Promise.allSettled([
    fetchAlianzaBanner(),
    fetchLiga1Table(),
    fetchF1(),
    fetchUfc(),
    fetchEsports(),
    ...ESPN_FEEDS.map(fetchEspnMatches),
  ]);

  const take = <T>(r: PromiseSettledResult<T>, scope: string, fallback: T | undefined): T => {
    if (r.status === 'fulfilled') return r.value;
    log.warn(scope, r.reason);
    if (fallback === undefined) throw new Error(`${scope}: sin dato ni respaldo de la edición previa`);
    return fallback;
  };

  const matches: MatchScoreItem[] = [];
  matchResults.forEach((r, i) => {
    if (r.status === 'fulfilled') matches.push(...r.value);
    else log.warn(`ESPN ${ESPN_FEEDS[i]!.path}`, r.reason);
  });
  if (esportsR.status === 'fulfilled') matches.push(...esportsR.value);
  else log.warn('PandaScore', esportsR.reason);
  if (!process.env.PANDASCORE_API_KEY) log.info('Esports omitidos: falta PANDASCORE_API_KEY');

  return {
    alianzaLimaBanner: take(bannerR, 'Alianza Lima', previous?.alianzaLimaBanner),
    liga1TopTable: take(tableR, 'Tabla Liga 1', previous?.liga1TopTable),
    matches,
    f1AndUfc: {
      f1LatestOrNext: take(f1R, 'F1', previous?.f1AndUfc.f1LatestOrNext),
      ufcLatestOrNext: take(ufcR, 'UFC', previous?.f1AndUfc.ufcLatestOrNext),
    },
  };
}
