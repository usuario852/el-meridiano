// src/types/meridiano.ts

export type ElasticityMode =
  | 'STANDARD_WEEKDAY'
  | 'WEEKEND_EDITION'
  | 'MEGA_DOSSIER_OVERRIDE';

export type DossierCategory =
  | 'ECONOMIA'
  | 'POLITICA'
  | 'DEPORTES'
  | 'CULTURA';

export type GeographyScope = 'PERU' | 'MUNDO' | 'AMBOS';

export type HeadlineCognitiveFormat =
  | 'DATA_DRIVEN'      // Atrae por cifra exacta o porcentaje ("Utilidades del BCP suben 11.4%...")
  | 'CONFLICT_DRIVEN'  // Atrae por tensión institucional/mercado ("MEF observa autógrafa del Congreso...")
  | 'STRATEGIC_ACTOR'; // Atrae por movimiento de jugador clave ("Velarde advierte sobre presión...")

export type MacroThreadSlug =
  | 'banca-bcrp'
  | 'politica-congreso'
  | 'geopolitica-ia-mercados'
  | 'alianza-deportes-elite';

// ---------------------------------------------------------------------------
// 1. MERCADOS, COMMODITIES Y LOS 4 GRANDES BANCOS PERUANOS
// ---------------------------------------------------------------------------

export interface HistoricalDataPoint {
  time: string;  // Formato 'YYYY-MM-DD' o timestamp UNIX para lightweight-charts
  value: number;
}

export interface PriceCauseEventMarker {
  id: string;
  ticker: string;
  date: string;         // 'YYYY-MM-DD'
  price: number;
  changePercent: number;
  dossierId: string;    // Al hacer clic abre el Drawer de esa noticia
  headlineShort: string; // Ej: "BCRP recorta tasa a 4.75%"
}

export interface PeruvianBankCard {
  bankCode: 'BCP' | 'BBVA' | 'INTERBANK' | 'SCOTIABANK';
  displayName: string;
  logoPath: string;            // '/logos/bcp.svg', etc.
  // [ERRATA v1.1] BBVA Perú y Scotiabank Perú NO cotizan en NYSE: 'BBVA' y 'BNS' son sus matrices
  // (España y Canadá). Para ellos nyseIsParentCompany = true y sus múltiplos (P/E, yield) se
  // calculan SIEMPRE sobre BVL, nunca sobre la matriz.
  nyseTicker: string | null;   // 'BAP' | 'IFS' | (matriz: 'BBVA' | 'BNS')
  nysePriceUsd: number | null;
  nyseChangePercent: number | null;
  nyseIsParentCompany: boolean; // true para BBVA y SCOTIABANK
  bvlTicker: string;           // Símbolo Yahoo Finance: 'CREDITC1.LM' | 'BBVAC1.LM' | 'IFS.LM' | 'SCOTIAC1.LM' (en UI se muestra sin '.LM')
  bvlPricePen: number;         // Siempre en soles. IFS cotiza en la BVL en US$: se convierte con el TC venta BCRP.
  bvlCurrency: 'PEN' | 'USD';  // [ERRATA v1.2 · pendiente #3] Moneda original de la cotización BVL (IFS = 'USD').
  bvlChangePercent: number;
  peRatio: number | null;
  dividendYieldPercent: number | null;
  roePercent: number | null;
  sbsRates: {
    termDepositPen360d: number; // Tasa depósito a plazo 360 días en Soles (%)
    termDepositUsd360d: number; // Tasa depósito a plazo en Dólares (%)
    mortgageAvgPen: number;     // Tasa hipotecaria promedio (%)
  };
  sbsAsOf?: string;              // 'DD/MM/YYYY' del corte SBS al que corresponden sbsRates
  latestSmvFiling?: {
    date: string;
    summary: string;            // Último Hecho de Importancia reportado a la SMV
    documentUrl: string;
  };
  history: {
    '1D': HistoricalDataPoint[];
    '1W': HistoricalDataPoint[];
    '1M': HistoricalDataPoint[];
    '1Y': HistoricalDataPoint[];
  };
  eventMarkers: PriceCauseEventMarker[]; // [ERRATA v1.2 · pendiente #4] Marcadores Causa-Efecto también para los 4 bancos.
  isStaleFallback?: boolean;
}

export interface MarketAssetQuote {
  symbol: string;               // 'USD/PEN', 'EUR/PEN', '^SPBLPGPT', '^GSPC', '^IXIC', '^DJI', '^TNX', 'GC=F', 'SI=F', 'HG=F', 'CL=F', 'BZ=F', 'NG=F', 'ZW=F', 'ZC=F', 'ZS=F', 'BTC-USD', 'ETH-USD'
  name: string;
  category: 'FX' | 'INDEX_PERU' | 'INDEX_US' | 'BONDS_MACRO' | 'METALS' | 'ENERGY' | 'AGRI' | 'CRYPTO';
  price: number;
  unit: string;                 // 'S/', 'USD', 'pts', '%', 'USD/lb', 'USD/oz'
  changeAbsolute: number;
  changePercent: number;
  updatedAtLima: string;
  history: {
    '1D': HistoricalDataPoint[];
    '1W': HistoricalDataPoint[];
    '1M': HistoricalDataPoint[];
    '1Y': HistoricalDataPoint[];
  };
  eventMarkers: PriceCauseEventMarker[]; // Puntos (●) sobre la gráfica que explican subidas/caídas
}

export interface MarketsSnapshot {
  bcrpOfficialFx: {
    buyPen: number;
    sellPen: number;
    euroPen: number;
    bcrpReferenceRatePercent: number;
    fedFundsRatePercent: number;
    peruEmbiSpreadBps: number;  // Riesgo país en puntos básicos
    peruEmbiAsOf?: string;      // 'YYYY-MM-DD' de la última observación BCRP (la serie puede congelarse)
    us10YBondYieldPercent: number;
  };
  peruvianBigFourBanks: PeruvianBankCard[]; // Siempre los 4 bancos obligatorios
  assets: MarketAssetQuote[];
}

// ---------------------------------------------------------------------------
// 2. ANATOMÍA DEL DOSSIER PERIODÍSTICO ("THE SEMAFORM" + STEELMAN + BILINGÜE)
// ---------------------------------------------------------------------------

export interface InlineTickerPill {
  mentionText: string;  // Palabra exacta en el párrafo, ej: "Credicorp", "Cobre", "BCRP"
  tickerSymbol: string; // 'BAP', 'HG=F', 'USD/PEN'
  priceFormatted: string;
  changePercent: number;
  sparkline30d: number[];
}

export interface BilingualQuote {
  speakerName: string;
  speakerRole: string;         // Ej: "Presidente del BCRP"
  sourceOutlet: string;
  quoteEs: string;             // Traducción fiel o cita original en español
  quoteOriginalEn?: string;    // Texto original exacto si la fuente es en inglés (alterna en 0ms)
  portraitSvgFilterUrl?: string; // URL de foto real procesada con filtro WSJ Hedcut
  hemerotecaContradiction?: {
    pastDate: string;
    pastQuote: string;
    contextNote: string;       // Ej: "Hace 4 meses declaró lo opuesto respecto al encaje bancario"
    sourceUrl: string;
  };
}

export interface SourceDivergenceItem {
  outletName: string;          // 'Bloomberg Línea', 'Gestión', 'La República', 'The Economist'
  logoSlug: string;            // '/logos/bloomberg-linea.png'
  originalHeadline: string;
  originalLeadParagraph: string;
  url: string;
  publishedAtLima: string;     // '06:12 AM'
  angleSummaryEs: string;      // 1 oración explicando qué enfatiza este diario
  emotionalLoadScore: 'CLÍNICO_TÉCNICO' | 'MODERADO' | 'ALTA_CARGA_ADJETIVA';
  detectedLoadedWords: string[]; // Ej: ["desplome", "histórico", "polémico"]
  isPaywall: boolean;
  originalLanguage: 'ES' | 'EN' | 'PT';
}

export interface SteelmanThesis {
  thesisTitle: string;         // Ej: "Postura de Consolidación Fiscal (MEF / Consejo Fiscal)"
  coreArgumentEs: string;      // El mejor argumento racional posible de esta postura
  coreArgumentEn?: string;
  empiricalBackingData: string; // OBLIGATORIO: Cifra dura o estudio que respalda esta postura
  referenceSchoolOrSource: string;
  axisPole: -1 | 1;            // [ERRATA v1.1] Polo del eje que representa esta tesis (thesisA = -1, thesisB = +1)
}

export interface HistoricalPrecedentBox {
  eventTriggerName: string;    // Ej: "Recorte de 25pbs en Tasa de Referencia BCRP"
  pastOccurrencesCount: number;
  pastDates: string[];
  observedOutcomeSummary: string; // Ej: "En las últimas 4 ocasiones, el USD/PEN varió +0.15% en 48h y el índice BVL subió +0.7%."
}

export interface CongressionalVoteBreakdown {
  billNumber: string;
  legalStage: 1 | 2 | 3 | 4;   // 1: Propuesta | 2: Comisión | 3: Aprobado Pleno | 4: Promulgado/Vigente
  legalStageLabel: string;
  totalYes: number;
  totalNo: number;
  totalAbstain: number;
  partyBreakdown: Array<{
    partyName: string;
    yes: number;
    no: number;
    abstain: number;
  }>;
}

export interface DossierSemaform {
  id: string;
  editionDate: string;
  pulseHour: string;           // '06:45', '09:00', '13:00', etc.
  semanticHash: string;
  isIntradayUpdate: boolean;
  whatChangedTodayBanner?: string; // 2 líneas exactas si actualiza una historia de ayer o de hace 2h
  informationDensityScore: number; // 1 a 10 (descarta humo/clickbait < 6)
  category: DossierCategory;
  geography: GeographyScope;
  objectiveMagnitudeScore: number; // 1 a 100
  computedLayoutScore?: number;    // (0.60 * Magnitud) + (0.40 * Afinidad Temática Usuario)
  isLeadStory: boolean;
  isMegaDossierCrisis?: boolean;
  macroThreadSlug: MacroThreadSlug | null;

  // Titulares y Sumillas (Cero adjetivos sensacionalistas)
  headlineEs: string;              // Máximo 14 palabras, verbo activo
  headlineOriginalEn?: string;
  headlineFormat: HeadlineCognitiveFormat;
  deckSummaryEs: string;           // Sumilla densa de portada

  // Cámara 1: Los Hechos Verificados
  verifiedFactsParagraphsEs: string[];
  verifiedFactsParagraphsEn?: string[];
  inlineTickers: InlineTickerPill[];
  keyFiguresGrid: Array<{
    label: string;
    value: string;                 // Renderizado en Libre Franklin 800 con tabular-nums (doc 02 v1.2)
    deltaOrContext: string;
  }>;

  // Cámara 2: Citas y Hemeroteca
  quotes: BilingualQuote[];

  // Cámara 3: La Divergencia de Medios
  sourceMatrix: SourceDivergenceItem[];

  // Cámara 4: El Contrapeso Empírico (Imparcialidad de Acero)
  counterweightType: 'STEELMAN_DEBATE' | 'OFFICIAL_FACT_CHECK_ONLY';
  steelmanDebate?: {
    thesisA: SteelmanThesis;
    thesisB: SteelmanThesis;
    // [ERRATA v1.1] Alineado 1:1 con UserCognitiveProfile.coordinates (antes 'GLOBAL_VS_MULTIPOLAR').
    // Polos: MARKET_VS_STATE (-1 Estado / +1 Mercado) · INSTITUTIONAL_VS_DISRUPTIVE (-1 Continuidad / +1 Ruptura)
    //        ATLANTIC_VS_MULTIPOLAR (-1 Atlantista / +1 Multipolar)
    ideologicalAxisTag: 'MARKET_VS_STATE' | 'INSTITUTIONAL_VS_DISRUPTIVE' | 'ATLANTIC_VS_MULTIPOLAR';
  };
  historicalPrecedent?: HistoricalPrecedentBox;
  congressionalVote?: CongressionalVoteBreakdown;

  // Activo Visual o Fallback Tipográfico Puro
  mediaAsset: {
    assetType: 'REAL_PRESS_PHOTO' | 'YOUTUBE_OFFICIAL_VIDEO' | 'PURE_TYPOGRAPHIC_FALLBACK';
    imageUrl?: string;             // og:image verificada >15KB
    youtubeVideoId?: string;
    youtubeChannelName?: string;
    embedAllowed?: boolean;
    captionEs: string;
    photoCreditAgency: string;     // Ej: "Foto: Reuters / Difusión BCRP"
    fallbackHighlightMetric?: {    // Se muestra si assetType === 'PURE_TYPOGRAPHIC_FALLBACK'
      bigNumberOrQuote: string;
      subLabel: string;
    };
  };

  tags: string[];

  // [ERRATA v1.1] Alimenta la 4ª coordenada (shortTermVsStructural). Lo asigna el LLM en la síntesis:
  // -1.0 = pulso táctico/intradía · +1.0 = análisis estructural/histórico.
  temporalHorizon: number;

  // --- v1.5 (PLAN_V1.5.md; se guardan en dossiers.extras) ---
  /** Tema fino para personalizar la portada de cada lector. */
  topic?: StoryTopic;
  /** 3–5 datos clave en viñetas: qué pasó, dónde, cuándo, cifras. Van arriba de la nota. */
  keyFactsEs?: string[];
  /** Hora del hecho: la publicación más temprana entre las fuentes del clúster (ISO). */
  firstReportedAt?: string;
  /** Última publicación de una fuente sobre el hecho (ISO), para «Actualizado». */
  lastSourceAt?: string;
  /** Profundidad: A nota principal, B nota media, C breve. */
  storyTier?: 'A' | 'B' | 'C';
  /** «proveedor/modelo» que redactó la nota (firma transparente). */
  writtenByModel?: string;
  /** Club de fútbol peruano principal de la nota, para el equipo que elige cada lector. */
  team?: string | null;
  /** v2.0: puntaje global calibrado (impacto + corroboración + autoridad + portada + frescura). */
  editorialScore?: number;
  /** v2.0: slug legible para URL canónica compartible `/noticia/[slug]`. */
  slug?: string;
}

/** v1.5: temas que cada lector puede marcar al crear su cuenta. */
export type StoryTopic =
  | 'POLITICA'
  | 'ECONOMIA'
  | 'MERCADOS'
  | 'DEPORTES'
  | 'TECNOLOGIA'
  | 'CIENCIA_SALUD'
  | 'LIMA_REGIONES'
  | 'ENTRETENIMIENTO'
  | 'CLIMA_DESASTRES'
  | 'EDUCACION_TRABAJO'
  | 'MUNDO';

// ---------------------------------------------------------------------------
// 3. DEPORTES (ALIANZA LIMA, LIGAS, NBA, F1, UFC, TENIS, ESPORTS) Y CULTURA LIMA
// ---------------------------------------------------------------------------

export interface MatchScoreItem {
  id: string;
  competition: 'LIGA_1' | 'CHAMPIONS' | 'LIBERTADORES' | 'PREMIER' | 'LALIGA' | 'SERIE_A' | 'BUNDESLIGA' | 'ARGENTINA' | 'NBA' | 'TENNIS' | 'ESPORTS_LOL' | 'ESPORTS_CS2';
  isAlianzaLimaHighlight: boolean;
  status: 'FINALIZADO' | 'EN_VIVO' | 'PROGRAMADO_HOY';
  kickoffTimeLima: string;
  homeTeam: string;
  homeLogoUrl: string;
  awayTeam: string;
  awayLogoUrl: string;
  homeScore?: string | number;
  awayScore?: string | number;
  summaryHeadlineEs: string;
  officialYoutubeHighlightId?: string;
}

export interface MotorsportAndCombatWidget {
  f1LatestOrNext: {
    grandPrixName: string;
    circuitName: string;
    sessionStatus: string;
    raceTimeLima: string;
    topThreeOrGrid: Array<{ position: number; driver: string; team: string; timeOrGap: string }>;
  };
  ufcLatestOrNext: {
    eventName: string;             // Ej: "UFC 312"
    dateTimeLima: string;
    mainCardBouts: Array<{
      fighterA: string;
      recordA: string;
      fighterB: string;
      recordB: string;
      weightClass: string;
      resultSummary?: string;      // Resultado directo sin ocultar spoilers
    }>;
  };
}

export interface LimaCultureEvent {
  id: string;
  category: 'CONCIERTO_CONFIRMADO' | 'ESTRENO_CINE' | 'EXPOSICION_ARTE' | 'MODA_MUSICA_GLOBAL';
  title: string;
  venueOrDirector: string;         // Ej: "Estadio Nacional, Lima" o "Dir. Denis Villeneuve"
  dateRangeEs: string;
  posterOrImageUrl: string;
  ticketOrInfoUrl: string;
  statusBadge: string;             // Ej: "Entradas en Teleticket", "En Cartelera Hoy", "MALI"
}

// ---------------------------------------------------------------------------
// 4. TELEMETRÍA Y PERFIL PSICOLÓGICO DE DOBLE EJE
// ---------------------------------------------------------------------------

export interface UserCognitiveProfile {
  totalDossiersRead30d: number;
  avgTimeToClickMs: number;
  preferredHeadlineFormat: HeadlineCognitiveFormat;
  topAffinityTopics: Array<{ tag: string; score: number }>;
  blindSpotTopics: string[];       // Temas importantes del día que el usuario aún no ha tocado
  // Coordenadas Ideológicas/Cognitivas (-1.0 a +1.0) — 100% Observacionales
  coordinates: {
    marketVsState: number;         // -1.0 (Intervencionismo/Estado) a +1.0 (Ortodoxia/Mercado)
    institutionalVsDisruptive: number;
    atlanticVsMultipolar: number;
    shortTermVsStructural: number;
  };
  epistemicRigourScorePercent: number | null; // [ERRATA v1.1] null hasta tener >= 5 lecturas de debate (doc 04 §4.2)
  debateReadsCount30d: number;
  sundayAuditSummaryEs?: string;
}

// ---------------------------------------------------------------------------
// 5. PAYLOAD RAÍZ DE LA EDICIÓN COMPLETA
// ---------------------------------------------------------------------------

export interface EditionMasterPayload {
  editionId: string;
  editionDate: string;             // 'YYYY-MM-DD'
  lastPulseHourLima: string;       // '06:45 AM' o '01:00 PM'
  limaWeather: { tempC: number; conditionText: string; uvIndex: number };
  elasticityMode: ElasticityMode;
  markets: MarketsSnapshot;
  kioskCovers: Array<{
    outletName: string;
    country: string;
    coverImageUrl: string;
    mainHeadline: string;
  }>;
  dailyAgendaLima: Array<{
    timeLima: string;
    category: 'ECONOMIA' | 'POLITICA' | 'DEPORTES';
    eventTitle: string;
    expectedImpactNote: string;
  }>;
  dossiers: DossierSemaform[];
  sportsHub: {
    alianzaLimaBanner: MatchScoreItem;
    liga1TopTable: Array<{ pos: number; team: string; logo: string; pts: number; gd: string }>;
    matches: MatchScoreItem[];
    f1AndUfc: MotorsportAndCombatWidget;
  };
  cultureLima: LimaCultureEvent[];
  userProfile: UserCognitiveProfile;
}
