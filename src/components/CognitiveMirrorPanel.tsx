'use client';
import type { UserCognitiveProfile } from '@/types/meridiano';
import { useReaderSession } from '@/components/ReaderSession';
import { SectionHead } from '@/components/SectionHead';

const AXES: Array<{ key: keyof UserCognitiveProfile['coordinates']; left: string; right: string }> = [
  { key: 'marketVsState', left: 'Estado', right: 'Mercado' },
  { key: 'institutionalVsDisruptive', left: 'Continuidad', right: 'Ruptura' },
  { key: 'atlanticVsMultipolar', left: 'Atlantista', right: 'Multipolar' },
  { key: 'shortTermVsStructural', left: 'Lo inmediato', right: 'Lo de fondo' },
];

const FORMAT_LABEL: Record<UserCognitiveProfile['preferredHeadlineFormat'], string> = {
  DATA_DRIVEN: 'los que traen una cifra dura',
  CONFLICT_DRIVEN: 'los de choque entre instituciones',
  STRATEGIC_ACTOR: 'los que giran en torno a un protagonista',
};

function word(v: number): string {
  const a = Math.abs(v);
  return a < 0.08 ? 'al centro' : a < 0.25 ? 'algo inclinado' : 'inclinado';
}

function Axis({ value, left, right }: { value: number; left: string; right: string }) {
  const v = Math.max(-1, Math.min(1, value));
  const p = 50 + v * 50;
  const signed = `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
  return (
    <div className="axis">
      <div className="axis-l">
        <b>{left}</b>
        <b>{right}</b>
      </div>
      <div className="axis-t" role="img" aria-label={`${left} frente a ${right}: ${word(v)} (${signed})`}>
        <span className="bar" style={{ left: `${Math.min(50, p)}%`, width: `${Math.abs(p - 50)}%` }} />
        <i style={{ left: `${p}%` }} />
      </div>
      <div className="axis-v">
        {word(v)} ({signed})
      </div>
    </div>
  );
}

/**
 * «Tu forma de leer» (MD #4 §4, prototipo v1.2): mide a qué postura le dedicas tiempo, no lo que
 * piensas. Su peso en la portada es 0: nunca oculta ni reordena noticias.
 */
export function CognitiveMirrorPanel({ onOpenHeadline }: { onOpenHeadline?: (headline: string) => void }) {
  const { loaded, authenticated, profile, profileError, requestPin, logout } = useReaderSession();
  const p = profile?.profile;

  return (
    <section aria-label="Tu forma de leer" className="sect mirror">
      <SectionHead
        title="Tu forma de leer"
        note={
          authenticated ? (
            <>
              Últimos 30 días ·{' '}
              <button type="button" onClick={() => void logout()} className="underline underline-offset-2">
                Salir
              </button>
            </>
          ) : (
            'Últimos 30 días'
          )
        }
      />
      <p>Mide a qué postura le dedicas tiempo, no lo que piensas. Nunca cambia qué noticias ves ni en qué orden.</p>
      {!loaded ? (
        <p>Cargando…</p>
      ) : !authenticated ? (
        <button
          type="button"
          onClick={() => requestPin('Con tu PIN guardamos qué lees y tu portada se ajusta a ti. Sin él, la lees igual.')}
          className="pressable-editorial rounded-cap border border-ink px-4 py-1.5 font-head text-[14px] font-bold text-ink"
        >
          Entrar o crear mi PIN
        </button>
      ) : !p ? (
        <p>{profileError ?? 'Calculando…'}</p>
      ) : (
        <>
          {AXES.map((a) => (
            <Axis key={a.key} value={p.coordinates[a.key]} left={a.left} right={a.right} />
          ))}
          <div className="rigor">
            <b className="num">{p.epistemicRigourScorePercent == null ? '—' : `${p.epistemicRigourScorePercent}%`}</b>
            <span>
              {p.epistemicRigourScorePercent == null
                ? `Rigor en calibración: llevas ${p.debateReadsCount30d} de 5 lecturas de debate.`
                : `Rigor: con qué frecuencia leíste las dos posturas en tus ${p.debateReadsCount30d} lecturas de debate.`}
            </span>
          </div>
          <p>
            Leíste {p.totalDossiersRead30d} {p.totalDossiersRead30d === 1 ? 'dossier' : 'dossiers'} en 30 días. Los titulares que más te atraen son {FORMAT_LABEL[p.preferredHeadlineFormat]}
            {p.topAffinityTopics.length ? `; tus temas: ${p.topAffinityTopics.map((t) => t.tag).join(', ')}.` : '.'}
          </p>
          {p.blindSpotTopics[0] ? (
            <div className="blind">
              <b>Tu punto ciego de hoy</b>
              {p.blindSpotTopics[0]}
              {onOpenHeadline ? (
                <>
                  <br />
                  <button type="button" onClick={() => onOpenHeadline(p.blindSpotTopics[0]!)}>
                    Léela en 2 minutos
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
