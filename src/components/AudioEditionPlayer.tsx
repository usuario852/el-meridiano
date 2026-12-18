'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const SPEEDS = [1, 1.25, 1.5] as const;

function pickSpanishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => /^es-PE/i.test(v.lang)) ??
    voices.find((v) => /^es-(419|MX|CO|CL|AR|US)/i.test(v.lang)) ??
    voices.find((v) => /^es/i.test(v.lang)) ??
    null
  );
}

/**
 * Reproductor editorial «Escuchar la edición» (~3 min) usando Web Speech API nativa ($0).
 * Sin dependencias externas, sin gradientes ni ruido visual; controles claros Play/Pausa,
 * siguiente/anterior, velocidad 1×/1.25×/1.5× y apertura directa del dossier en curso.
 */
export function AudioEditionPlayer({
  items,
  onOpen,
  onActiveIndexChange,
}: {
  items: Array<{ line: string; dossierId: string }>;
  onOpen: (dossierId: string) => void;
  onActiveIndexChange?: (idx: number | null) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [index, setIndex] = useState<number>(0);
  const [speedIdx, setSpeedIdx] = useState<number>(0);
  const runIdRef = useRef(0);
  const speed = SPEEDS[speedIdx]!;

  useEffect(() => {
    setSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    onActiveIndexChange?.(state === 'idle' ? null : index);
  }, [state, index, onActiveIndexChange]);

  const speakAt = useCallback(
    (startIndex: number, rate: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !items.length) return;
      const clamped = Math.max(0, Math.min(items.length - 1, startIndex));
      const myRun = ++runIdRef.current;
      window.speechSynthesis.cancel();

      const playItem = (i: number) => {
        if (runIdRef.current !== myRun) return;
        if (i >= items.length) {
          setState('idle');
          setIndex(0);
          return;
        }
        setIndex(i);
        setState('playing');
        const prefix = i === 0 ? 'Resumen de El Meridiano. Uno. ' : `${i + 1}. `;
        const u = new SpeechSynthesisUtterance(`${prefix}${items[i]!.line}`);
        u.lang = 'es-PE';
        u.rate = rate;
        const voice = pickSpanishVoice();
        if (voice) u.voice = voice;
        u.onend = () => {
          if (runIdRef.current === myRun) playItem(i + 1);
        };
        u.onerror = () => {
          if (runIdRef.current === myRun) setState('idle');
        };
        window.speechSynthesis.speak(u);
      };

      playItem(clamped);
    },
    [items],
  );

  const togglePlay = () => {
    if (!supported || !items.length) return;
    if (state === 'idle') {
      speakAt(0, speed);
    } else if (state === 'playing') {
      window.speechSynthesis.pause();
      setState('paused');
    } else {
      window.speechSynthesis.resume();
      setState('playing');
    }
  };

  const stop = () => {
    runIdRef.current++;
    if (supported) window.speechSynthesis.cancel();
    setState('idle');
    setIndex(0);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (state === 'playing') speakAt(index, SPEEDS[nextIdx]!);
  };

  if (!supported || !items.length) return null;

  return (
    <div
      className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5"
      aria-label="Escuchar el resumen de la edición"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={togglePlay}
          aria-pressed={state === 'playing'}
          className="pressable-editorial inline-flex min-h-9 items-center gap-1.5 rounded-cap bg-ink px-3 font-head text-[12.5px] font-bold text-paper"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="h-3 w-3">
            {state === 'playing' ? (
              <path d="M4 3h3v10H4zM9 3h3v10H9z" />
            ) : (
              <path d="M4 2.5L13.5 8 4 13.5V2.5z" />
            )}
          </svg>
          <span>{state === 'playing' ? 'Pausar' : state === 'paused' ? 'Seguir' : 'Escuchar edición'}</span>
        </button>

        {state !== 'idle' ? (
          <>
            <button
              type="button"
              onClick={() => speakAt(index - 1, speed)}
              disabled={index <= 0}
              aria-label="Clave anterior"
              className="pressable-editorial inline-flex h-9 w-8 items-center justify-center rounded-cap border border-rule-2 font-head text-[13px] font-bold text-ink disabled:opacity-35"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => speakAt(index + 1, speed)}
              disabled={index >= items.length - 1}
              aria-label="Clave siguiente"
              className="pressable-editorial inline-flex h-9 w-8 items-center justify-center rounded-cap border border-rule-2 font-head text-[13px] font-bold text-ink disabled:opacity-35"
            >
              ›
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Velocidad de lectura ${speed}x`}
              className="pressable-editorial num inline-flex min-h-9 items-center rounded-cap border border-rule-2 px-2.5 font-head text-[12px] font-bold text-ink"
            >
              {speed}×
            </button>
            <button
              type="button"
              onClick={stop}
              aria-label="Detener audio"
              className="pressable-editorial inline-flex min-h-9 items-center rounded-cap px-2 font-head text-[12px] font-semibold text-muted hover:text-ink"
            >
              Detener
            </button>
          </>
        ) : (
          <span className="num text-[12.5px] text-muted">~{Math.max(1, Math.round(items.length * 0.45))} min · voz en español</span>
        )}
      </div>

      {state !== 'idle' && items[index] ? (
        <button
          type="button"
          onClick={() => onOpen(items[index]!.dossierId)}
          className="text-left font-head text-[12.5px] font-semibold text-eco underline underline-offset-2"
        >
          Leyendo clave <span className="num">{index + 1}/{items.length}</span> · Abrir nota →
        </button>
      ) : null}
    </div>
  );
}
