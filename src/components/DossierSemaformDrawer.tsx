'use client';
import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react';
import { Drawer } from 'vaul';
import type { DossierSemaform, SourceDivergenceItem, SteelmanThesis } from '@/types/meridiano';
import { DossierMedia } from '@/components/DossierMedia';
import { TextWithPills } from '@/components/InlineTickerPill';
import { HighlightLoadedWords, SourceHoverPeek } from '@/components/SourceHoverPeek';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { useReaderSession } from '@/components/ReaderSession';
import { kicker, MACRO_THREAD_LABEL } from '@/lib/labels';
import { keepFigureTogether } from '@/lib/format';

export type LangMode = 'ES' | 'EN';

export interface DrawerTelemetry {
  counterweightRef: (el: HTMLElement | null) => void | (() => void);
  thesisRefA: (el: HTMLElement | null) => void | (() => void);
  thesisRefB: (el: HTMLElement | null) => void | (() => void);
  markOutletOpened: (outletName: string) => void;
}

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return desktop;
}

/** Orden determinista de las tesis: hash(id) % 2 === 0 → A a la izquierda (MD #3 §3, ERRATA v1.1). */
export function thesisAFirst(dossierId: string): boolean {
  let h = 0;
  for (const ch of dossierId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 2 === 0;
}

const LOAD_LABEL: Record<SourceDivergenceItem['emotionalLoadScore'], string> = {
  CLÍNICO_TÉCNICO: 'Clínico',
  MODERADO: 'Moderado',
  ALTA_CARGA_ADJETIVA: 'Carga alta',
};

const STAGES = ['Propuesta', 'Comisión', 'Pleno', 'Promulgado'];

function Chamber({ index, title, children, sectionRef }: { index: number; title: string; children: ReactNode; sectionRef?: Ref<HTMLElement> }) {
  return (
    <section ref={sectionRef} aria-label={title} className="border-t-2 border-ink px-5 py-5">
      <h3 className="type-kicker text-ink">
        ■ Cámara {index}: {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function ThesisColumn({ label, thesis, lang, thesisRef }: { label: string; thesis: SteelmanThesis; lang: LangMode; thesisRef: DrawerTelemetry['thesisRefA'] }) {
  return (
    <div ref={thesisRef} className="border border-rule bg-surface p-3">
      <p className="type-kicker text-[10px] text-ink-muted">{label}</p>
      <p className="type-compact mt-1 text-ink">{thesis.thesisTitle}</p>
      <p className="type-deck mt-2 text-ink">{lang === 'EN' && thesis.coreArgumentEn ? thesis.coreArgumentEn : thesis.coreArgumentEs}</p>
      <p className="mt-2 border-t border-rule pt-2">
        <span className="type-kicker text-[10px] text-navy">Dato empírico</span>
        <span className="type-data mt-0.5 block text-[12.5px] text-ink">{thesis.empiricalBackingData}</span>
      </p>
      <p className="type-meta mt-1.5">Fuente / escuela: {thesis.referenceSchoolOrSource}</p>
    </div>
  );
}

function DivergenceMatrix({ sources, telemetry }: { sources: SourceDivergenceItem[]; telemetry: DrawerTelemetry }) {
  const [view, setView] = useState<'TABLA' | 'CARA'>('TABLA');
  const [blind, setBlind] = useState(false);
  const label = (i: number, s: SourceDivergenceItem) => (blind ? `Fuente ${String.fromCharCode(65 + i)}` : s.outletName);
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setView(view === 'TABLA' ? 'CARA' : 'TABLA')} className="instant type-kicker border border-ink px-2 py-1 text-ink hover:bg-surface-hover">
          Alternar: {view === 'TABLA' ? 'Vista Tabla ⇄ Cara a Cara' : 'Cara a Cara ⇄ Vista Tabla'}
        </button>
        <button type="button" aria-pressed={blind} onClick={() => setBlind(!blind)} className={`instant type-kicker border px-2 py-1 ${blind ? 'border-navy bg-navy text-paper' : 'border-rule text-navy'}`}>
          {blind ? 'Revelar medios' : '👁 Lectura a ciegas de fuentes'}
        </button>
      </div>
      {view === 'TABLA' ? (
        <table className="mt-3 w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[30%]" />
            <col />
            <col className="w-[24%]" />
          </colgroup>
          <tbody>
            {sources.map((s, i) => (
              <tr key={s.url} className="border-b border-rule align-top">
                <td className="w-[30%] py-2 pr-2">
                  {!blind && s.logoSlug.startsWith('/logos/') ? <img src={s.logoSlug} alt="" className="mb-1 h-4 w-auto max-w-[80px] object-contain" /> : null}
                  <span className="type-kicker [overflow-wrap:anywhere] text-ink">{label(i, s)}</span>
                  {!blind ? <time className="type-meta block">{s.publishedAtLima}</time> : null}
                </td>
                <td className="type-deck py-2 pr-2 text-[14px]">{s.angleSummaryEs}</td>
                <td className="w-[22%] py-2 text-right">
                  <span className={`type-kicker text-[10px] ${s.emotionalLoadScore === 'ALTA_CARGA_ADJETIVA' ? 'text-crimson' : s.emotionalLoadScore === 'MODERADO' ? 'text-amber' : 'text-up'}`}>
                    {LOAD_LABEL[s.emotionalLoadScore]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {sources.map((s, i) => (
            <article key={s.url} className="border border-rule bg-surface p-3">
              <p className="type-kicker text-ink">{label(i, s)}</p>
              <p className="type-compact mt-1.5 text-[15px]">
                <HighlightLoadedWords text={s.originalHeadline} words={s.detectedLoadedWords} />
              </p>
              <p className="type-deck mt-1.5 text-[14px]">{s.originalLeadParagraph}</p>
              {!blind ? (
                <SourceHoverPeek source={s} onOpenOriginal={() => telemetry.markOutletOpened(s.outletName)} className="type-kicker mt-2 inline-block text-navy">
                  ↗ Abrir original
                </SourceHoverPeek>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

const CHIPS: Array<{ label: string; question: string; live?: boolean }> = [
  { label: '¿Quién gana / pierde?', question: '¿Quién gana y quién pierde con este hecho? Separa actores y cifras.' },
  { label: 'Impacto en los 4 Bancos', question: '¿Qué impacto puede tener esto en BCP, BBVA Perú, Interbank y Scotiabank Perú?' },
  { label: 'Antecedentes en BD', question: '¿Qué antecedentes hay de este tema en las ediciones recientes?' },
  { label: '🌐 Qué pasó en la última hora', question: '¿Qué pasó en la última hora sobre este tema?', live: true },
];

function AnalystChamber({ dossier }: { dossier: DossierSemaform }) {
  const { authenticated, requestPin } = useReaderSession();
  const [question, setQuestion] = useState('');
  const [state, setState] = useState<{ loading: boolean; answer: string | null; error: string | null; at: string | null }>({ loading: false, answer: null, error: null, at: null });

  useEffect(() => setState({ loading: false, answer: null, error: null, at: null }), [dossier.id]);

  const ask = (q: string, live = false) => {
    const run = async () => {
      setState({ loading: true, answer: null, error: null, at: null });
      const res = await fetch('/api/ask-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, mode: 'DOSSIER_CONTEXT', dossierId: dossier.id, forceLiveWebSearch: live }),
      }).catch(() => null);
      const json = (await res?.json().catch(() => ({}))) as { answerMarkdown?: string; error?: string; timestampLima?: string } | undefined;
      if (!res?.ok || !json?.answerMarkdown) return setState({ loading: false, answer: null, error: json?.error ?? 'Sin respuesta del Analista', at: null });
      setState({ loading: false, answer: json.answerMarkdown, error: null, at: json.timestampLima ?? null });
    };
    if (authenticated) void run();
    else requestPin('Ingresa tu PIN para consultar al Analista IA sobre esta noticia.', () => void run());
  };

  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button key={c.label} type="button" disabled={state.loading} onClick={() => ask(c.question, c.live)} className="pressable-editorial type-kicker border border-rule px-2 py-1 text-navy hover:bg-surface-hover disabled:opacity-40">
            {c.label}
          </button>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask(question.trim());
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Preguntar sobre esta noticia…"
          aria-label="Pregunta al Analista IA"
          className="h-9 min-w-0 flex-1 border border-ink bg-paper px-2 font-[family-name:var(--font-serif)] text-[16px] text-ink outline-none"
        />
        <button type="submit" disabled={state.loading || !question.trim()} className="pressable-editorial type-kicker border border-ink bg-ink px-3 text-paper disabled:opacity-40">
          Enviar ↵
        </button>
      </form>
      <div aria-live="polite" className="mt-3">
        {state.loading ? <p className="type-meta">Consultando hemeroteca, mercados y fuentes…</p> : null}
        {state.error ? <p className="type-meta text-down">{state.error}</p> : null}
        {state.answer ? (
          <div className="border-l-2 border-navy pl-3">
            <MarkdownAnswer markdown={state.answer} />
            {state.at ? <p className="type-meta mt-1">Analista IA · {state.at}</p> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

function buildClipping(d: DossierSemaform): string {
  const lines = [
    `EL MERIDIANO · ${kicker(d.category, d.geography).toUpperCase()} · ${d.editionDate}`,
    '',
    d.headlineEs.toUpperCase(),
    '',
    ...d.keyFiguresGrid.map((k) => `▪ ${k.label}: ${k.value} (${k.deltaOrContext})`),
    '',
    d.deckSummaryEs,
  ];
  if (d.steelmanDebate) {
    lines.push('', 'CONTRAPESO STEELMAN');
    for (const t of [d.steelmanDebate.thesisA, d.steelmanDebate.thesisB]) lines.push(`• ${t.thesisTitle}: ${t.coreArgumentEs} [Dato: ${t.empiricalBackingData}]`);
  }
  lines.push('', 'FUENTES', ...d.sourceMatrix.map((s) => `↗ ${s.outletName}: ${s.url}`));
  return lines.join('\n');
}

/** Drawer "Semaform" de 7 cámaras (MD #3 §3), con vaul: lateral de 680px en Desktop, bottom sheet de 92dvh en Mobile. */
export function DossierSemaformDrawer({
  dossier,
  onClose,
  lang,
  onToggleLang,
  telemetry,
}: {
  dossier: DossierSemaform | null;
  onClose: () => void;
  lang: LangMode;
  onToggleLang: () => void;
  telemetry: DrawerTelemetry;
}) {
  const desktop = useIsDesktop();
  const { authenticated, requestPin } = useReaderSession();
  const [vote, setVote] = useState<-1 | 0 | 1>(0);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setVote(0);
    setCopied(false);
  }, [dossier?.id]);

  const hasEnglish = Boolean(
    dossier && (dossier.headlineOriginalEn || dossier.verifiedFactsParagraphsEn?.length || dossier.quotes.some((q) => q.quoteOriginalEn)),
  );
  const outlets = useMemo(() => (dossier ? new Set(dossier.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size : 0), [dossier]);

  const sendVote = (value: -1 | 1) => {
    if (!dossier) return;
    const run = () => {
      setVote(value);
      void fetch('/api/telemetry', { method: 'POST', body: JSON.stringify({ eventType: 'VOTE', dossierId: dossier.id, explicitVote: value }), keepalive: true }).catch(() => {});
    };
    if (authenticated) run();
    else requestPin('Ingresa tu PIN para que tu voto ajuste los temas de tu portada.', run);
  };

  const english = lang === 'EN' && hasEnglish;
  const paragraphs = english && dossier?.verifiedFactsParagraphsEn?.length ? dossier.verifiedFactsParagraphsEn : (dossier?.verifiedFactsParagraphsEs ?? []);
  const aFirst = dossier ? thesisAFirst(dossier.id) : true;

  return (
    <Drawer.Root open={Boolean(dossier)} onOpenChange={(open) => !open && onClose()} direction={desktop ? 'right' : 'bottom'}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-[rgba(17,17,17,0.35)]" />
        <Drawer.Content
          data-testid="semaform-drawer"
          aria-describedby={undefined}
          className={`overlay-surface fixed z-50 flex flex-col outline-none ${
            desktop ? 'top-0 right-0 bottom-0 h-dvh w-[680px] max-w-[92vw]' : 'right-0 bottom-0 left-0 h-[92dvh]'
          }`}
        >
          {!desktop ? <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 bg-rule-medium" /> : null}
          {dossier ? (
            <>
              {/* Cámara 0: cabecera sticky */}
              <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule px-5 py-3">
                <p className="type-kicker min-w-0 flex-1 basis-full text-crimson sm:basis-auto">
                  {kicker(dossier.category, dossier.geography)} · <span className="text-navy">{outlets} fuentes</span>
                </p>
                <div className="flex items-center gap-1">
                  <button type="button" aria-pressed={vote === 1} onClick={() => sendVote(1)} title="Más de este tema" className={`instant type-data border px-1.5 py-0.5 ${vote === 1 ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-secondary'}`}>
                    ▲
                  </button>
                  <button type="button" aria-pressed={vote === -1} onClick={() => sendVote(-1)} title="Menos de este tema" className={`instant type-data border px-1.5 py-0.5 ${vote === -1 ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-secondary'}`}>
                    ▼
                  </button>
                  {hasEnglish ? (
                    <button type="button" data-testid="bilingual-toggle" aria-pressed={lang === 'EN'} onClick={onToggleLang} title="Alternar idioma (L)" className="instant type-kicker border border-ink px-2 py-1 text-ink">
                      🌐 {lang === 'ES' ? 'ES ⇄ EN Original' : 'EN Original ⇄ ES'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(buildClipping(dossier)).then(() => setCopied(true));
                    }}
                    className="pressable-editorial type-kicker border border-rule px-2 py-1 text-ink-secondary"
                  >
                    {copied ? '✓ Copiada' : '✂ Ficha'}
                  </button>
                  <Drawer.Close className="pressable-editorial type-data border border-rule px-2 py-0.5 text-ink" aria-label="Cerrar (Esc)">
                    ✕
                  </Drawer.Close>
                </div>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {dossier.isIntradayUpdate && dossier.whatChangedTodayBanner ? (
                  <p className="type-deck border-b border-rule bg-amber px-5 py-2 text-paper">
                    ⚡ <strong className="type-kicker">Qué cambió hoy ({dossier.pulseHour})</strong> {dossier.whatChangedTodayBanner}
                  </p>
                ) : null}

                <div className="px-5 py-5">
                  <Drawer.Title className="font-[family-name:var(--font-display)] text-[clamp(1.6rem,2.4vw,2rem)] leading-[1.1] font-bold tracking-[-0.02em] [overflow-wrap:anywhere] [hyphens:auto] text-ink [text-wrap:balance]">
                    {english && dossier.headlineOriginalEn ? dossier.headlineOriginalEn : dossier.headlineEs}
                  </Drawer.Title>
                  <p className="type-deck mt-3">
                    <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />
                  </p>
                  <p className="type-meta mt-2">
                    Densidad informativa [{dossier.informationDensityScore}/10]
                    {dossier.macroThreadSlug ? ` · Hilo: ${MACRO_THREAD_LABEL[dossier.macroThreadSlug]}` : ''} · Pulso {dossier.pulseHour}
                  </p>
                  <div className="mt-4">
                    {dossier.mediaAsset.assetType === 'YOUTUBE_OFFICIAL_VIDEO' && dossier.mediaAsset.youtubeVideoId && dossier.mediaAsset.embedAllowed ? (
                      <iframe
                        className="aspect-video w-full border-0"
                        src={`https://www.youtube-nocookie.com/embed/${dossier.mediaAsset.youtubeVideoId}`}
                        title={dossier.mediaAsset.captionEs}
                        allow="encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <DossierMedia dossier={dossier} variant="drawer" />
                    )}
                  </div>
                </div>

                <Chamber index={1} title="LOS HECHOS DUROS VERIFICADOS (CONSENSO MULTI-FUENTE)">
                  {dossier.keyFiguresGrid.length ? (
                    <dl className="grid grid-cols-1 divide-y divide-rule border-y border-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      {dossier.keyFiguresGrid.slice(0, 3).map((k) => (
                        <div key={k.label} className="py-2 sm:px-2.5 sm:first:pl-0">
                          <dt className="type-kicker text-[10px] text-ink-muted">{k.label}</dt>
                          <dd className="tabular mt-1 text-[20px] font-bold text-ink">{keepFigureTogether(k.value)}</dd>
                          <dd className="type-meta">{k.deltaOrContext}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  <div className="mt-4 space-y-3">
                    {paragraphs.map((p, i) => (
                      <p key={i} className={`type-body text-ink ${i === 0 ? 'drop-cap' : ''}`}>
                        {english ? p : <TextWithPills text={p} pills={dossier.inlineTickers} />}
                      </p>
                    ))}
                  </div>
                </Chamber>

                <Chamber index={2} title="CITAS TEXTUALES Y DETECTOR DE HEMEROTECA">
                  {dossier.quotes.length ? (
                    <div className="space-y-4">
                      {dossier.quotes.map((q, i) => (
                        <figure key={i} className="flex gap-3">
                          {q.portraitSvgFilterUrl ? (
                            <img src={q.portraitSvgFilterUrl} alt={q.speakerName} className="h-16 w-14 shrink-0 border border-ink object-cover" style={{ filter: 'url(#wsj-hedcut-ink) contrast(1.15)' }} />
                          ) : null}
                          <div className="min-w-0">
                            <blockquote className={`type-quote ${i % 2 ? 'is-navy' : ''}`}>“{english && q.quoteOriginalEn ? q.quoteOriginalEn : q.quoteEs}”</blockquote>
                            <figcaption className="type-kicker mt-1.5 text-ink-secondary">
                              — {q.speakerName}, {q.speakerRole} (vía {q.sourceOutlet})
                            </figcaption>
                            {q.hemerotecaContradiction ? (
                              <p className="type-deck mt-2 border-l-2 border-amber bg-surface px-2 py-1.5 text-[14px]">
                                <strong className="type-kicker text-amber">⚠ Memoria de hemeroteca — {q.hemerotecaContradiction.pastDate}:</strong> “{q.hemerotecaContradiction.pastQuote}” {q.hemerotecaContradiction.contextNote}
                              </p>
                            ) : null}
                          </div>
                        </figure>
                      ))}
                    </div>
                  ) : (
                    <p className="type-meta">Las fuentes de este dossier no incluyen citas textuales verificables.</p>
                  )}
                </Chamber>

                <Chamber index={3} title="LA DIVERGENCIA (MATRIZ DE ENFOQUE Y CARGA POR DIARIO)">
                  <DivergenceMatrix sources={dossier.sourceMatrix} telemetry={telemetry} />
                </Chamber>

                <Chamber index={4} title="EL CONTRAPESO EMPÍRICO (PROTOCOLO STEELMAN + PRECEDENTES)" sectionRef={telemetry.counterweightRef}>
                  {dossier.counterweightType === 'STEELMAN_DEBATE' && dossier.steelmanDebate ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(aFirst ? (['A', 'B'] as const) : (['B', 'A'] as const)).map((key) => (
                        <ThesisColumn
                          key={key}
                          label={`Tesis ${key} · polo ${key === 'A' ? '−1' : '+1'}`}
                          thesis={key === 'A' ? dossier.steelmanDebate!.thesisA : dossier.steelmanDebate!.thesisB}
                          lang={lang}
                          thesisRef={key === 'A' ? telemetry.thesisRefA : telemetry.thesisRefB}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="type-deck border-l-2 border-ink pl-3">
                      Verificación oficial: este hecho se respalda en el dato oficial y no admite un debate de posturas (regla contra la falsa equivalencia).
                    </p>
                  )}
                  {dossier.historicalPrecedent ? (
                    <div className="mt-4 border border-rule bg-surface p-3">
                      <p className="type-kicker text-ink">📊 Precedente histórico verificado · {dossier.historicalPrecedent.eventTriggerName}</p>
                      <p className="type-deck mt-1.5 text-ink">{dossier.historicalPrecedent.observedOutcomeSummary}</p>
                      <p className="type-meta mt-1">
                        {dossier.historicalPrecedent.pastOccurrencesCount} ocasiones: {dossier.historicalPrecedent.pastDates.join(' · ')}
                      </p>
                    </div>
                  ) : null}
                  {dossier.congressionalVote ? (
                    <div className="mt-4">
                      <p className="type-kicker text-ink">🏛 Semáforo legal Congreso · {dossier.congressionalVote.billNumber}</p>
                      <ol className="mt-2 flex flex-wrap items-center gap-y-1.5">
                        {STAGES.map((stage, i) => {
                          const n = i + 1;
                          const reached = n <= dossier.congressionalVote!.legalStage;
                          return (
                            <li key={stage} className="flex flex-1 items-center last:flex-none">
                              <span className={`type-data border px-1.5 py-0.5 text-[11px] ${n === dossier.congressionalVote!.legalStage ? 'border-ink bg-ink text-paper' : reached ? 'border-ink text-ink' : 'border-rule text-ink-muted'}`}>
                                {n}. {stage}
                              </span>
                              {n < 4 ? <span className={`mx-1 h-px flex-1 ${reached ? 'bg-ink' : 'bg-rule'}`} /> : null}
                            </li>
                          );
                        })}
                      </ol>
                      <p className="type-meta mt-1.5">
                        {dossier.congressionalVote.legalStageLabel} · Sí {dossier.congressionalVote.totalYes} · No {dossier.congressionalVote.totalNo} · Abst. {dossier.congressionalVote.totalAbstain}
                      </p>
                    </div>
                  ) : null}
                </Chamber>

                <Chamber index={5} title="ANALISTA IA CONTEXTUAL (TAVILY + SUPABASE)">
                  <AnalystChamber dossier={dossier} />
                </Chamber>

                <Chamber index={6} title="FUENTES ORIGINALES VERIFICADAS">
                  <div className="flex flex-wrap gap-1.5 pb-6">
                    {dossier.sourceMatrix.map((s) => (
                      <SourceHoverPeek
                        key={s.url}
                        source={s}
                        onOpenOriginal={() => telemetry.markOutletOpened(s.outletName)}
                        className="pressable-editorial type-kicker border border-ink px-2 py-1.5 text-ink hover:bg-surface-hover"
                      >
                        ↗ Abrir en {s.outletName}
                        {s.isPaywall ? ' 🔒' : ''}
                      </SourceHoverPeek>
                    ))}
                  </div>
                </Chamber>
              </div>
            </>
          ) : (
            <Drawer.Title className="sr-only">Dossier</Drawer.Title>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
