'use client';
import { useEffect, useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import { fullDateLima, modelLabel, timeAgo } from '@/lib/time-ago';

/** Medios distintos de una nota, sin el sufijo de sección («El Comercio (Política)» → «El Comercio»). */
function outletsOf(d: DossierSemaform): string[] {
  return [...new Set(d.sourceMatrix.map((s) => s.outletName.replace(/\s*\(.*\)$/, '')))];
}

/** Tiempo relativo que se recalcula cada minuto en el navegador (sin desajuste de hidratación). */
function useAgo(iso: string | undefined): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    setLabel(timeAgo(iso));
    const t = setInterval(() => setLabel(timeAgo(iso)), 60_000);
    return () => clearInterval(t);
  }, [iso]);
  return label;
}

/** «hace 3 h» con la fecha completa al pasar el cursor. Para tarjetas. */
export function StoryTime({ dossier, className }: { dossier: DossierSemaform; className?: string }) {
  const ago = useAgo(dossier.firstReportedAt);
  if (!dossier.firstReportedAt || !ago) return null;
  return (
    <time dateTime={dossier.firstReportedAt} title={fullDateLima(dossier.firstReportedAt)} className={className}>
      {ago}
    </time>
  );
}

/**
 * Firma y fecha de una nota (v1.5): quién la escribió (con transparencia sobre la IA), a partir de
 * qué medios, y cuándo ocurrió el hecho. Lo pidió el editor: «no sabemos quién lo escribió ni a
 * qué hora se publicó».
 */
export function StoryByline({ dossier, compact = false }: { dossier: DossierSemaform; compact?: boolean }) {
  const first = useAgo(dossier.firstReportedAt);
  const last = useAgo(dossier.lastSourceAt);
  const outlets = outletsOf(dossier);
  const ai = modelLabel(dossier.writtenByModel);
  const updated = dossier.lastSourceAt && dossier.firstReportedAt && Date.parse(dossier.lastSourceAt) - Date.parse(dossier.firstReportedAt) > 45 * 60_000;
  return (
    <div className={`story-byline ${compact ? 'is-compact' : ''}`}>
      <span>
        Por <b>la Redacción de El Meridiano</b>
        {outlets.length ? (
          <>
            {' '}
            con información de {outlets.slice(0, compact ? 3 : 8).join(', ')}
            {outlets.length > (compact ? 3 : 8) ? ` y ${outlets.length - (compact ? 3 : 8)} más` : ''}
          </>
        ) : null}
      </span>
      {first && dossier.firstReportedAt ? (
        <span>
          <time dateTime={dossier.firstReportedAt} title={fullDateLima(dossier.firstReportedAt)}>
            Primera publicación {first}
          </time>
          {updated && last && dossier.lastSourceAt ? (
            <>
              {' · '}
              <time dateTime={dossier.lastSourceAt} title={fullDateLima(dossier.lastSourceAt)}>
                actualizado {last}
              </time>
            </>
          ) : null}
        </span>
      ) : null}
      {!compact ? <span className="ai-note">Redactado con IA{ai ? ` (${ai})` : ''} a partir de las fuentes citadas; revisa los originales al final.</span> : null}
    </div>
  );
}

/** «Lo esencial»: 3–5 datos clave arriba de la nota. Si la nota es anterior a la v1.5, usa las cifras. */
export function KeyFacts({ dossier }: { dossier: DossierSemaform }) {
  const facts = dossier.keyFactsEs?.length ? dossier.keyFactsEs : dossier.keyFiguresGrid.map((k) => `${k.label}: ${k.value}${k.deltaOrContext ? ` (${k.deltaOrContext})` : ''}`);
  if (!facts.length) return null;
  return (
    <aside className="key-facts" aria-label="Lo esencial">
      <h4>Lo esencial</h4>
      <ul>
        {facts.slice(0, 5).map((f, i) => (
          <li key={i}>{f}</li>
        ))}
      </ul>
    </aside>
  );
}

/**
 * v1.6 · Marca de novedad del día. Una nota nueva del pulso dice «Nueva · 14:00»; una nota de la
 * mañana que cambió dice «Actualizada · 14:00» y, si hay, qué cambió. Ocupa el lugar de la nota
 * vieja: no hay una sección aparte de «en vivo».
 */
export function UpdateNote({ dossier }: { dossier: DossierSemaform }) {
  if (!dossier.isIntradayUpdate) return null;
  const banner = (dossier.whatChangedTodayBanner ?? '').trim();
  const isNew = /^\[?ÚLTIMA HORA/i.test(banner);
  const detail = isNew ? '' : banner.replace(/^ACTUALIZACI[ÓO]N\s*(?:[—–-]\s*)?(?:\d{1,2}[:.]\d{2})?\s*:?\s*/i, '');
  return (
    <div className={`update ${detail ? '' : 'is-short'}`}>
      <b>
        {isNew ? 'Nueva' : 'Actualizada'} · <span className="num">{dossier.pulseHour}</span>
        {detail ? '. ' : ''}
      </b>
      {detail ? <span className="update-detail">{detail}</span> : null}
    </div>
  );
}
