'use client';
import { useState } from 'react';
import type { HeadlineCognitiveFormat } from '@/types/meridiano';
import { CALIBRATION_BLOCKS, FORMAT_SAMPLES } from '@/config/calibration';
import { useReaderSession } from '@/components/ReaderSession';
import { useModalOpen } from '@/hooks/useModalOpen';

/**
 * Calibración del Día 1 (MD #4 §5): 60 segundos en 2 pasos. Se muestra tras el primer PIN si
 * `is_day_one_calibrated === false`. Puede posponerse: la portada funciona igual con afinidad neutra.
 * v1.3.1: en el celular es una hoja a pantalla completa con el pie fijo (antes la barra inferior
 * tapaba el botón «Siguiente» y la portada se desplazaba detrás).
 */
export function DayOneCalibrationModal() {
  const { authenticated, calibrated, markCalibrated, refreshProfile } = useReaderSession();
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [high, setHigh] = useState<Set<string>>(new Set());
  const [format, setFormat] = useState<HeadlineCognitiveFormat | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = authenticated && calibrated === false && !dismissed;
  useModalOpen(open);
  if (!open) return null;

  const toggle = (id: string) =>
    setHigh((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    const res = await fetch('/api/calibration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ highPriorityBlockIds: [...high], preferredFormat: format }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const json = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
      return setError(json?.error ?? 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    }
    markCalibrated();
    void refreshProfile();
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calibration-title"
    >
      <div className="flex h-[100dvh] w-full max-w-3xl flex-col bg-paper-hi shadow-[0_24px_70px_rgba(0,0,0,0.28)] sm:h-auto sm:max-h-[92dvh] sm:rounded-modal">
        <header className="shrink-0 border-b border-rule px-5 pt-[max(16px,env(safe-area-inset-top))] pb-3 sm:pt-4">
          <p className="m-0 font-head text-[13px] font-bold text-eco">Para ti · Paso {step} de 2</p>
          <h2 id="calibration-title" className="mt-1 mb-0 font-head text-[24px] leading-[1.1] font-extrabold tracking-[-0.02em] text-ink">
            {step === 1 ? '¿Qué temas te importan más?' : '¿Cuál de estos titulares abrirías primero?'}
          </h2>
          <p className="mt-1.5 mb-0 text-[15px] leading-[1.4] text-ink-2">
            {step === 1
              ? 'Toca los que quieras ver más arriba en tu portada. Con el tiempo, lo que de verdad lees manda más que esta elección.'
              : 'Es un ejemplo con un «Banco X» inventado: solo mide qué tipo de titular te atrae.'}
          </p>
        </header>

        <div className="modal-scroll min-h-0 flex-1 px-5 py-4">
          {step === 1 ? (
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
              {CALIBRATION_BLOCKS.map((b) => {
                const on = high.has(b.id);
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(b.id)}
                      className={`instant flex min-h-[52px] w-full items-center justify-between gap-3 rounded-float border px-4 py-2.5 text-left ${
                        on ? 'border-ink bg-ink text-paper' : 'border-rule-2 bg-paper text-ink'
                      }`}
                    >
                      <span className="font-head text-[15px] leading-[1.25] font-semibold">{b.label}</span>
                      <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[13px] ${on ? 'border-paper' : 'border-rule-2'}`}>
                        {on ? '✓' : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="m-0 list-none space-y-2 p-0">
              {FORMAT_SAMPLES.map((s) => (
                <li key={s.format}>
                  <button
                    type="button"
                    aria-pressed={format === s.format}
                    onClick={() => setFormat(s.format)}
                    className={`instant w-full rounded-float border px-4 py-3 text-left ${format === s.format ? 'border-ink bg-box' : 'border-rule-2 bg-paper'}`}
                  >
                    <span className="block font-head text-[20px] leading-[1.15] font-bold tracking-[-0.015em] text-ink">{s.headline}</span>
                    <span className="mt-1 block text-[13.5px] text-muted">{s.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="mt-3 mb-0 text-[14px] text-down">{error}</p> : null}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-rule px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setDismissed(true)} className="min-h-11 px-1 font-head text-[14px] font-semibold text-muted underline underline-offset-2">
            Más tarde
          </button>
          <div className="flex gap-2">
            {step === 2 ? (
              <button type="button" onClick={() => setStep(1)} className="pressable-editorial min-h-11 rounded-cap border border-rule-2 px-4 font-head text-[14px] font-bold text-ink">
                Atrás
              </button>
            ) : null}
            {step === 1 ? (
              <button type="button" onClick={() => setStep(2)} className="pressable-editorial min-h-11 rounded-cap bg-ink px-5 font-head text-[14px] font-bold text-paper">
                Siguiente{high.size ? ` · ${high.size}` : ''}
              </button>
            ) : (
              <button
                type="button"
                disabled={!format || saving}
                onClick={() => void save()}
                className="pressable-editorial min-h-11 rounded-cap bg-ink px-5 font-head text-[14px] font-bold text-paper disabled:opacity-40"
              >
                {saving ? 'Guardando…' : 'Listo'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
