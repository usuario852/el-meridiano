/**
 * Conversión entre los contratos TypeScript (MD #1 §4, camelCase) y las filas de Supabase
 * (MD #1 §5, snake_case). La usan los scripts de ingesta y los Server Components.
 */
import type { DossierSemaform, EditionMasterPayload, ElasticityMode } from '@/types/meridiano';
import { reconcileClassification } from '@/lib/classify';

export interface DossierRow {
  id: string;
  edition_id: string;
  edition_date: string;
  pulse_hour: string;
  semantic_hash: string;
  is_intraday_update: boolean;
  what_changed_today_banner: string | null;
  information_density_score: number;
  category: DossierSemaform['category'];
  geography: DossierSemaform['geography'];
  objective_magnitude_score: number;
  is_lead_story: boolean;
  is_mega_dossier_crisis: boolean;
  macro_thread_slug: DossierSemaform['macroThreadSlug'];
  headline_es: string;
  headline_original_en: string | null;
  headline_format: DossierSemaform['headlineFormat'];
  deck_summary_es: string;
  verified_facts_paragraphs_es: string[];
  verified_facts_paragraphs_en: string[] | null;
  inline_tickers: DossierSemaform['inlineTickers'];
  key_figures_grid: DossierSemaform['keyFiguresGrid'];
  quotes: DossierSemaform['quotes'];
  source_matrix: DossierSemaform['sourceMatrix'];
  counterweight_type: DossierSemaform['counterweightType'];
  steelman_debate: DossierSemaform['steelmanDebate'] | null;
  historical_precedent: DossierSemaform['historicalPrecedent'] | null;
  congressional_vote: DossierSemaform['congressionalVote'] | null;
  media_asset: DossierSemaform['mediaAsset'];
  tags: string[];
  temporal_horizon: number;
  /** v1.5: campos nuevos del dossier (ver DossierExtras). */
  extras?: DossierExtras | null;
}

/** Columnas que lee el portal. Se nombran para no descargar `search_tsv`, que solo usa el buscador. */
export const DOSSIER_COLUMNS =
  'id, edition_id, edition_date, pulse_hour, semantic_hash, is_intraday_update, what_changed_today_banner, information_density_score, category, geography, objective_magnitude_score, is_lead_story, is_mega_dossier_crisis, macro_thread_slug, headline_es, headline_original_en, headline_format, deck_summary_es, verified_facts_paragraphs_es, verified_facts_paragraphs_en, inline_tickers, key_figures_grid, quotes, source_matrix, counterweight_type, steelman_debate, historical_precedent, congressional_vote, media_asset, tags, temporal_horizon, extras';

/** v1.5 / v2.0: lo que va en la columna jsonb `dossiers.extras`. */
export type DossierExtras = Pick<DossierSemaform, 'topic' | 'keyFactsEs' | 'firstReportedAt' | 'lastSourceAt' | 'storyTier' | 'writtenByModel' | 'team' | 'editorialScore' | 'slug'>;

export interface EditionRow {
  id: string;
  edition_date: string;
  last_pulse_hour_lima: string;
  lima_weather: EditionMasterPayload['limaWeather'];
  is_weekend: boolean;
  elasticity_mode: ElasticityMode;
  markets_snapshot: EditionMasterPayload['markets'];
  kiosk_covers: EditionMasterPayload['kioskCovers'];
  daily_agenda: EditionMasterPayload['dailyAgendaLima'];
  sports_hub: EditionMasterPayload['sportsHub'];
  culture_lima: EditionMasterPayload['cultureLima'];
  /** v1.3: «En 1 minuto». Vacío en ediciones anteriores. */
  one_minute_brief?: Array<{ line: string; dossierId: string }>;
  updated_at: string;
}

export function dossierToRow(d: DossierSemaform, editionId: string): DossierRow {
  return {
    id: d.id,
    edition_id: editionId,
    edition_date: d.editionDate,
    pulse_hour: d.pulseHour,
    semantic_hash: d.semanticHash,
    is_intraday_update: d.isIntradayUpdate,
    what_changed_today_banner: d.whatChangedTodayBanner ?? null,
    information_density_score: d.informationDensityScore,
    category: d.category,
    geography: d.geography,
    objective_magnitude_score: d.objectiveMagnitudeScore,
    is_lead_story: d.isLeadStory,
    is_mega_dossier_crisis: d.isMegaDossierCrisis ?? false,
    macro_thread_slug: d.macroThreadSlug,
    headline_es: d.headlineEs,
    headline_original_en: d.headlineOriginalEn ?? null,
    headline_format: d.headlineFormat,
    deck_summary_es: d.deckSummaryEs,
    verified_facts_paragraphs_es: d.verifiedFactsParagraphsEs,
    verified_facts_paragraphs_en: d.verifiedFactsParagraphsEn ?? null,
    inline_tickers: d.inlineTickers,
    key_figures_grid: d.keyFiguresGrid,
    quotes: d.quotes,
    source_matrix: d.sourceMatrix,
    counterweight_type: d.counterweightType,
    steelman_debate: d.steelmanDebate ?? null,
    historical_precedent: d.historicalPrecedent ?? null,
    congressional_vote: d.congressionalVote ?? null,
    media_asset: d.mediaAsset,
    tags: d.tags,
    temporal_horizon: d.temporalHorizon,
    extras: {
      topic: d.topic,
      keyFactsEs: d.keyFactsEs,
      firstReportedAt: d.firstReportedAt,
      lastSourceAt: d.lastSourceAt,
      storyTier: d.storyTier,
      writtenByModel: d.writtenByModel,
      team: d.team ?? null,
      editorialScore: d.editorialScore,
      slug: d.slug,
    },
  };
}

export function rowToDossier(r: DossierRow): DossierSemaform {
  // Corrige también lo ya publicado: una novela guardada como «Ciencia» o un partido como «Política».
  const { category, topic } = reconcileClassification({ category: r.category, topic: r.extras?.topic }, r.headline_es, r.deck_summary_es);
  return {
    id: r.id,
    editionDate: r.edition_date,
    pulseHour: r.pulse_hour,
    semanticHash: r.semantic_hash,
    isIntradayUpdate: r.is_intraday_update,
    whatChangedTodayBanner: r.what_changed_today_banner ?? undefined,
    informationDensityScore: r.information_density_score,
    category,
    geography: r.geography,
    objectiveMagnitudeScore: r.objective_magnitude_score,
    isLeadStory: r.is_lead_story,
    isMegaDossierCrisis: r.is_mega_dossier_crisis,
    macroThreadSlug: r.macro_thread_slug,
    headlineEs: r.headline_es,
    headlineOriginalEn: r.headline_original_en ?? undefined,
    headlineFormat: r.headline_format,
    deckSummaryEs: r.deck_summary_es,
    verifiedFactsParagraphsEs: r.verified_facts_paragraphs_es,
    verifiedFactsParagraphsEn: r.verified_facts_paragraphs_en ?? undefined,
    inlineTickers: r.inline_tickers,
    keyFiguresGrid: r.key_figures_grid,
    quotes: r.quotes,
    sourceMatrix: r.source_matrix,
    counterweightType: r.counterweight_type,
    steelmanDebate: r.steelman_debate ?? undefined,
    historicalPrecedent: r.historical_precedent ?? undefined,
    congressionalVote: r.congressional_vote ?? undefined,
    mediaAsset: r.media_asset,
    tags: r.tags,
    temporalHorizon: Number(r.temporal_horizon),
    ...(r.extras ?? {}),
    ...(r.extras?.topic ? { topic } : {}),
  };
}
