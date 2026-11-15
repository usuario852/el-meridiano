'use client';
import { useState } from 'react';
import type { EditionMasterPayload, MatchScoreItem } from '@/types/meridiano';

type Hub = EditionMasterPayload['sportsHub'];
type TabKey = 'LIGA1' | 'EUROPA' | 'NBA_TENIS' | 'F1_UFC' | 'ESPORTS';

const TABS: Array<{ key: TabKey; label: string; competitions: MatchScoreItem['competition'][] }> = [
  { key: 'LIGA1', label: 'Liga 1 y Libertadores', competitions: ['LIGA_1', 'LIBERTADORES', 'ARGENTINA'] },
  { key: 'EUROPA', label: 'Champions y Europa', competitions: ['CHAMPIONS', 'PREMIER', 'LALIGA', 'SERIE_A', 'BUNDESLIGA'] },
  { key: 'NBA_TENIS', label: 'NBA / Tenis', competitions: ['NBA', 'TENNIS'] },
  { key: 'F1_UFC', label: 'F1 / UFC', competitions: [] },
  { key: 'ESPORTS', label: 'Esports', competitions: ['ESPORTS_LOL', 'ESPORTS_CS2'] },
];

const COMPETITION_LABEL: Record<MatchScoreItem['competition'], string> = {
  LIGA_1: 'Liga 1', CHAMPIONS: 'Champions', LIBERTADORES: 'Libertadores', PREMIER: 'Premier', LALIGA: 'LaLiga',
  SERIE_A: 'Serie A', BUNDESLIGA: 'Bundesliga', ARGENTINA: 'Argentina', NBA: 'NBA', TENNIS: 'ATP',
  ESPORTS_LOL: 'LoL', ESPORTS_CS2: 'CS2',
};

function Crest({ src }: { src: string }) {
  return src ? <img src={src} alt="" loading="lazy" className="h-4 w-4 shrink-0 object-contain" /> : <span className="h-4 w-4 shrink-0" />;
}

function StatusBadge({ status }: { status: MatchScoreItem['status'] }) {
  if (status === 'EN_VIVO')
    return (
      <span className="type-kicker inline-flex items-center gap-1 text-[9.5px] text-crimson">
        <span className="indicator-dot animate-pulse" aria-hidden="true" />
        En vivo
      </span>
    );
  return <span className="type-kicker text-[9.5px] text-ink-muted">{status === 'FINALIZADO' ? 'Final' : 'Hoy'}</span>;
}

function MatchRow({ match }: { match: MatchScoreItem }) {
  const scored = match.homeScore !== undefined && match.awayScore !== undefined;
  return (
    <li className={`py-1.5 ${match.isAlianzaLimaHighlight ? 'border-l-2 border-l-navy pl-2' : ''}`}>
      <p className="flex items-center justify-between gap-2">
        <span className="type-kicker text-[9.5px] text-ink-muted">{COMPETITION_LABEL[match.competition]}</span>
        <span className="flex items-center gap-2">
          <StatusBadge status={match.status} />
          <time className="type-meta">{match.kickoffTimeLima}</time>
        </span>
      </p>
      {[
        [match.homeTeam, match.homeLogoUrl, match.homeScore],
        [match.awayTeam, match.awayLogoUrl, match.awayScore],
      ].map(([team, logo, score]) => (
        <p key={String(team)} className="mt-0.5 flex items-center gap-2">
          <Crest src={String(logo)} />
          <span className="type-compact min-w-0 flex-1 truncate text-[14px]">{team}</span>
          {scored ? <span className="type-data font-semibold text-ink">{score}</span> : null}
        </p>
      ))}
    </li>
  );
}

/** Hub Deportivo y Esports (MD #3 §5.2): resultados directos, sin blur anti-spoiler. */
export function SportsAndEsportsHub({ hub }: { hub: Hub }) {
  const [tab, setTab] = useState<TabKey>('LIGA1');
  const banner = hub.alianzaLimaBanner;
  const alianzaIsHome = /alianza lima/i.test(banner.homeTeam);
  const alianzaCrest = alianzaIsHome ? banner.homeLogoUrl : banner.awayLogoUrl;
  const alianzaPos = hub.liga1TopTable.find((r) => /alianza lima/i.test(r.team))?.pos;
  const active = TABS.find((t) => t.key === tab)!;
  const matches = hub.matches.filter((m) => active.competitions.includes(m.competition));
  const { f1LatestOrNext: f1, ufcLatestOrNext: ufc } = hub.f1AndUfc;

  return (
    <section aria-label="Pulso deportivo" className="border-t-2 border-rule-heavy pt-2">
      <h2 className="type-kicker text-ink">Pulso Deportivo</h2>

      {/* Radar Blanquiazul */}
      <div className="mt-2 border border-rule bg-surface p-2.5">
        <p className="flex items-center gap-2">
          {alianzaCrest ? <img src={alianzaCrest} alt="" className="h-7 w-7 object-contain" /> : null}
          <span className="type-kicker text-navy">Radar Blanquiazul</span>
          {alianzaPos ? <span className="type-meta ml-auto">{alianzaPos}.º Liga 1</span> : null}
        </p>
        <p className="mt-1.5 flex items-center justify-between gap-2">
          <span className="type-compact min-w-0 truncate text-[14px]">{banner.homeTeam}</span>
          <span className="type-data shrink-0 text-[15px] font-bold text-ink">
            {banner.homeScore !== undefined ? `${banner.homeScore} – ${banner.awayScore}` : banner.kickoffTimeLima}
          </span>
          <span className="type-compact min-w-0 truncate text-right text-[14px]">{banner.awayTeam}</span>
        </p>
        <p className="type-meta mt-1">{banner.summaryHeadlineEs.split(' · ').slice(1).join(' · ') || banner.kickoffTimeLima}</p>
      </div>

      {/* Top 5 Liga 1 */}
      {hub.liga1TopTable.length ? (
        <table className="type-data mt-2 w-full border-collapse">
          <caption className="type-kicker py-1 text-left text-[10px] text-ink-muted">Liga 1 · Top 5</caption>
          <tbody>
            {hub.liga1TopTable.map((row) => (
              <tr key={row.team} className={`h-7 border-b border-rule ${/alianza lima/i.test(row.team) ? 'bg-surface' : ''}`}>
                <td className="w-5 text-ink-muted">{row.pos}</td>
                <td className="max-w-0">
                  <span className="flex items-center gap-1.5">
                    <Crest src={row.logo} />
                    <span className="truncate font-[family-name:var(--font-ui)] text-[12px] font-semibold text-ink">{row.team}</span>
                  </span>
                </td>
                <td className="w-9 text-right text-ink-muted">{row.gd}</td>
                <td className="w-9 text-right font-semibold">{row.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {/* Selector de competiciones (0ms) */}
      <div role="tablist" className="mt-3 flex flex-wrap gap-px border-b border-rule">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`instant type-kicker px-1.5 py-1 text-[10px] ${tab === t.key ? 'bg-ink text-paper' : 'text-ink-secondary hover:bg-surface-hover'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="pt-1">
        {tab === 'F1_UFC' ? (
          <div className="space-y-3 pt-1">
            <div>
              <p className="type-kicker text-ink">F1 · {f1.grandPrixName}</p>
              <p className="type-meta">
                {f1.circuitName} · {f1.raceTimeLima}
              </p>
              <ol className="mt-1 divide-y divide-rule">
                {f1.topThreeOrGrid.map((d) => (
                  <li key={d.position} className="type-data flex h-7 items-center gap-2">
                    <span className="w-4 text-ink-muted">{d.position}</span>
                    <span className="min-w-0 flex-1 truncate font-[family-name:var(--font-ui)] text-[12px] font-semibold text-ink">{d.driver}</span>
                    <span className="text-ink-muted">{d.timeOrGap}</span>
                  </li>
                ))}
              </ol>
              <p className="type-meta mt-1">{f1.sessionStatus}</p>
            </div>
            <div>
              <p className="type-kicker text-ink">{ufc.eventName}</p>
              <p className="type-meta">{ufc.dateTimeLima}</p>
              <ul className="mt-1 divide-y divide-rule">
                {ufc.mainCardBouts.map((b) => (
                  <li key={`${b.fighterA}-${b.fighterB}`} className="py-1.5">
                    <p className="type-compact text-[13.5px]">
                      {b.fighterA} <span className="type-meta">({b.recordA})</span> vs. {b.fighterB} <span className="type-meta">({b.recordB})</span>
                    </p>
                    <p className="type-meta">
                      {b.weightClass}
                      {b.resultSummary ? ` · ${b.resultSummary}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : matches.length ? (
          <ul className="divide-y divide-rule">
            {matches.slice(0, 8).map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </ul>
        ) : (
          <p className="type-meta py-2">
            {tab === 'ESPORTS' ? 'Sin resultados de esports (PandaScore no configurado o sin partidos tier S/A).' : 'Sin partidos en las últimas ni próximas 36 horas.'}
          </p>
        )}
      </div>
    </section>
  );
}
