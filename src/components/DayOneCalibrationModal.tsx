'use client';
import { useEffect, useState } from 'react';
import type { StoryTopic } from '@/types/meridiano';
import { ALL_TOPICS, TEAMS, type ReaderPrefs } from '@/lib/reader-prefs';
import { useReaderSession } from '@/components/ReaderSession';
import { useModalOpen } from '@/hooks/useModalOpen';

/**
 * «Arma tu portada» (v1.5; reemplaza la Calibración del Día 1). Paso 1: temas. Paso 2: equipo de
 * fútbol y si quiere ver mercados y bancos. Aparece al crear la cuenta y desde «Tus temas».
 * En el celular es una hoja a pantalla completa con el pie fijo.
 */
export function DayOneCalibrationModal() {
  const { authenticated, calibrated, prefs, savePrefs, prefsOpen, closePrefs } = useReaderSession();
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [topics, setTopics] = useState<Set<StoryTopic>>(new Set());
  const [team, setTeam] = useState<string | null>(null);
  const [otherTeam, setOtherTeam] = useState('');
  const [showMarkets, setShowMarkets] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = authenticated && (prefsOpen || (calibrated === false && !dismissed));
  useModalOpen(open);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError(null);
    setTopics(new Set(prefs?.topics ?? []));
    const known = prefs?.team && (TEAMS as readonly string[]).includes(prefs.team);
    setTeam(prefs?.team ? (known ? prefs.team : 'otro') : null);
    setOtherTeam(prefs?.team && !known ? prefs.team : '');
    setShowMarkets(prefs?.showMarkets ?? false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDismissed(true);
        closePrefs();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, prefs, closePrefs]);

  if (!open) return null;

  const close = () => {
    setDismissed(true);
    closePrefs();
  };
  const toggle = (id: StoryTopic) =>
    setTopics((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    const chosen: ReaderPrefs = { topics: [...topics], team: team === 'otro' ? otherTeam.trim() || null : team, showMarkets: showMarkets || topics.has('MERCADOS') };
    const err = await savePrefs(chosen);
    setSaving(false);
    if (err) setError(err);
  };

  const chip = (on: boolean) =>
    `instant min-h-11 rounded-cap border px-4 text-left font-head text-[15px] font-semibold ${on ? 'border-ink bg-ink text-paper' : 'border-rule-2 bg-paper text-ink'}`;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="calibration-title" onClick={close}>
      <div className="flex h-[100dvh] w-full max-w-3xl flex-col bg-paper-hi shadow-[0_24px_70px_rgba(0,0,0,0.28)] sm:h-auto sm:max-h-[92dvh] sm:rounded-modal" onClick={(e) => e.stopPropagation()}>
        <header className="shrink-0 border-b border-rule px-5 pt-[max(16px,env(safe-area-inset-top))] pb-3 sm:pt-4">
          <p className="m-0 font-head text-[13px] font-bold text-eco">Arma tu portada · Paso {step} de 2</p>
          <h2 id="calibration-title" className="mt-1 mb-0 font-head text-[24px] leading-[1.1] font-extrabold tracking-[-0.02em] text-ink">
            {step === 1 ? '¿Qué temas te interesan?' : 'Tu equipo y los mercados'}
          </h2>
          <p className="mt-1.5 mb-0 text-[15px] leading-[1.4] text-ink-2">
            {step === 1
              ? 'Marca los que quieras ver más arriba. Las noticias grandes del día siempre aparecen, elijas lo que elijas.'
              : 'Si sigues a un club, sus noticias suben en tu portada. También puedes desplegar todas las tablas de divisas y metales desde el inicio.'}
          </p>
        </header>

        <div className="modal-scroll min-h-0 flex-1 px-5 py-4">
          {step === 1 ? (
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
              {ALL_TOPICS.map((t) => {
                const on = topics.has(t.id);
                return (
                  <li key={t.id}>
                    <button type="button" aria-pressed={on} onClick={() => toggle(t.id)} className={`instant flex min-h-[58px] w-full items-center justify-between gap-3 rounded-float border px-4 py-2.5 text-left ${on ? 'border-ink bg-ink text-paper' : 'border-rule-2 bg-paper text-ink'}`}>
                      <span className="min-w-0">
                        <span className="block font-head text-[15.5px] leading-[1.2] font-bold">{t.label}</span>
                        <span className={`block text-[13px] leading-[1.3] ${on ? 'text-paper opacity-80' : 'text-muted'}`}>{t.hint}</span>
                      </span>
                      <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[13px] ${on ? 'border-paper' : 'border-rule-2'}`}>
                        {on ? '✓' : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="space-y-6">
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-2 font-head text-[15px] font-bold text-ink">¿Sigues a un club peruano?</legend>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={team === null} onClick={() => setTeam(null)} className={chip(team === null)}>
                    Ninguno
                  </button>
                  {TEAMS.map((t) => (
                    <button key={t} type="button" aria-pressed={team === t} onClick={() => setTeam(t)} className={chip(team === t)}>
                      {t}
                    </button>
                  ))}
                  <button type="button" aria-pressed={team === 'otro'} onClick={() => setTeam('otro')} className={chip(team === 'otro')}>
                    Otro
                  </button>
                </div>
                {team === 'otro' ? (
                  <input
                    value={otherTeam}
                    onChange={(e) => setOtherTeam(e.target.value)}
                    maxLength={40}
                    placeholder="Nombre del club"
                    aria-label="Nombre de tu club"
                    className="mt-3 h-12 w-full rounded-float border border-rule-2 bg-paper px-3 text-[17px] text-ink outline-none focus:border-ink"
                  />
                ) : null}
              </fieldset>
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-2 font-head text-[15px] font-bold text-ink">¿Quieres ver mercados y bancos destacados?</legend>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={showMarkets} onClick={() => setShowMarkets(true)} className={chip(showMarkets)}>
                    Sí, dólar, bolsa y bancos arriba
                  </button>
                  <button type="button" aria-pressed={!showMarkets} onClick={() => setShowMarkets(false)} className={chip(!showMarkets)}>
                    No, solo lo esencial
                  </button>
                </div>
              </fieldset>
            </div>
          )}
          {error ? <p className="mt-3 mb-0 text-[14px] text-down">{error}</p> : null}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-rule px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={close} className="min-h-11 px-1 font-head text-[14px] font-semibold text-muted underline underline-offset-2">
            {prefsOpen ? 'Cancelar' : 'Más tarde'}
          </button>
          <div className="flex gap-2">
            {step === 2 ? (
              <button type="button" onClick={() => setStep(1)} className="pressable-editorial min-h-11 rounded-cap border border-rule-2 px-4 font-head text-[14px] font-bold text-ink">
                Atrás
              </button>
            ) : null}
            {step === 1 ? (
              <button type="button" onClick={() => setStep(2)} className="pressable-editorial min-h-11 rounded-cap bg-ink px-5 font-head text-[14px] font-bold text-paper">
                Siguiente{topics.size ? ` · ${topics.size}` : ''}
              </button>
            ) : (
              <button type="button" disabled={saving} onClick={() => void save()} className="pressable-editorial min-h-11 rounded-cap bg-ink px-5 font-head text-[14px] font-bold text-paper disabled:opacity-40">
                {saving ? 'Guardando…' : 'Listo'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
