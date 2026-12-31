'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Drawer } from 'vaul';
import type { DossierSemaform, SourceDivergenceItem, SteelmanThesis } from '@/types/meridiano';
import { dossierSlug } from '@/lib/dossier-basics';
import { DossierMedia } from '@/components/DossierMedia';
import { TextWithPills } from '@/components/InlineTickerPill';
import { HighlightLoadedWords, SourceHoverPeek } from '@/components/SourceHoverPeek';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { useReaderSession } from '@/components/ReaderSession';
import { useReaderExtras } from '@/components/AppProviders';
import { useModalOpen } from '@/hooks/useModalOpen';
import { KeyFacts, StoryByline, UpdateNote } from '@/components/StoryByline';
import { CATEGORY_LABEL, GEO_LABEL, cleanOutletName, storyKicker } from '@/lib/labels';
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

const LOAD: Record<SourceDivergenceItem['emotionalLoadScore'], [string, string]> = {
  CLÍNICO_TÉCNICO: ['Tono técnico', ''],
  MODERADO: ['Algo de adjetivos', ''],
  ALTA_CARGA_ADJETIVA: ['Mucha carga', 'alta'],
};

/** Polos de cada eje ideológico, en lenguaje llano (prototipo v1.2). */
const AXIS_POLES: Record<NonNullable<DossierSemaform['steelmanDebate']>['ideologicalAxisTag'], [string, string]> = {
  MARKET_VS_STATE: ['Estado', 'Mercado'],
  INSTITUTIONAL_VS_DISRUPTIVE: ['Continuidad', 'Ruptura'],
  ATLANTIC_VS_MULTIPOLAR: ['Atlantista', 'Multipolar'],
};

const STAGES = ['Propuesta', 'Comisión', 'Pleno', 'Promulgada'];

function Chamber({ title, children, sectionRef, folded, hint }: { index: number; total?: number; title: string; children: ReactNode; sectionRef?: Ref<HTMLElement>; folded?: boolean; hint?: string }) {
  // v1.4 (doc 08 §2): la nota va primero; comparaciones y posturas quedan plegadas al final.
  if (folded) {
    return (
      <section aria-label={title} className="chamber chamber-fold">
        <details>
          <summary>
            <span className="fold-title">{title}</span>
            {hint ? <small>{hint}</small> : null}
          </summary>
          {/* El observador del contrapeso mira el cuerpo: cerrado no cuenta como leído. */}
          <div ref={sectionRef as Ref<HTMLDivElement>} className="fold-body">{children}</div>
        </details>
      </section>
    );
  }
  return (
    <section ref={sectionRef} aria-label={title} className="chamber">
      <div className="ch-h">
        <h3>{title}</h3>
      </div>
      {children}
    </section>
  );
}

function Thesis({ label, thesis, lang, thesisRef }: { label: string; thesis: SteelmanThesis; lang: LangMode; thesisRef: DrawerTelemetry['thesisRefA'] }) {
  return (
    <div ref={thesisRef} className="thesis">
      <div className="pole">{label}</div>
      <h4>{thesis.thesisTitle}</h4>
      <p>{lang === 'EN' && thesis.coreArgumentEn ? thesis.coreArgumentEn : thesis.coreArgumentEs}</p>
      <div className="emp">
        <b>El dato que la respalda</b>
        {thesis.empiricalBackingData}
      </div>
      {thesis.referenceSchoolOrSource ? <div className="ref">{thesis.referenceSchoolOrSource}</div> : null}
    </div>
  );
}

function Divergence({ sources, telemetry }: { sources: SourceDivergenceItem[]; telemetry: DrawerTelemetry }) {
  const [faceToFace, setFaceToFace] = useState(false);
  const [blind, setBlind] = useState(false);
  const label = (s: SourceDivergenceItem, i: number) => (blind ? `Fuente ${String.fromCharCode(65 + i)}` : s.outletName);
  return (
    <>
      <div className="chips">
        <button type="button" className="instant" aria-pressed={faceToFace} onClick={() => setFaceToFace((v) => !v)}>
          {faceToFace ? 'Volver a la lista' : 'Comparar titulares cara a cara'}
        </button>
        <button type="button" className="instant" aria-pressed={blind} onClick={() => setBlind((v) => !v)}>
          {blind ? 'Revelar los medios' : 'Leer a ciegas'}
        </button>
      </div>
      {faceToFace ? (
        <div className="f2f">
          {sources.map((s, i) => (
            <article key={s.url}>
              <h4>
                {label(s, i)}
                {blind ? '' : `, ${s.publishedAtLima}`}
              </h4>
              <h5>
                <HighlightLoadedWords text={s.originalHeadline} words={s.detectedLoadedWords} />
              </h5>
              {s.originalLeadParagraph ? (
                <p>
                  <HighlightLoadedWords text={s.originalLeadParagraph} words={s.detectedLoadedWords} />
                </p>
              ) : null}
              {!blind ? (
                <SourceHoverPeek source={s} onOpenOriginal={() => telemetry.markOutletOpened(s.outletName)}>
                  Abrir el original ↗
                </SourceHoverPeek>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div>
          {sources.map((s, i) => {
            const [text, cls] = LOAD[s.emotionalLoadScore];
            return (
              <div key={s.url} className="div-item">
                <b>{label(s, i)}</b>
                <span>{s.angleSummaryEs}</span>
                <span className={`load ${cls}`}>{text}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

const CHIPS: Array<{ label: string; question: string; live?: boolean }> = [
  { label: '¿Quién gana y quién pierde?', question: '¿Quién gana y quién pierde con este hecho? Separa actores y cifras.' },
  { label: '¿Y los cuatro bancos?', question: '¿Qué impacto puede tener esto en BCP, BBVA Perú, Interbank y Scotiabank Perú?' },
  { label: '¿Pasó antes?', question: '¿Qué antecedentes hay de este tema en las ediciones recientes?' },
  { label: '¿Qué hay de nuevo?', question: '¿Qué pasó en la última hora sobre este tema?', live: true },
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
      if (!res?.ok || !json?.answerMarkdown) return setState({ loading: false, answer: null, error: json?.error ?? 'El analista no respondió. Inténtalo otra vez.', at: null });
      setState({ loading: false, answer: json.answerMarkdown, error: null, at: json.timestampLima ?? null });
    };
    if (authenticated) void run();
    else requestPin('Ingresa tu PIN para preguntarle al analista sobre esta noticia.', () => void run());
  };

  return (
    <>
      <div className="chips">
        {CHIPS.map((c) => (
          <button key={c.label} type="button" disabled={state.loading} onClick={() => ask(c.question, c.live)}>
            {c.label}
          </button>
        ))}
      </div>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask(question.trim());
        }}
      >
        <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Escribe tu pregunta sobre esta noticia" aria-label="Pregunta sobre esta noticia" autoComplete="off" />
        <button type="submit" disabled={state.loading || !question.trim()}>
          Preguntar
        </button>
      </form>
      <div className="answer" aria-live="polite">
        {state.loading ? <p className="m-0 text-muted">Buscando en la hemeroteca, los mercados y las fuentes…</p> : null}
        {state.error ? <p className="m-0 text-down">{state.error}</p> : null}
        {state.answer ? (
          <>
            <MarkdownAnswer markdown={state.answer} />
            {state.at ? <small>El analista de El Meridiano · {state.at}</small> : null}
          </>
        ) : null}
      </div>
    </>
  );
}

/** El dossier como página de artículo (MD #3 §3, prototipo v1.2): 720px a la derecha, hoja inferior en móvil. */
export function DossierSemaformDrawer({
  dossier,
  onClose,
  lang,
  onToggleLang,
  telemetry,
  onPrev,
  onNext,
}: {
  dossier: DossierSemaform | null;
  onClose: () => void;
  lang: LangMode;
  onToggleLang: () => void;
  telemetry: DrawerTelemetry;
  /** v1.5: noticia anterior y siguiente de la portada (gesto de deslizar en el celular). */
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const desktop = useIsDesktop();
  useModalOpen(Boolean(dossier));
  // Deslizar a izquierda o derecha en el cuerpo: siguiente o anterior noticia con velocidad e inercia.
  const touch = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const dxRef = useRef(0);
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      touch.current = null;
      return;
    }
    const t = e.touches[0];
    touch.current = t ? { x: t.clientX, y: t.clientY, t: Date.now(), id: t.identifier } : null;
    dxRef.current = 0;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!touch.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (!t || t.identifier !== touch.current.id) return;
    const dx = t.clientX - touch.current.x;
    const dy = t.clientY - touch.current.y;
    if (Math.abs(dx) > 1.5 * Math.abs(dy) && Math.abs(dx) > 12) {
      const blocked = (dx < 0 && !onNext) || (dx > 0 && !onPrev);
      dxRef.current = blocked ? 0 : dx;
      setSwipeDx(blocked ? dx * 0.2 : Math.max(-140, Math.min(140, dx)));
    }
  };
  const onTouchEnd = () => {
    const dx = dxRef.current;
    const dt = touch.current ? Math.max(1, Date.now() - touch.current.t) : 999;
    const velocity = Math.abs(dx) / dt;
    dxRef.current = 0;
    touch.current = null;
    setSwipeDx(0);
    if ((dx < -72 || (dx < -35 && velocity > 0.35)) && onNext) {
      navigator.vibrate?.(6);
      onNext();
    } else if ((dx > 72 || (dx > 35 && velocity > 0.35)) && onPrev) {
      navigator.vibrate?.(6);
      onPrev();
    }
  };
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [dossier?.id]);
  const { authenticated, isAdmin, requestPin } = useReaderSession();
  const { isBookmarked, toggleBookmark, fontScale, setFontScale } = useReaderExtras();
  const chambers = isAdmin ? 6 : 5;
  const [vote, setVote] = useState<-1 | 0 | 1>(0);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setVote(0);
    setCopied(false);
  }, [dossier?.id]);

  const saved = dossier ? isBookmarked(dossier.id) : false;
  const articleUrl = dossier ? `/noticia/${dossier.slug ?? dossierSlug(dossier.headlineEs, dossier.id)}` : '/';
  const shareDossier = async () => {
    if (!dossier) return;
    const fullUrl = `${window.location.origin}${articleUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: dossier.headlineEs, url: fullUrl });
        return;
      } catch {}
    }
    await navigator.clipboard?.writeText(fullUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hasEnglish = Boolean(dossier && (dossier.headlineOriginalEn || dossier.verifiedFactsParagraphsEn?.length || dossier.quotes.some((q) => q.quoteOriginalEn)));
  const outlets = useMemo(() => (dossier ? new Set(dossier.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, ''))).size : 0), [dossier]);

  const sendVote = (value: -1 | 1) => {
    if (!dossier) return;
    const run = () => {
      setVote(value);
      void fetch('/api/telemetry', { method: 'POST', body: JSON.stringify({ eventType: 'VOTE', dossierId: dossier.id, explicitVote: value }), keepalive: true }).catch(() => {});
    };
    if (authenticated) run();
    else requestPin('Entra con tu PIN para que tu voto ajuste los temas de tu portada.', run);
  };

  const english = lang === 'EN' && hasEnglish;
  const paragraphs = english && dossier?.verifiedFactsParagraphsEn?.length ? dossier.verifiedFactsParagraphsEn : (dossier?.verifiedFactsParagraphsEs ?? []);
  const aFirst = dossier ? thesisAFirst(dossier.id) : true;
  const poles = dossier?.steelmanDebate ? AXIS_POLES[dossier.steelmanDebate.ideologicalAxisTag] : null;
  // v1.5: la comparación de medios y las dos posturas solo tienen sentido cuando hay debate.
  const isDebate = dossier?.counterweightType === 'STEELMAN_DEBATE' && Boolean(dossier.steelmanDebate);

  return (
    <Drawer.Root open={Boolean(dossier)} onOpenChange={(open) => !open && onClose()} direction={desktop ? 'right' : 'bottom'}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[69] bg-[var(--scrim)]" />
        <Drawer.Content
          data-testid="semaform-drawer"
          aria-describedby={undefined}
          className={`fixed z-[70] flex flex-col bg-paper-hi outline-none ${dossier ? `sec-${dossier.category}` : ''} ${
            desktop
              ? 'top-0 right-0 bottom-0 h-dvh w-[720px] max-w-[94vw] shadow-[-1px_0_0_var(--rule-2),-20px_0_50px_rgba(26,25,23,0.18)]'
              : 'right-0 bottom-0 left-0 h-[94dvh] rounded-t-sheet shadow-[0_-14px_40px_rgba(0,0,0,0.22)]'
          }`}
        >
          {!desktop ? (
            <div aria-hidden="true" className="shrink-0 pt-[9px] pb-[3px]">
              <i className="mx-auto block h-1 w-10 rounded-[2px] bg-rule-2" />
            </div>
          ) : null}
          {dossier ? (
            <>
              <header className="dr-head">
                <span className="sobrelinea">
                  {storyKicker(dossier)}{' '}
                  <span className="src-n">
                    · {CATEGORY_LABEL[dossier.category]} · {GEO_LABEL[dossier.geography]} · {outlets} {outlets === 1 ? 'fuente' : 'fuentes'}
                  </span>
                </span>
                <button
                  type="button"
                  className="ibtn"
                  aria-pressed={saved}
                  onClick={() => void toggleBookmark(dossier.id)}
                  title={saved ? 'Quitar de guardados' : 'Guardar para leer después'}
                  aria-label={saved ? 'Quitar de guardados' : 'Guardar para leer después'}
                >
                  <svg viewBox="0 0 16 16" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
                    <path d="M3.5 2.5h9v11.5L8 11l-4.5 3V2.5z" />
                  </svg>
                  <span className="lbl">{saved ? 'Guardada' : 'Guardar'}</span>
                </button>
                <button
                  type="button"
                  className="ibtn"
                  title="Compartir o copiar enlace"
                  aria-label="Compartir o copiar enlace"
                  onClick={() => void shareDossier()}
                >
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="h-3.5 w-3.5">
                    <path d="M8 2v7.5M5 5l3-3 3 3M3 9.5v4h10v-4" />
                  </svg>
                  <span className="lbl">{copied ? 'Copiado ✓' : 'Compartir'}</span>
                </button>
                {hasEnglish ? (
                  <button type="button" data-testid="bilingual-toggle" className="ibtn instant" aria-pressed={lang === 'EN'} onClick={onToggleLang} title="Alternar idioma (L)">
                    {lang === 'ES' ? 'ES ⇄ EN' : 'EN ⇄ ES'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ibtn max-[600px]:hidden"
                  aria-pressed={fontScale === 'large'}
                  onClick={() => setFontScale(fontScale === 'large' ? 'normal' : 'large')}
                  title="Cambiar tamaño de letra"
                  aria-label="Cambiar tamaño de letra"
                >
                  {fontScale === 'large' ? 'A−' : 'A+'}
                </button>
                <Link href={articleUrl} className="ibtn no-underline max-[600px]:hidden" title="Abrir página propia de esta noticia">
                  <span aria-hidden="true">↗</span>
                  <span className="lbl">Abrir</span>
                </Link>
                <Drawer.Close className="ibtn" aria-label="Cerrar (Esc)">
                  ✕
                </Drawer.Close>
              </header>

              {Math.abs(swipeDx) > 36 ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 rounded-cap bg-ink px-3 py-1.5 font-head text-[12.5px] font-bold text-paper shadow-md"
                  style={swipeDx > 0 ? { left: 14 } : { right: 14 }}
                >
                  {swipeDx > 0 ? (onPrev ? '← Anterior' : 'Inicio') : onNext ? 'Siguiente →' : 'Fin'}
                </div>
              ) : null}

              <div
                ref={bodyRef}
                className="dr-body"
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                style={swipeDx ? { transform: `translateX(${swipeDx}px)`, transition: 'none' } : { transition: 'transform 260ms var(--ease-out)' }}
              >
                <div className="dr-intro">
                  <UpdateNote dossier={dossier} />
                  <Drawer.Title asChild>
                    <h2>{english && dossier.headlineOriginalEn ? dossier.headlineOriginalEn : dossier.headlineEs}</h2>
                  </Drawer.Title>
                  <p className="standfirst">{english ? dossier.deckSummaryEs : <TextWithPills text={dossier.deckSummaryEs} pills={dossier.inlineTickers} />}</p>
                  <StoryByline dossier={dossier} />
                  {english ? <p className="dr-lang">Texto original en inglés</p> : null}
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

                <Chamber index={1} total={chambers} title="La nota completa">
                  <KeyFacts dossier={dossier} />
                  <div className="facts">
                    {dossier.keyFiguresGrid.length ? (
                      <div className="figrow">
                        {dossier.keyFiguresGrid.slice(0, 3).map((k) => (
                          <div key={k.label}>
                            <span className="v">{keepFigureTogether(k.value)}</span>
                            <span className="l">{k.label}</span>
                            <span className="c">{k.deltaOrContext}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {paragraphs.map((p, i) => (
                      <p key={i}>{english ? p : <TextWithPills text={p} pills={dossier.inlineTickers} />}</p>
                    ))}
                  </div>
                </Chamber>

                {dossier.quotes.length ? (
                <Chamber index={2} total={chambers} title="Quién lo dijo">
                  {dossier.quotes.length ? (
                    dossier.quotes.map((q, i) => (
                      <div key={i} className={`quote ${q.portraitSvgFilterUrl ? '' : 'no-portrait'}`}>
                        {q.portraitSvgFilterUrl ? (
                          <div className="portrait">
                            <img src={q.portraitSvgFilterUrl} alt={q.speakerName} style={{ filter: 'url(#wsj-hedcut-ink) contrast(1.15)' }} />
                          </div>
                        ) : null}
                        <div className="min-w-0">
                          <blockquote>
                            <p>{english && q.quoteOriginalEn ? q.quoteOriginalEn : q.quoteEs}</p>
                            <cite>
                              <b>{q.speakerName}</b>, {q.speakerRole}, citado por {cleanOutletName(q.sourceOutlet)}
                            </cite>
                          </blockquote>
                          {q.hemerotecaContradiction ? (
                            <div className="heme">
                              <b>De la hemeroteca, {q.hemerotecaContradiction.pastDate}:</b>“{q.hemerotecaContradiction.pastQuote}” {q.hemerotecaContradiction.contextNote}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="m-0 text-[16px] text-ink-2">Ninguna de las fuentes cita textualmente a un vocero en esta noticia.</p>
                  )}
                </Chamber>
                ) : null}

                {isDebate ? (
                <>
                <Chamber index={3} total={chambers} title="La divergencia: cómo lo contó cada medio" folded hint={`${dossier.sourceMatrix.length} titulares originales`}>
                  <Divergence sources={dossier.sourceMatrix} telemetry={telemetry} />
                </Chamber>

                <Chamber index={4} total={chambers} title="El contrapeso empírico: las dos posturas" sectionRef={telemetry.counterweightRef} folded hint="El mejor argumento de cada lado">
                  {dossier.counterweightType === 'STEELMAN_DEBATE' && dossier.steelmanDebate ? (
                    <>
                      <p className="steel-note">El mejor argumento de cada lado, con su dato. Ninguna postura va siempre primero.</p>
                      <div className="steel">
                        {(aFirst ? (['A', 'B'] as const) : (['B', 'A'] as const)).map((key) => {
                          const thesis = key === 'A' ? dossier.steelmanDebate!.thesisA : dossier.steelmanDebate!.thesisB;
                          const pole = poles ? poles[thesis.axisPole > 0 ? 1 : 0] : '';
                          return (
                            <Thesis
                              key={key}
                              label={`Postura ${key}${pole ? ` · ${pole}` : ''}`}
                              thesis={thesis}
                              lang={lang}
                              thesisRef={key === 'A' ? telemetry.thesisRefA : telemetry.thesisRefB}
                            />
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="m-0 text-[17px] leading-[1.55]">
                      No hay una controversia de fondo: las fuentes coinciden en los datos verificables. Aquí se contrasta con la fuente oficial en lugar de presentar dos posturas.
                    </p>
                  )}
                  {dossier.historicalPrecedent ? (
                    <div className="prec">
                      <b>
                        Ya pasó antes: {dossier.historicalPrecedent.pastOccurrencesCount} {dossier.historicalPrecedent.pastOccurrencesCount === 1 ? 'vez' : 'veces'}
                        {dossier.historicalPrecedent.pastDates.length ? ` (${dossier.historicalPrecedent.pastDates.join(', ')})` : ''}
                      </b>
                      {dossier.historicalPrecedent.observedOutcomeSummary}
                    </div>
                  ) : null}
                  {dossier.congressionalVote
                    ? (() => {
                        const c = dossier.congressionalVote;
                        const total = c.totalYes + c.totalNo + c.totalAbstain || 1;
                        return (
                          <div className="legal">
                            <h4>Dónde está la ley</h4>
                            <div className="sub">
                              {c.billNumber}, {c.legalStageLabel.toLowerCase()}
                            </div>
                            <div className="legal-steps">
                              {STAGES.map((s, i) => (
                                <div key={s} className={`lstep ${i + 1 < c.legalStage ? 'done' : ''} ${i + 1 === c.legalStage ? 'cur' : ''}`}>
                                  {s}
                                </div>
                              ))}
                            </div>
                            <div className="votebar" role="img" aria-label={`${c.totalYes} a favor, ${c.totalNo} en contra, ${c.totalAbstain} abstenciones`}>
                              <i className="y" style={{ width: `${(100 * c.totalYes) / total}%` }} />
                              <i className="n" style={{ width: `${(100 * c.totalNo) / total}%` }} />
                              <i className="a" style={{ width: `${(100 * c.totalAbstain) / total}%` }} />
                            </div>
                            <div className="votes-legend">
                              <span>
                                <b>{c.totalYes}</b> a favor
                              </span>
                              <span>
                                <b>{c.totalNo}</b> en contra
                              </span>
                              <span>
                                <b>{c.totalAbstain}</b> abstenciones
                              </span>
                            </div>
                            {c.partyBreakdown.length ? (
                              <table className="party">
                                <thead>
                                  <tr>
                                    <th>Bancada</th>
                                    <th>Sí</th>
                                    <th>No</th>
                                    <th>Abst.</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {c.partyBreakdown.map((p) => (
                                    <tr key={p.partyName}>
                                      <td>{p.partyName}</td>
                                      <td className="num">{p.yes}</td>
                                      <td className="num">{p.no}</td>
                                      <td className="num">{p.abstain}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            ) : null}
                          </div>
                        );
                      })()
                    : null}
                </Chamber>
                </>
                ) : null}

                {isAdmin ? (
                  <Chamber index={5} total={chambers} title="Pregúntale al analista">
                    <AnalystChamber dossier={dossier} />
                  </Chamber>
                ) : null}

                {dossier.tags.length ? (
                  <section aria-label="Seguir estos temas" className="chamber">
                    <div className="ch-h">
                      <h3>Temas en la hemeroteca</h3>
                    </div>
                    <div className="chips">
                      {dossier.tags.map((tag) => (
                        <Link key={tag} href={`/tema/${encodeURIComponent(tag)}`} className="instant rounded-cap border border-rule-2 px-3 py-1 font-head text-[13px] font-semibold text-ink no-underline hover:bg-box">
                          {tag} →
                        </Link>
                      ))}
                    </div>
                  </section>
                ) : null}

                <Chamber index={chambers} total={chambers} title="Las fuentes originales">
                  <div className="sources">
                    {dossier.sourceMatrix.map((s) => (
                      <SourceHoverPeek key={s.url} source={s} onOpenOriginal={() => telemetry.markOutletOpened(s.outletName)}>
                        <span>{cleanOutletName(s.outletName)} ↗</span>
                        <span>
                          {s.originalLanguage === 'EN' ? 'En inglés' : s.originalLanguage === 'PT' ? 'En portugués' : 'En español'} · {s.isPaywall ? 'con suscripción' : 'acceso libre'}
                        </span>
                      </SourceHoverPeek>
                    ))}
                  </div>
                </Chamber>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] text-muted">¿Te interesa este tema?</span>
                    <button type="button" className="ibtn instant" aria-pressed={vote === 1} onClick={() => sendVote(1)} title="Ver más de este tema">
                      ▲ Más
                    </button>
                    <button type="button" className="ibtn instant" aria-pressed={vote === -1} onClick={() => sendVote(-1)} title="Ver menos de este tema">
                      ▼ Menos
                    </button>
                  </div>
                  <Link href={articleUrl} className="font-head text-[13.5px] font-bold text-ink underline underline-offset-2">
                    Abrir página propia ↗
                  </Link>
                </div>

                {onPrev || onNext ? (
                  <nav aria-label="Seguir leyendo noticias" className="mt-5 grid grid-cols-2 gap-3 border-t-[3px] border-rule-strong pt-4">
                    <div>
                      {onPrev ? (
                        <button type="button" onClick={onPrev} className="pressable-editorial flex min-h-11 w-full items-center justify-start gap-1.5 rounded-float border border-rule-2 px-3 font-head text-[14px] font-bold text-ink hover:bg-box">
                          ← Anterior
                        </button>
                      ) : null}
                    </div>
                    <div>
                      {onNext ? (
                        <button type="button" onClick={onNext} className="pressable-editorial flex min-h-11 w-full items-center justify-end gap-1.5 rounded-float border border-rule-2 px-3 font-head text-[14px] font-bold text-ink hover:bg-box">
                          Siguiente →
                        </button>
                      ) : null}
                    </div>
                  </nav>
                ) : null}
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
