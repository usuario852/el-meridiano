'use client';
import { useState } from 'react';
import type { HeadlineCognitiveFormat } from '@/types/meridiano';
import { CALIBRATION_BLOCKS, FORMAT_SAMPLES } from '@/config/calibration';
import { useReaderSession } from '@/components/ReaderSession';

/**
 * Calibración del Día 1 (MD #4 §5): 60 segundos en 2 pasos. Se muestra tras el primer PIN si
 * `is_day_one_calibrated === false`. Puede posponerse: la portada funciona igual con afinidad neutra.
 */
export function DayOneCalibrationModal() {
  const { authenticated, calibrated, markCalibrated, refreshProfile } = useReaderSession();
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [high, setHigh] = useState<Set<string>>(new Set());
  const [format, setFormat] = useState<HeadlineCognitiveFormat | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authenticated || calibrated !== false || dismissed) return null;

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
      return setError(json?.error ?? 'No se pudo guardar la calibración');
    }
    markCalibrated();
    void refreshProfile();
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-[rgba(17,17,17,0.55)] p-4" role="dialog" aria-modal="true" aria-labelledby="calibration-title">
      <div className="overlay-surface flex max-h-[92dvh] w-full max-w-3xl flex-col border border-ink">
        <header className="border-b-2 border-rule-strong px-5 py-3">
          <p className="font-head text-[13px] leading-[1.3] font-bold text-eco">Calibración del Día 1 · Paso {step} de 2</p>
          <h2 id="calibration-title" className="font-head text-[22px] leading-[1.12] font-bold tracking-[-0.018em] mt-1 text-ink">
            {step === 1 ? 'Marca tus pilares de Prioridad Alta' : '¿Cuál de estos titulares abrirías primero?'}
          </h2>
          <p className="type-deck mt-1 text-[14px]">
            {step === 1
              ? 'Cada pilar marcado sube esos temas en tu portada desde mañana; en unas 3 semanas manda tu lectura real.'
              : 'Ejemplo ilustrativo con un "Banco X" ficticio: no es una noticia. Solo mide qué formato te atrae.'}
          </p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {step === 1 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {CALIBRATION_BLOCKS.map((b) => {
                const on = high.has(b.id);
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(b.id)}
                      className={`instant flex w-full items-center justify-between gap-2 border px-3 py-2.5 text-left ${on ? 'border-ink bg-ink text-paper' : 'border-rule bg-paper text-ink hover:bg-box'}`}
                    >
                      <span className="font-head text-[13px] font-semibold">{b.label}</span>
                      <span className="font-head text-[13px] leading-[1.3] font-bold shrink-0 text-[9.5px]">{on ? 'Prioridad alta' : 'Normal'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="space-y-2">
              {FORMAT_SAMPLES.map((s) => (
                <li key={s.format}>
                  <button
                    type="button"
                    aria-pressed={format === s.format}
                    onClick={() => setFormat(s.format)}
                    className={`instant w-full border px-4 py-3 text-left ${format === s.format ? 'border-ink bg-box' : 'border-rule bg-paper hover:bg-box'}`}
                  >
                    <span className="font-head text-[22px] leading-[1.12] font-bold tracking-[-0.018em] block text-ink">{s.headline}</span>
                    <span className="type-meta mt-1 block">{s.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="type-meta mt-3 text-down">{error}</p> : null}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-rule px-5 py-3">
          <button type="button" onClick={() => setDismissed(true)} className="font-head text-[13px] leading-[1.3] font-bold text-muted underline">
            Más tarde
          </button>
          <div className="flex gap-2">
            {step === 2 ? (
              <button type="button" onClick={() => setStep(1)} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-rule px-3 py-2 text-ink-2">
                ← Atrás
              </button>
            ) : null}
            {step === 1 ? (
              <button type="button" onClick={() => setStep(2)} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-ink bg-ink px-3 py-2 text-paper">
                Siguiente → ({high.size} de alta prioridad)
              </button>
            ) : (
              <button type="button" disabled={!format || saving} onClick={() => void save()} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-ink bg-ink px-3 py-2 text-paper disabled:opacity-40">
                {saving ? 'Guardando…' : 'Calibrar mi portada'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
