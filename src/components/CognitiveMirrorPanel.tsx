'use client';
import type { UserCognitiveProfile } from '@/types/meridiano';
import { useReaderSession } from '@/components/ReaderSession';

const AXES: Array<{ key: keyof UserCognitiveProfile['coordinates']; left: string; right: string }> = [
  { key: 'marketVsState', left: 'Estado', right: 'Mercado' },
  { key: 'institutionalVsDisruptive', left: 'Continuidad', right: 'Ruptura' },
  { key: 'atlanticVsMultipolar', left: 'Atlantismo', right: 'Multipolaridad' },
  { key: 'shortTermVsStructural', left: 'Corto plazo', right: 'Estructural' },
];

const FORMAT_LABEL: Record<UserCognitiveProfile['preferredHeadlineFormat'], string> = {
  DATA_DRIVEN: 'Cifras duras',
  CONFLICT_DRIVEN: 'Conflicto institucional',
  STRATEGIC_ACTOR: 'Actor estratégico',
};

function BipolarBar({ value, left, right }: { value: number; left: string; right: string }) {
  const pct = Math.max(-1, Math.min(1, value)) * 50;
  return (
    <div>
      <div className="type-meta flex justify-between text-[10.5px]">
        <span>{left}</span>
        <span className="tabular text-ink">{value >= 0 ? '+' : '−'}{Math.abs(value).toFixed(2)}</span>
        <span>{right}</span>
      </div>
      <div className="relative mt-1 h-2 border border-rule bg-paper">
        <span className="absolute top-0 bottom-0 left-1/2 w-px bg-rule-medium" aria-hidden="true" />
        <span
          className="absolute top-0 bottom-0 bg-navy"
          style={{ left: pct >= 0 ? '50%' : `${50 + pct}%`, width: `${Math.abs(pct)}%` }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

/**
 * Espejo Cognitivo (MD #2 §4.1 Módulo 5, MD #4 §4 v1.1). Se rotula "Dónde pones tu atención": pasar
 * tiempo en una tesis puede ser coincidir o examinarla críticamente. Su peso en la portada es 0.
 */
export function CognitiveMirrorPanel() {
  const { loaded, authenticated, profile, profileError, requestPin, logout } = useReaderSession();

  return (
    <section aria-label="Mi psicología y sesgo" className="border border-rule bg-surface">
      <header className="flex items-center justify-between border-b-2 border-rule-heavy px-3 py-2">
        <h2 className="type-kicker text-ink">Dónde pones tu atención</h2>
        {authenticated ? (
          <button type="button" onClick={() => void logout()} className="type-meta text-[10.5px] underline">
            Salir
          </button>
        ) : null}
      </header>
      <div className="space-y-3 px-3 py-3">
        {!loaded ? (
          <p className="type-meta">Cargando…</p>
        ) : !authenticated ? (
          <>
            <p className="type-deck text-[14px]">Tu espejo cognitivo mide a qué tesis y temas dedicas atención. Se activa con tu PIN.</p>
            <button type="button" onClick={() => requestPin('Ingresa tu PIN para ver tu espejo cognitivo.')} className="pressable-editorial type-kicker border border-ink px-3 py-1.5 text-ink">
              Ingresar PIN
            </button>
          </>
        ) : !profile ? (
          <p className="type-meta">{profileError ?? 'Calculando perfil…'}</p>
        ) : (
          <>
            {AXES.map((a) => (
              <BipolarBar key={a.key} value={profile.profile.coordinates[a.key]} left={a.left} right={a.right} />
            ))}
            <div className="grid grid-cols-2 gap-2 border-t border-rule pt-3">
              <div>
                <p className="type-kicker text-[10px] text-ink-muted">Rigor epistémico</p>
                <p className="tabular text-[20px] font-bold text-ink">
                  {profile.profile.epistemicRigourScorePercent == null ? 'Calibrando…' : `${profile.profile.epistemicRigourScorePercent}%`}
                </p>
                {profile.profile.epistemicRigourScorePercent == null ? (
                  <p className="type-meta text-[10.5px]">{profile.profile.debateReadsCount30d}/5 lecturas de debate</p>
                ) : null}
              </div>
              <div>
                <p className="type-kicker text-[10px] text-ink-muted">Leídos 30 días</p>
                <p className="tabular text-[20px] font-bold text-ink">{profile.profile.totalDossiersRead30d}</p>
                <p className="type-meta text-[10.5px]">Formato: {FORMAT_LABEL[profile.profile.preferredHeadlineFormat]}</p>
              </div>
            </div>
            {profile.profile.topAffinityTopics.length ? (
              <div className="border-t border-rule pt-2">
                <p className="type-kicker text-[10px] text-ink-muted">Temas de mayor atracción</p>
                <ul className="mt-1 flex flex-wrap gap-1">
                  {profile.profile.topAffinityTopics.map((t) => (
                    <li key={t.tag} className="type-meta border border-rule px-1.5 py-0.5 text-ink">
                      {t.tag} <span className="tabular">{t.score}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {profile.profile.blindSpotTopics.length ? (
              <div className="border-t border-l-[3px] border-t-rule border-l-crimson pt-2 pl-2">
                <p className="type-kicker text-[10px] text-crimson">Puntos ciegos de hoy</p>
                <ul className="type-deck mt-1 list-disc pl-4 text-[13.5px]">
                  {profile.profile.blindSpotTopics.slice(0, 3).map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {profile.profile.sundayAuditSummaryEs ? (
              <div className="border-t border-rule pt-2">
                <p className="type-kicker text-[10px] text-navy">Auditoría dominical</p>
                <p className="type-deck mt-1 text-[13.5px]">{profile.profile.sundayAuditSummaryEs}</p>
              </div>
            ) : null}
            <p className="type-meta border-t border-rule pt-2 text-[10.5px]">Peso de este panel en tu portada: 0.00. Nunca oculta ni inclina noticias.</p>
          </>
        )}
      </div>
    </section>
  );
}
