/**
 * Aplica una actualización del pulso a una nota ya publicada. Lo usan los dos pulsos (GitHub Actions y
 * Vercel) para que titular, bajada, cuerpo y fuentes cambien juntos.
 *
 * Antes el pulso reescribía solo el titular: «Dólar retrocede a S/ 3.489» convivía con una bajada que
 * decía «subió ligeramente».
 */
import type { DossierSemaform, SourceDivergenceItem } from '@/types/meridiano';
import { clockLima } from '@/lib/lima-time';

export interface DeltaUpdateResult {
  hasRealChange: boolean;
  whatChangedTodayBanner: string | null;
  updatedHeadlineEs: string | null;
  updatedDeckEs: string | null;
  appendedVerifiedParagraphEs: string | null;
}

export interface DeltaArticle {
  outletName: string;
  logoSlug: string;
  title: string;
  leadParagraphs: string;
  url: string;
  publishedAt: string;
  isPaywall: boolean;
  lang: SourceDivergenceItem['originalLanguage'];
}

const MAX_DECK = 280;

const tidy = (s: string | null | undefined): string => (s ?? '').replace(/[*_]+/g, '').replace(/\s+/g, ' ').trim();

/** Primeras oraciones completas de un párrafo, hasta `max` caracteres. Vacío si ni la primera cabe. */
export function leadingSentences(text: string, max = MAX_DECK): string {
  const sentences = tidy(text).match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]+(?=\s|$)/g) ?? [];
  let out = '';
  for (const s of sentences) {
    const next = `${out} ${s.trim()}`.trim();
    if (next.length > max) break;
    out = next;
  }
  return out;
}

export function applyDeltaUpdate(
  base: DossierSemaform,
  delta: DeltaUpdateResult,
  articles: DeltaArticle[],
  { pulseHour, maxSources = 3, now = new Date() }: { pulseHour: string; maxSources?: number; now?: Date },
): DossierSemaform {
  const paragraph = tidy(delta.appendedVerifiedParagraphEs);
  const headline = tidy(delta.updatedHeadlineEs);
  const headlineChanged = headline.length >= 15 && headline !== base.headlineEs;

  // El titular nuevo solo entra con una bajada que lo acompañe: la del modelo o, si falta, el hecho recién verificado.
  const deck = tidy(delta.updatedDeckEs) || (headlineChanged ? leadingSentences(paragraph) : '');
  const canRetitle = headlineChanged && deck.length >= 25;

  const known = new Set(base.sourceMatrix.map((s) => s.url));
  const sources: SourceDivergenceItem[] = articles
    .filter((a) => !known.has(a.url))
    .slice(0, maxSources)
    .map((a) => {
      const published = Date.parse(a.publishedAt);
      return {
        outletName: a.outletName,
        logoSlug: a.logoSlug,
        originalHeadline: a.title,
        originalLeadParagraph: a.leadParagraphs.slice(0, 320),
        url: a.url,
        publishedAtLima: Number.isFinite(published) ? clockLima(new Date(published)) : pulseHour,
        angleSummaryEs: `Actualización de ${a.outletName} a las ${pulseHour}.`,
        emotionalLoadScore: 'CLÍNICO_TÉCNICO',
        detectedLoadedWords: [],
        isPaywall: a.isPaywall,
        originalLanguage: a.lang,
      };
    });

  return {
    ...base,
    headlineEs: canRetitle ? headline : base.headlineEs,
    deckSummaryEs: deck.length >= 25 ? deck : base.deckSummaryEs,
    whatChangedTodayBanner: tidy(delta.whatChangedTodayBanner) || undefined,
    verifiedFactsParagraphsEs: paragraph ? [...base.verifiedFactsParagraphsEs, paragraph] : base.verifiedFactsParagraphsEs,
    sourceMatrix: [...base.sourceMatrix, ...sources],
    lastSourceAt: now.toISOString(),
    isIntradayUpdate: true,
    pulseHour,
  };
}
