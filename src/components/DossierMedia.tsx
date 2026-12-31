'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DossierSemaform, InlineTickerPill } from '@/types/meridiano';
import { fmtNumber } from '@/lib/format';
import { cleanOutletName } from '@/lib/labels';

/**
 * Imagen de un dossier (MD #2 v1.2 §5): FOTO REAL → GRÁFICO DE DATOS → ILUSTRACIÓN → LÁMINA.
 * Nunca un ícono roto, un cuadro gris vacío, una foto de stock ni una serie inventada:
 * el gráfico solo usa `sparkline30d` reales de las Píldoras del propio dossier.
 */
export type MediaVariant = 'lead' | 'card' | 'drawer';

type Kind =
  | { kind: 'photo'; url: string; caption: string; credit: string }
  | { kind: 'chart'; pill: InlineTickerPill; source: string }
  | { kind: 'illustration'; style: 'sport' | 'culture' }
  | { kind: 'plate'; big: string; label: string }
  | { kind: 'none' };

/** Fuente oficial de cada serie, para el pie del gráfico. */
function seriesSource(ticker: string): string {
  if (ticker === 'USD/PEN' || ticker === 'EUR/PEN') return 'del BCRP';
  if (/^(CREDITC1|BBVAC1|SCOTIAC1)$/.test(ticker)) return 'de la Bolsa de Valores de Lima';
  return 'de Yahoo Finance';
}

function plateHighlight(d: DossierSemaform): { big: string; label: string } | null {
  const fromAsset = d.mediaAsset.fallbackHighlightMetric;
  if (fromAsset && fromAsset.bigNumberOrQuote && fromAsset.bigNumberOrQuote !== d.headlineEs) return { big: fromAsset.bigNumberOrQuote, label: fromAsset.subLabel };
  const figure = d.keyFiguresGrid[0];
  if (figure) return { big: figure.value, label: figure.label };
  const quote = d.quotes[0];
  if (quote) return { big: `“${quote.quoteEs}”`, label: `${quote.speakerName}, ${quote.speakerRole}` };
  return null;
}

/** Decide el tipo de imagen sin considerar fallos de carga (esos se resuelven al montar). */
export function pickVisual(d: DossierSemaform, variant: MediaVariant, photoFailed = false): Kind {
  const m = d.mediaAsset;
  if (m.assetType === 'REAL_PRESS_PHOTO' && m.imageUrl && !photoFailed) return { kind: 'photo', url: m.imageUrl, caption: m.captionEs, credit: m.photoCreditAgency };
  // El gráfico ilustra la nota solo si el titular o la bajada hablan de ese activo, no por una mención al paso.
  const about = `${d.headlineEs} ${d.deckSummaryEs}`;
  const pill = d.inlineTickers.find((p) => p.sparkline30d.length >= 5 && about.includes(p.mentionText));
  const prefersIllustration = d.category === 'DEPORTES' || d.category === 'CULTURA';
  if (pill && !prefersIllustration) return { kind: 'chart', pill, source: seriesSource(pill.tickerSymbol) };
  // Un cable sin foto va sin imagen: la misma ilustración repetida en cuatro tarjetas no informa nada.
  if (prefersIllustration && variant === 'card' && d.storyTier === 'C') return { kind: 'none' };
  if (prefersIllustration) return { kind: 'illustration', style: d.category === 'DEPORTES' ? 'sport' : 'culture' };
  if (pill) return { kind: 'chart', pill, source: seriesSource(pill.tickerSymbol) };
  if (variant === 'card') return { kind: 'none' };
  const plate = plateHighlight(d);
  return plate ? { kind: 'plate', ...plate } : { kind: 'none' };
}

export function hasVisual(d: DossierSemaform, variant: MediaVariant): boolean {
  return pickVisual(d, variant).kind !== 'none';
}

// ---------------------------------------------------------------------------
// Gráfico de datos editorial (estilo semanario)
// ---------------------------------------------------------------------------

function decimalsFor(values: number[]): number {
  const max = Math.max(...values.map(Math.abs));
  return max >= 1000 ? 0 : max >= 10 ? 2 : 3;
}

function EditorialLineChart({ pill, compact }: { pill: InlineTickerPill; compact: boolean }) {
  const values = pill.sparkline30d;
  const W = compact ? 380 : 600;
  const H = compact ? 270 : 300;
  const pad = { l: 8, r: 46, t: 64, b: 30 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || Math.abs(hi) * 0.02 || 1;
  const min = lo - span * 0.12;
  const max = hi + span * 0.12;
  const X = (i: number) => pad.l + (i / (values.length - 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => H - pad.b - ((v - min) / (max - min)) * (H - pad.b - pad.t);
  const dec = decimalsFor(values);
  const ticks = [lo, (lo + hi) / 2, hi];
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const last = values[values.length - 1]!;
  const currency = pill.priceFormatted.startsWith('S/') ? 'soles' : pill.priceFormatted.startsWith('$') ? 'US$' : 'puntos';
  const color = 'var(--sec, var(--eco))';
  return (
    <svg className="block h-auto w-full bg-paper-hi" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${pill.mentionText}: cierres diarios del último mes, último ${fmtNumber(last, dec)}`}>
      <rect width={W} height={H} fill="var(--paper-hi)" />
      <rect x={pad.l} y={10} width={44} height={5} fill={color} />
      <text x={pad.l} y={36} fontFamily="var(--head)" fontWeight={800} fontSize={18} fill="var(--ink)">
        {pill.mentionText.charAt(0).toUpperCase() + pill.mentionText.slice(1)}: el último mes
      </text>
      <text x={pad.l} y={54} fontFamily="var(--text)" fontSize={14} fill="var(--ink-2)">
        Cierre diario, en {currency} · {pill.tickerSymbol}
      </text>
      {ticks.map((v, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r + 38} y1={Y(v)} y2={Y(v)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={W - 4} y={Y(v) - 5} textAnchor="end" fontSize={12.5} fill="var(--muted)" fontFamily="var(--text)">
            {fmtNumber(v, dec)}
          </text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--ink)" strokeWidth={1.2} />
      <path d={path} fill="none" stroke="var(--chart-1)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={X(values.length - 1)} cy={Y(last)} r={5} fill={color} />
      <text x={X(values.length - 1) - 8} y={Y(last) - 12} textAnchor="end" fontFamily="var(--head)" fontWeight={800} fontSize={15} fill={color}>
        {fmtNumber(last, dec)}
      </text>
      <text x={pad.l} y={H - 9} fontSize={13} fill="var(--ink-2)" fontFamily="var(--text)">
        hace un mes
      </text>
      <text x={X(values.length - 1)} y={H - 9} textAnchor="end" fontSize={13} fill="var(--ink-2)" fontFamily="var(--text)">
        último cierre
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Ilustraciones editoriales (formas planas, paleta de tierra; decorativas, sin datos)
// ---------------------------------------------------------------------------

function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Tribuna y cancha en planos de color (Deportes). */
function SportIllustration({ seed }: { seed: string }) {
  const r = seeded(seed);
  const W = 600;
  const H = 340;
  const dots: ReactNode[] = [];
  for (let row = 0; row < 13; row++) {
    const y = 10 + row * 15.5;
    for (let i = 0; i < 66; i++) {
      const x = i * 9.2 + (row % 2) * 4.6 + r() * 2;
      const tone = r() < 0.07 ? '#C8962E' : Math.floor((x / W) * 12) % 2 === 0 ? '#EBDDBF' : '#2F3E62';
      dots.push(<circle key={`${row}-${i}`} cx={x} cy={y + r() * 2} r={3 + r() * 1.1} fill={tone} />);
    }
  }
  return (
    <svg className="block h-auto w-full" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ilustración: una tribuna llena frente a la cancha">
      <rect width={W} height={H} fill="#1F3A6E" />
      {dots}
      <rect y={H * 0.68} width={W} height={H * 0.32} fill="#3F7A47" />
      {[1, 3, 5, 7].map((i) => (
        <rect key={i} x={(i * W) / 8} y={H * 0.68} width={W / 8} height={H * 0.32} fill="#4A8752" />
      ))}
      <rect x={W * 0.08} y={H * 0.74} width={W * 0.84} height={H * 0.4} fill="none" stroke="rgba(244,240,231,.9)" strokeWidth={2} />
    </svg>
  );
}

/** Retícula de figuras escalonadas inspirada en mantos Paracas (Cultura). */
function CultureIllustration({ seed }: { seed: string }) {
  const r = seeded(seed);
  const C = ['#8E2B1F', '#C8962E', '#2F3E62', '#EBDDBF', '#5E6B3A'];
  const cell = 68;
  const cells: ReactNode[] = [];
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 10; x++) {
      const flip = (x + y) % 2 === 1;
      const a = C[(x + 2 * y) % 3 === 0 ? 1 : (x + y) % 2 ? 2 : 4]!;
      cells.push(
        <g key={`${x}-${y}`}>
          <rect x={x * cell} y={y * cell} width={cell} height={cell} fill={C[0]} />
          <g transform={flip ? `translate(${x * cell + cell},${y * cell}) scale(-1,1)` : `translate(${x * cell},${y * cell})`}>
            <path d="M8 60V20h12V8h28v12h12v12H48v12H36v16z" fill={a} />
            <path d="M20 52V28h12V16h12v8H40v12H28v16z" fill={C[3]} />
            <rect x={34} y={38} width={6} height={6} fill={C[0]} />
          </g>
          {r() > 0.7 ? <rect x={x * cell + 4} y={y * cell + 4} width={4} height={4} fill={C[3]} opacity={0.7} /> : null}
        </g>,
      );
    }
  }
  return (
    <svg className="block h-auto w-full" viewBox="0 0 600 340" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Ilustración inspirada en un manto Paracas">
      {cells}
    </svg>
  );
}

// ---------------------------------------------------------------------------

function Plate({ big, label, aspect }: { big: string; label: string; aspect: string }) {
  const isQuote = big.startsWith('“');
  return (
    <div className="flex w-full flex-col justify-center overflow-hidden border-t-[3px] border-sec bg-box px-5 py-6" style={{ aspectRatio: aspect }} role="img" aria-label={`${big} ${label}`}>
      <p className={`m-0 font-head font-extrabold tracking-[-0.02em] text-ink ${isQuote ? 'line-clamp-4 text-[24px] leading-[1.2] [text-wrap:balance]' : 'num text-[clamp(28px,7vw,44px)] leading-none [overflow-wrap:break-word]'}`}>
        {big}
      </p>
      {label ? <p className="mt-3 mb-0 line-clamp-2 text-[14px] text-ink-2">{label}</p> : null}
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <figcaption className="pt-1.5 text-[13px] leading-[1.35] text-muted">{children}</figcaption>;
}

export function DossierMedia({ dossier, variant }: { dossier: DossierSemaform; variant: MediaVariant }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const imageUrl = dossier.mediaAsset.imageUrl;

  // Una imagen que falla ANTES de la hidratación no dispara el onError de React: se revisa al montar.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, [imageUrl]);

  const visual = pickVisual(dossier, variant, failed);
  const compact = variant === 'card';
  const aspect = variant === 'card' ? '600 / 340' : '16 / 9';

  switch (visual.kind) {
    case 'photo':
      return (
        <figure className="m-0">
          <div className="w-full overflow-hidden bg-box" style={{ aspectRatio: aspect }}>
            <img
              ref={imgRef}
              src={visual.url}
              alt={visual.caption}
              loading={variant === 'lead' ? 'eager' : 'lazy'}
              fetchPriority={variant === 'lead' ? 'high' : 'auto'}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className="h-full w-full object-cover"
              style={{ filter: 'contrast(1.03) saturate(0.95)' }}
            />
          </div>
          <Caption>
            <b className="font-semibold text-ink-2">Foto: {cleanOutletName(visual.credit.replace(/^Foto:\s*/i, ''))}</b>
          </Caption>
        </figure>
      );
    case 'chart':
      return (
        <figure className="m-0">
          <EditorialLineChart pill={visual.pill} compact={compact} />
          <Caption>
            <b className="font-semibold text-ink-2">Gráfico:</b> El Meridiano con datos {visual.source}
          </Caption>
        </figure>
      );
    case 'illustration':
      return (
        <figure className="m-0">
          {visual.style === 'sport' ? <SportIllustration seed={dossier.id} /> : <CultureIllustration seed={dossier.id} />}
          <Caption>
            <b className="font-semibold text-ink-2">Ilustración:</b> El Meridiano
          </Caption>
        </figure>
      );
    case 'plate':
      return <Plate big={visual.big} label={visual.label} aspect={aspect} />;
    default:
      return null;
  }
}
