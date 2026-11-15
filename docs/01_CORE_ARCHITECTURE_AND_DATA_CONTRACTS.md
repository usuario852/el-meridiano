# 01 — ARQUITECTURA CENTRAL, REGLAS DE NEGOCIO Y CONTRATOS DE DATOS
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Fuente Única de Verdad (Single Source of Truth) para Tipos de Datos (`TypeScript`), Reglas de Elasticidad Editorial y Esquema Relacional/JSONB (`Supabase PostgreSQL 16`).
**Compatibilidad obligatoria:** Tanto los prototipos visuales en *Claude Chat* como el código de producción en *Claude Code* deben importar y respetar estrictamente las interfaces aquí definidas. Prohibido inventar estructuras paralelas o simplificar campos.

---

## 1. DEFINICIÓN ARQUITECTÓNICA Y OPERATIVA DEL SISTEMA

### 1.1 Naturaleza del Producto
**El Meridiano** es una plataforma de inteligencia periodística, financiera, política, deportiva y cultural automatizada, diseñada para un único lector principal en Lima, Perú (`America/Lima`, UTC-5), con acceso multi-dispositivo (lectura rápida a las 06:45 AM en celular y análisis profundo durante el día en computadora).

### 1.2 Arquitectura de Actualización de "Dos Velocidades"
Para garantizar profundidad analítica extrema sin exceder los **2,000 minutos gratuitos/mes de GitHub Actions** ni el presupuesto estricto de **<$3.00 USD/mes en OpenAI (`gpt-4.1-nano` / serie 6 mini/nano)**:

| Motor | Horario (Lima UTC-5) | Duración Máx. | Responsabilidad Técnica Exacta |
| :--- | :--- | :--- | :--- |
| **Velocidad 1: Gran Edición Maestra (`MASTER_0645`)** | Inicia **06:15 AM**.<br>Publica **06:45 AM**.<br>(Lunes a Domingo) | 18 – 25 min | 1. Ingesta de 25+ medios verificados (RSS + HTML + `r.jina.ai` + Guardian API).<br>2. Captura de portadas impresas reales (*Kiosko.net*) con Playwright.<br>3. Extracción financiera completa: BCRP, FRED, Yahoo Finance + Finnhub (4 Grandes Bancos Peruanos en NYSE y BVL), tasas SBS, Hechos de Importancia SMV, commodities y cripto (`BTC`, `ETH`).<br>4. Extracción deportiva (ESPN API, OpenF1, PandaScore LoL/CS2), videos (YouTube Data API v3) y cultural en Lima (TMDB, Teleticket, Joinnus, MALI).<br>5. Clustereo matemático previo en Node.js (Jaccard/Coseno) y síntesis paralela en lotes de 5 en OpenAI bajo estructura **Semaform + Steelman + Bilingüe `[ES ⇄ EN]`**.<br>6. Auditoría E2E en Playwright y disparo de Webhook ISR a Vercel. |
| **Velocidad 2: Pulso Delta Intradía (`DELTA_2H`)** | **09:00, 11:00, 13:00, 15:00, 17:00, 19:00, 21:00** | 40 – 55 seg | 1. Refresco en vivo ($0.00 costo IA) de precios bursátiles (BVL/NYSE), tipo de cambio BCRP, commodities, cripto y marcadores deportivos.<br>2. Escaneo diferencial de RSS de última hora: calcula `semantic_hash`.<br>3. **Solo si detecta un hecho 100% nuevo de alta magnitud o un cambio crítico en un dossier existente**, invoca a OpenAI para insertar/actualizar de 1 a 3 dossiers con la etiqueta `[ACTUALIZACIÓN HH:MM — QUÉ CAMBIÓ HOY]`. |

---

## 2. LEYES MATEMÁTICAS DE ELASTICIDAD EDITORIAL Y PORTADA

La distribución de la página nunca es estática ni ciega; responde a un motor determinista gobernado por el día de la semana y la magnitud de los eventos:

### 2.1 Distribución Geográfica Invariante
* **50% Perú (`PERU` / `AMBOS`)** — Economía nacional, BCRP, MEF, SBS, SMV, los 4 grandes bancos, Congreso, Ejecutivo, judicial, regiones, Liga 1 / Alianza Lima y agenda cultural de Lima.
* **50% Mundo (`MUNDO` / `AMBOS`)** — Wall Street, FED, BCE, China, EE. UU., Unión Europea, Latinoamérica, Medio Oriente, ligas europeas, Champions, Libertadores, NBA, F1, UFC, Tenis, Esports y cine/música global.
* *(Nota: La Tecnología e Inteligencia Artificial no es una sección aislada; se integra transversalmente dentro de Economía/Finanzas o dentro de Política/Geopolítica según su naturaleza).*

### 2.2 Modos de Elasticidad de Titulares (`ElasticityMode`)

1. **`STANDARD_WEEKDAY` (Lunes a Viernes — Condición Normal):**
   * **50% Economía, Finanzas, Mercados y Empresas.**
   * **40% Política Nacional, Geopolítica Internacional y Sociedad.**
   * **10% Deportes, Esports, Cine, Música, Moda y Cultura en Lima.**
2. **`WEEKEND_EDITION` (Sábados y Domingos 06:45 AM):**
   * La actividad bursátil y congresal se reduce al mínimo; el periódico rota automáticamente el peso de sus titulares de portada:
   * **50% Deportes y Esports** (Previa/resultados de Alianza Lima, Liga 1, ligas europeas, GP de Fórmula 1 del domingo, cartelera estelar de UFC del sábado, NBA, Tenis, Worlds/MSI de LoL).
   * **30% Cultura, Cine en Cartelera, Conciertos en Lima y Lecturas de Fondo.**
   * **20% Geopolítica, Política y Resumen Semanal de Mercados + La Auditoría Dominical del Algoritmo del Lector.**
3. **`MEGA_DOSSIER_OVERRIDE` (Modo Cobertura Especial / Evento Histórico):**
   * **Condición de Disparo:** Se activa automáticamente cualquier día si ocurre un evento con `importance_score >= 94` y más de 6 fuentes convergentes (ej. *Final o partido decisivo de Alianza Lima / Selección / Champions / Libertadores*, *Vacancia presidencial / Disolución o crisis grave en el Congreso*, *Movimiento brusco >2.5% en S&P 500 o Dólar BCRP*, o *Conflicto bélico / Elección global*).
   * **Efecto en UI:** El tema dominante puede tomar hasta el **50%+ de la jerarquía superior** desplegando un **Centro de Mando con Pestañas Internas** (`[1. Hechos Minuto a Minuto]`, `[2. Reacción de Mercados/Bancos]`, `[3. Voces y Citas]`, `[4. Contexto Histórico]`), agrupando todos los artículos del evento en un solo Megadossier para no inundar ni repetir tarjetas en el resto de la página.

---

## 3. GOBERNANZA DE FUENTES Y FILTRO DE CALIDAD

### 3.1 Fuentes Oficiales Autorizadas (Whitelist)
* **Eje Principal (Prioridad #1):** `Bloomberg Línea` (ediciones Perú, LatAm y Mercados).
* **Prensa Económica y General de Perú:** `Gestión`, `El Comercio`, `Semana Económica`, `La República`, `Caretas`, `RPP Noticias`, `OjoPúblico`, `IDL-Reporteros`, `Rumbo Minero`, `Energiminas`.
* **Prensa Global y Regional de Prestigio:** `The Economist`, `The Guardian`, `El País`, `Bloomberg`, `Reuters`, `Financial Times`, `Wall Street Journal`, `CNBC`, `Diario Financiero (Chile)`, `El Economista / El Financiero (México)`, `Valor Econômico (Brasil)`, `Portafolio (Colombia)`, `La Nación / Ámbito (Argentina)`.
* **Tecnología y Ciencia Aplicada:** `TechCrunch`, `The Verge`, `Wired`, `Ars Technica`, `MIT Technology Review`, `Xataka`.
* **Deportes, Esports y Cultura:** `ESPN`, `OpenF1`, `Ovación`, `Líbero`, `Depor`, `Marca`, `As`, `Dot Esports`, `Sheep Esports`, `PandaScore`, `Variety`, `Rolling Stone`, `Pitchfork`, `Vogue`, `GQ`, `TMDB`, `Teleticket`, `Joinnus`, `MALI`, `Gran Teatro Nacional`.

### 3.2 Lista Negra Estricta (Hard Blacklist)
El motor de ingesta debe rechazar por dominio cualquier URL proveniente de:
`infobae.com`, `trome.pe`, `ojo.pe`, `panamericana.pe`, `latina.pe`, `atv.pe`, `americatv.com.pe`, `elpopular.pe`, `extra.com.pe`.

---

## 4. CONTRATOS DE TIPOS TYPESCRIPT (`src/types/meridiano.ts`)

Todo componente en **Claude Chat** y todo script en **Claude Code** debe utilizar exactamente estas definiciones de tipos:

```typescript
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
  originalLanguage: 'ES' | 'EN';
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
}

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
```

---

## 5. ESQUEMA SQL DE PRODUCCIÓN PARA SUPABASE (`supabase/schema.sql`)

En **Claude Code**, este script debe aplicarse de forma íntegra en el proyecto de Supabase:

> **[ERRATA v1.1] Identidad por PIN:** un PIN de 4 dígitos tiene solo 10.000 combinaciones, así que un hash SHA simple se revierte al instante. `user_pin_hash = HMAC-SHA256(pin, PIN_HASH_SECRET)`, calculado **solo en el servidor**. `/api/*` valida el PIN contra `ADMIN_PERSONAL_PIN`, emite una cookie `httpOnly; Secure; SameSite=Lax` firmada y limita a 5 intentos por IP cada 15 min.

```sql
-- Habilitar extensión para UUIDs y búsqueda vectorial/texto
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. TABLA DE EDICIONES DIARIAS Y PULSOS CADA 2 HORAS
CREATE TABLE IF NOT EXISTS editions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_date DATE UNIQUE NOT NULL,
  last_pulse_hour_lima TEXT NOT NULL DEFAULT '06:45',
  lima_weather JSONB NOT NULL DEFAULT '{"tempC": 19, "conditionText": "Cielo cubierto", "uvIndex": 6}',
  is_weekend BOOLEAN NOT NULL DEFAULT FALSE,
  elasticity_mode TEXT NOT NULL DEFAULT 'STANDARD_WEEKDAY',
  markets_snapshot JSONB NOT NULL,
  kiosk_covers JSONB NOT NULL DEFAULT '[]',
  daily_agenda JSONB NOT NULL DEFAULT '[]',
  sports_hub JSONB NOT NULL DEFAULT '{}',
  culture_lima JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. TABLA DE DOSSIERS PERIODÍSTICOS (DEDUPLICADOS Y MULTI-FUENTE)
CREATE TABLE IF NOT EXISTS dossiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id UUID NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  edition_date DATE NOT NULL,
  pulse_hour TEXT NOT NULL DEFAULT '06:45',
  semantic_hash TEXT NOT NULL,
  is_intraday_update BOOLEAN NOT NULL DEFAULT FALSE,
  what_changed_today_banner TEXT,
  information_density_score INTEGER NOT NULL DEFAULT 8 CHECK (information_density_score BETWEEN 1 AND 10),
  category TEXT NOT NULL CHECK (category IN ('ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA')),
  geography TEXT NOT NULL CHECK (geography IN ('PERU', 'MUNDO', 'AMBOS')),
  objective_magnitude_score INTEGER NOT NULL CHECK (objective_magnitude_score BETWEEN 1 AND 100),
  is_lead_story BOOLEAN NOT NULL DEFAULT FALSE,
  is_mega_dossier_crisis BOOLEAN NOT NULL DEFAULT FALSE,
  macro_thread_slug TEXT,
  headline_es TEXT NOT NULL,
  headline_original_en TEXT,
  headline_format TEXT NOT NULL DEFAULT 'DATA_DRIVEN',
  deck_summary_es TEXT NOT NULL,
  verified_facts_paragraphs_es JSONB NOT NULL DEFAULT '[]',
  verified_facts_paragraphs_en JSONB,
  inline_tickers JSONB NOT NULL DEFAULT '[]',
  key_figures_grid JSONB NOT NULL DEFAULT '[]',
  quotes JSONB NOT NULL DEFAULT '[]',
  source_matrix JSONB NOT NULL DEFAULT '[]',
  counterweight_type TEXT NOT NULL DEFAULT 'STEELMAN_DEBATE',
  steelman_debate JSONB,
  historical_precedent JSONB,
  congressional_vote JSONB,
  media_asset JSONB NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TABLA DE EVENTOS CAUSA-EFECTO EN GRÁFICOS FINANCIEROS
CREATE TABLE IF NOT EXISTS market_price_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticker TEXT NOT NULL,
  event_date DATE NOT NULL,
  price NUMERIC NOT NULL,
  change_percent NUMERIC NOT NULL,
  caused_by_dossier_id UUID REFERENCES dossiers(id) ON DELETE SET NULL,
  headline_short TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. TABLA DE MACRO-HILOS VIVOS (HISTORIA ACUMULADA DE MESES)
CREATE TABLE IF NOT EXISTS macro_threads (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  accumulated_timeline JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO macro_threads (slug, title, description) VALUES
  ('banca-bcrp', 'Banca Peruana, BCRP y Tasas', 'Seguimiento permanente a BCP, BBVA, Interbank, Scotiabank, política monetaria, SBS, SMV y tipo de cambio.'),
  ('politica-congreso', 'Pulso Político y Congreso Perú', 'Leyes del Congreso, MEF, Ejecutivo, Poder Judicial y gobernabilidad nacional.'),
  ('geopolitica-ia-mercados', 'Geopolítica, IA y Mercados Globales', 'Reserva Federal, tensión EE. UU.-China, carrera de semiconductores/IA, Cobre y Oro.'),
  ('alianza-deportes-elite', 'Alianza Lima, Liga 1 y Élite Deportiva', 'Campaña anual de Alianza Lima, Champions League, Libertadores, F1, UFC, NBA, Tenis y Esports.')
ON CONFLICT (slug) DO NOTHING;

-- 5. TABLA DE HEMEROTECA DE VOCEROS (DETECTOR DE CONTRADICCIONES)
CREATE TABLE IF NOT EXISTS speaker_hemeroteca (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  speaker_name TEXT NOT NULL,
  speaker_role TEXT NOT NULL,
  quote_es TEXT NOT NULL,
  topic_tags TEXT[] NOT NULL DEFAULT '{}',
  quoted_date DATE NOT NULL,
  source_outlet TEXT NOT NULL,
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TABLA DE TELEMETRÍA Y ALGORITMO DE DOBLE EJE DEL LECTOR
CREATE TABLE IF NOT EXISTS user_telemetry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_pin_hash TEXT NOT NULL,
  -- [ERRATA v1.1] SET NULL (antes CASCADE): purgar dossiers antiguos NO debe borrar el historial del lector.
  dossier_id UUID REFERENCES dossiers(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL DEFAULT 'OPEN' CHECK (event_type IN ('OPEN', 'IMPRESSION_NO_CLICK', 'VOTE')),
  category TEXT NOT NULL,
  geography TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  headline_format TEXT NOT NULL,
  time_to_click_ms INTEGER,  -- NULL en IMPRESSION_NO_CLICK y VOTE
  active_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_dwell_seconds <= 180),
  -- [ERRATA v1.1] Reemplaza 'ideological_axis_read JSONB' (no estaba definido): señales explícitas del Eje 2.
  counterweight_type TEXT,                        -- 'STEELMAN_DEBATE' | 'OFFICIAL_FACT_CHECK_ONLY'
  ideological_axis_tag TEXT,                      -- copia de steelman_debate.ideologicalAxisTag
  thesis_a_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (thesis_a_dwell_seconds <= 180),
  thesis_b_dwell_seconds INTEGER NOT NULL DEFAULT 0 CHECK (thesis_b_dwell_seconds <= 180),
  distinct_outlets_opened INTEGER NOT NULL DEFAULT 0,
  temporal_horizon NUMERIC,                       -- copia de dossiers.temporalHorizon
  opened_both_perspectives BOOLEAN NOT NULL DEFAULT FALSE,
  toggled_translation BOOLEAN NOT NULL DEFAULT FALSE,
  explicit_vote INTEGER NOT NULL DEFAULT 0 CHECK (explicit_vote IN (-1, 0, 1)),
  device_type TEXT NOT NULL DEFAULT 'desktop',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. TABLA DE CALIBRACIÓN Y PERFIL CONSOLIDADO DEL LECTOR
CREATE TABLE IF NOT EXISTS user_cognitive_state (
  user_pin_hash TEXT PRIMARY KEY,
  is_day_one_calibrated BOOLEAN NOT NULL DEFAULT FALSE,
  topic_weights JSONB NOT NULL DEFAULT '{}',
  ideological_coordinates JSONB NOT NULL DEFAULT '{"marketVsState": 0, "institutionalVsDisruptive": 0, "atlanticVsMultipolar": 0, "shortTermVsStructural": 0}',
  epistemic_rigour_score NUMERIC,                 -- [ERRATA v1.1] NULL hasta 5 lecturas de debate (antes DEFAULT 100)
  format_weights JSONB NOT NULL DEFAULT '{"DATA_DRIVEN": 0.34, "CONFLICT_DRIVEN": 0.33, "STRATEGIC_ACTOR": 0.33}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ÍNDICES DE ALTO RENDIMIENTO (<5ms)
CREATE INDEX IF NOT EXISTS idx_dossiers_edition_score ON dossiers(edition_date DESC, objective_magnitude_score DESC);
CREATE INDEX IF NOT EXISTS idx_dossiers_semantic_hash ON dossiers(semantic_hash);
CREATE INDEX IF NOT EXISTS idx_dossiers_tags_gin ON dossiers USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_speaker_name ON speaker_hemeroteca(speaker_name);
CREATE INDEX IF NOT EXISTS idx_telemetry_user_date ON user_telemetry(user_pin_hash, created_at DESC);

-- [ERRATA v1.1] COLUMNA FALTANTE EN dossiers
ALTER TABLE dossiers ADD COLUMN IF NOT EXISTS temporal_horizon NUMERIC NOT NULL DEFAULT 0
  CHECK (temporal_horizon BETWEEN -1 AND 1);

-- [ERRATA v1.1] SEGURIDAD: ROW LEVEL SECURITY
-- La anon key viaja al navegador. Sin RLS, cualquiera podría leer o escribir la telemetría y el perfil.
-- Lectura pública solo del contenido editorial; telemetría y perfil únicamente vía service role
-- desde /api/telemetry y los scripts (el service role ignora RLS).
ALTER TABLE editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE dossiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_price_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE macro_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE speaker_hemeroteca ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_cognitive_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_editions ON editions;
CREATE POLICY public_read_editions ON editions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_dossiers ON dossiers;
CREATE POLICY public_read_dossiers ON dossiers FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_price_events ON market_price_events;
CREATE POLICY public_read_price_events ON market_price_events FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS public_read_threads ON macro_threads;
CREATE POLICY public_read_threads ON macro_threads FOR SELECT TO anon, authenticated USING (true);
-- speaker_hemeroteca, user_telemetry y user_cognitive_state: SIN políticas para anon (acceso denegado por defecto).
```