'use client';
import { useState } from 'react';
import type { EditionMasterPayload, MatchScoreItem } from '@/types/meridiano';
import { SectionHead } from '@/components/SectionHead';

type Hub = EditionMasterPayload['sportsHub'];
type TabKey = 'LIGA1' | 'EUROPA' | 'NBA_TENIS' | 'F1_UFC' | 'ESPORTS';

const TABS: Array<{ key: TabKey; label: string; competitions: MatchScoreItem['competition'][] }> = [
  { key: 'LIGA1', label: 'Liga 1', competitions: ['LIGA_1', 'LIBERTADORES', 'ARGENTINA'] },
  { key: 'EUROPA', label: 'Europa', competitions: ['CHAMPIONS', 'PREMIER', 'LALIGA', 'SERIE_A', 'BUNDESLIGA'] },
  { key: 'NBA_TENIS', label: 'NBA y tenis', competitions: ['NBA', 'TENNIS'] },
  { key: 'F1_UFC', label: 'F1 y UFC', competitions: [] },
  { key: 'ESPORTS', label: 'Esports', competitions: ['ESPORTS_LOL', 'ESPORTS_CS2'] },
];

const COMPETITION_LABEL: Record<MatchScoreItem['competition'], string> = {
  LIGA_1: 'Liga 1', CHAMPIONS: 'Champions', LIBERTADORES: 'Libertadores', PREMIER: 'Premier', LALIGA: 'LaLiga',
  SERIE_A: 'Serie A', BUNDESLIGA: 'Bundesliga', ARGENTINA: 'Argentina', NBA: 'NBA', TENNIS: 'ATP',
  ESPORTS_LOL: 'LoL', ESPORTS_CS2: 'CS2',
};

function Crest({ src, size = 16 }: { src: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="shrink-0" style={{ width: size, height: size }} aria-hidden="true" />;
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

function StatusLabel({ status, time }: { status: MatchScoreItem['status']; time: string }) {
  if (status === 'EN_VIVO')
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-down">
        <span className="indicator-dot animate-pulse" aria-hidden="true" />
        En vivo
      </span>
    );
  return <span>{status === 'FINALIZADO' ? 'Final' : `Hoy, ${time}`}</span>;
}

function MatchRow({ match, highlight = false }: { match: MatchScoreItem; highlight?: boolean }) {
  const scored = match.homeScore !== undefined && match.awayScore !== undefined;
  return (
    <li className={`border-b border-rule py-2 ${highlight ? 'bg-box px-2' : ''}`}>
      <p className="m-0 flex items-baseline justify-between gap-2 text-[12.5px] text-muted">
        <span className="font-head font-bold">{COMPETITION_LABEL[match.competition]}</span>
        <StatusLabel status={match.status} time={match.kickoffTimeLima} />
      </p>
      {(
        [
          [match.homeTeam, match.homeLogoUrl, match.homeScore],
          [match.awayTeam, match.awayLogoUrl, match.awayScore],
        ] as const
      ).map(([team, logo, score]) => (
        <p key={team} className="m-0 mt-1 flex items-center gap-2 text-[14.5px]">
          <Crest src={logo} />
          <span className="min-w-0 flex-1 truncate font-semibold">{team}</span>
          {scored ? <span className="num font-head font-extrabold">{score}</span> : null}
        </p>
      ))}
    </li>
  );
}

/**
 * Deportes (MD #3 §5.2; v1.5 para todos): el club destacado es el que eligió cada lector; sin club
 * elegido, solo la tabla y los resultados. Resultados directos, sin blur anti-spoiler.
 */
export function SportsAndEsportsHub({ hub, team, hideHeader = false }: { hub: Hub; team?: string | null; hideHeader?: boolean }) {
  const [tab, setTab] = useState<TabKey>('LIGA1');
  const active = TABS.find((t) => t.key === tab)!;
  const matches = hub.matches.filter((m) => active.competitions.includes(m.competition));
  const { f1LatestOrNext: f1, ufcLatestOrNext: ufc } = hub.f1AndUfc;

  // Club del lector: la tarjeta de Alianza Lima que trae la ingesta, o su último/próximo partido de la Liga 1.
  const t = team?.trim().toLowerCase() || null;
  const has = (name: string) => Boolean(t && name.toLowerCase().includes(t));
  const banner = hub.alianzaLimaBanner;
  const teamMatch = !t ? null : t.includes('alianza lima') ? banner : (hub.matches.find((m) => m.competition === 'LIGA_1' && (has(m.homeTeam) || has(m.awayTeam))) ?? null);
  const teamRow = t ? hub.liga1TopTable.find((r) => has(r.team)) : undefined;
  const crest = teamMatch ? (has(teamMatch.homeTeam) ? teamMatch.homeLogoUrl : teamMatch.awayLogoUrl) : (teamRow?.logo ?? '');
  const scored = teamMatch ? teamMatch.homeScore !== undefined && teamMatch.awayScore !== undefined : false;
  const note = teamMatch && 'summaryHeadlineEs' in teamMatch ? String(teamMatch.summaryHeadlineEs).split(' · ').slice(1).join(' · ') : '';

  return (
    <section id="deportes" aria-label="Deportes" className="sect sec-DEPORTES">
      {!hideHeader ? <SectionHead title="Deportes" note="Resultados al día" /> : null}

      {t ? (
        <>
          <div className="club">
            <span className="grid h-[52px] w-[52px] place-items-center">
              <Crest src={crest} size={44} />
            </span>
            <div className="min-w-0">
              <h3>{team}</h3>
              <p>{teamRow ? `${teamRow.pos}.º en la Liga 1, ${teamRow.pts} puntos.` : 'Tu equipo'}</p>
            </div>
          </div>
          {teamMatch ? (
            <div className="score">
              <span className="tm">{teamMatch.homeTeam}</span>
              <span className="sc">{scored ? `${teamMatch.homeScore} – ${teamMatch.awayScore}` : teamMatch.kickoffTimeLima}</span>
              <span className="tm">{teamMatch.awayTeam}</span>
              <small>{note || (teamMatch.status === 'FINALIZADO' ? 'Último partido' : `Hoy, ${teamMatch.kickoffTimeLima}`)}</small>
            </div>
          ) : null}
        </>
      ) : null}

      {/* Tabla de la Liga 1 */}
      {hub.liga1TopTable.length ? (
        <table className="tbl mb-3 table-fixed">
          <caption className="sub-h mt-0 text-left">Liga 1 · los cinco primeros</caption>
          <thead>
            <tr>
              <th className="w-6">#</th>
              <th>Equipo</th>
              <th className="r w-10">Dif.</th>
              <th className="r w-10">Pts</th>
            </tr>
          </thead>
          <tbody>
            {hub.liga1TopTable.map((row) => (
              <tr key={row.team} className={has(row.team) ? 'hl' : undefined}>
                <td className="num text-muted">{row.pos}</td>
                <td>
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Crest src={row.logo} />
                    <span className="truncate">{row.team}</span>
                  </span>
                </td>
                <td className="num r text-muted">{row.gd}</td>
                <td className="num r font-semibold">{row.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {/* Selector de competiciones (0 ms) */}
      <div role="tablist" aria-label="Competiciones" className="tabs">
        {TABS.map((t) => (
          <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className="tab instant">
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'F1_UFC' ? (
          <div className="space-y-4">
            <div>
              <p className="m-0 font-head text-[15px] font-bold">F1 · {f1.grandPrixName}</p>
              <p className="m-0 text-[13.5px] text-muted">
                {f1.circuitName} · {f1.raceTimeLima}
              </p>
              <ol className="m-0 mt-1 list-none p-0">
                {f1.topThreeOrGrid.map((d) => (
                  <li key={d.position} className="flex h-[34px] items-center gap-2 border-b border-rule text-[14.5px]">
                    <span className="num w-5 text-muted">{d.position}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{d.driver}</span>
                    <span className="num text-muted">{d.timeOrGap}</span>
                  </li>
                ))}
              </ol>
              <p className="m-0 mt-1 text-[13px] text-muted">{f1.sessionStatus}</p>
            </div>
            <div>
              <p className="m-0 font-head text-[15px] font-bold">{ufc.eventName}</p>
              <p className="m-0 text-[13.5px] text-muted">{ufc.dateTimeLima}</p>
              <ul className="m-0 mt-1 list-none p-0">
                {ufc.mainCardBouts.map((b) => (
                  <li key={`${b.fighterA}-${b.fighterB}`} className="border-b border-rule py-1.5 text-[14.5px]">
                    <span className="font-semibold">{b.fighterA}</span> <span className="text-muted">({b.recordA})</span> vs. <span className="font-semibold">{b.fighterB}</span>{' '}
                    <span className="text-muted">({b.recordB})</span>
                    <span className="block text-[13px] text-muted">
                      {b.weightClass}
                      {b.resultSummary ? ` · ${b.resultSummary}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : matches.length ? (
          <ul className="m-0 list-none p-0">
            {matches.slice(0, 8).map((m) => (
              <MatchRow key={m.id} match={m} highlight={has(m.homeTeam) || has(m.awayTeam)} />
            ))}
          </ul>
        ) : (
          <p className="m-0 py-2 text-[14.5px] text-muted">
            {tab === 'ESPORTS' ? 'Sin resultados de esports: PandaScore no está configurado o no hay partidos de primer nivel.' : 'Sin partidos en las últimas ni en las próximas 36 horas.'}
          </p>
        )}
      </div>
    </section>
  );
}
