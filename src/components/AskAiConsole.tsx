'use client';
import { useEffect, useRef, useState } from 'react';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { useReaderSession } from '@/components/ReaderSession';
import { useModalOpen } from '@/hooks/useModalOpen';

export type ConsoleMode = 'GLOBAL_HEMEROTECA' | 'MY_COGNITIVE_MEMORY';

const MODES: Array<{ key: ConsoleMode; label: string; placeholder: string }> = [
  { key: 'GLOBAL_HEMEROTECA', label: 'Mercados y Hemeroteca', placeholder: '¿Cómo cerró el dólar esta semana? ¿Qué dijo el BCRP sobre tasas?' },
  { key: 'MY_COGNITIVE_MEMORY', label: 'Mi memoria de lectura', placeholder: '¿Qué temas ignoré este mes? ¿Dónde pongo más atención?' },
];

/** Consola global [⚡ Preguntar a la IA (⌘K)] (MD #2 §4.1, MD #6 §5). Esc la cierra. */
export function AskAiConsole({ open, initialMode, onClose }: { open: boolean; initialMode: ConsoleMode; onClose: () => void }) {
  const { authenticated, requestPin } = useReaderSession();
  useModalOpen(open);
  const [mode, setMode] = useState<ConsoleMode>(initialMode);
  const [question, setQuestion] = useState('');
  const [live, setLive] = useState(false);
  const [state, setState] = useState<{ loading: boolean; answer: string | null; error: string | null }>({ loading: false, answer: null, error: null });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    inputRef.current?.focus();
  }, [open, initialMode]);

  if (!open) return null;

  const submit = () => {
    const q = question.trim();
    if (!q) return;
    const run = async () => {
      setState({ loading: true, answer: null, error: null });
      const res = await fetch('/api/ask-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, mode, forceLiveWebSearch: live }),
      }).catch(() => null);
      const json = (await res?.json().catch(() => ({}))) as { answerMarkdown?: string; error?: string } | undefined;
      setState(res?.ok && json?.answerMarkdown ? { loading: false, answer: json.answerMarkdown, error: null } : { loading: false, answer: null, error: json?.error ?? 'Sin respuesta' });
    };
    if (authenticated) void run();
    else requestPin('Ingresa tu PIN para consultar al Analista en Vivo.', () => void run());
  };

  const current = MODES.find((m) => m.key === mode)!;
  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-[var(--scrim)] sm:items-start sm:p-4 sm:pt-[10vh]" role="dialog" aria-modal="true" aria-label="Preguntar al analista" onClick={onClose}>
      <div className="modal-scroll max-h-[92dvh] w-full max-w-2xl rounded-t-sheet bg-paper-hi pb-[env(safe-area-inset-bottom)] shadow-[0_24px_70px_rgba(0,0,0,0.28)] sm:rounded-modal" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rule px-4 py-2">
          <p className="font-head text-[13px] leading-[1.3] font-bold text-ink">Preguntar al analista</p>
          <button type="button" onClick={onClose} className="num text-[14px] border border-rule px-2 py-0.5 text-ink" aria-label="Cerrar (Esc)">
            ✕
          </button>
        </div>
        <div role="tablist" className="flex border-b border-rule px-4">
          {MODES.map((m) => (
            <button key={m.key} role="tab" type="button" aria-selected={mode === m.key} onClick={() => setMode(m.key)} className={`instant font-head text-[13px] leading-[1.3] font-bold -mb-px border-b-2 px-2 py-2 ${mode === m.key ? 'border-eco text-ink' : 'border-transparent text-muted'}`}>
              {m.label}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={inputRef}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={current.placeholder}
            aria-label="Pregunta"
            className="h-10 min-w-0 flex-1 border border-ink bg-paper px-3 font-text text-[16px] text-ink outline-none"
          />
          <button type="submit" disabled={state.loading || !question.trim()} className="pressable-editorial font-head text-[13px] leading-[1.3] font-bold border border-ink bg-ink px-3 text-paper disabled:opacity-40">
            Enviar ↵
          </button>
        </form>
        <label className="type-meta flex items-center gap-2 px-4 pb-3">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} className="h-3.5 w-3.5" />
          🌐 Buscar también en internet (última hora)
        </label>
        <div aria-live="polite" className="max-h-[50vh] overflow-y-auto border-t border-rule px-4 py-3">
          {state.loading ? <p className="type-meta">Consultando…</p> : null}
          {state.error ? <p className="type-meta text-down">{state.error}</p> : null}
          {state.answer ? <MarkdownAnswer markdown={state.answer} /> : null}
          {!state.loading && !state.error && !state.answer ? <p className="type-meta">⌘K / Ctrl+K / “/” abre esta consola · Esc la cierra.</p> : null}
        </div>
      </div>
    </div>
  );
}
