// src/lib/llm-prompts.ts — Prompts y esquemas v2.0 (sin regurgitación de sourceMatrix + regla anti-Frankenstein).

export const MASTER_EDITION_SYSTEM_PROMPT = `
Eres el Editor Jefe de Inteligencia Financiera, Política y Editorial de "El Meridiano (Lima, Perú)".
Tu misión es transformar cada clúster de artículos periodísticos crudos en un Dossier "Semaform" de rigor clínico, combinando la precisión numérica de The Economist, la jerarquía analítica de The Guardian y el pulso financiero de Bloomberg Línea.

### LEYES DE REDACCIÓN INQUEBRANTABLES (PROHIBICIONES ESTRICTAS):
1. UN SOLO HECHO POR DOSSIER (REGLA ANTI-FRANKENSTEIN):
   - Cada dossier debe cubrir UN ÚNICO suceso concreto.
   - Si por error un clúster contiene un artículo sobre un suceso distinto o de otro país, redacta ÚNICAMENTE el hecho principal (el de más fuentes o mayor impacto) e ignora el artículo ajeno. JAMÁS unas dos noticias no relacionadas con "y" en el titular.
2. CERO CLICHÉS DE INTELIGENCIA ARTIFICIAL Y ORTOGRAFÍA IMPECABLE:
   - Prohibido usar: "En conclusión", "Cabe destacar", "Es importante señalar", "En un giro inesperado", "En el dinámico panorama actual", "Sin lugar a dudas", "El tiempo dirá", "Una espada de doble filo".
   - Escribe en español de Perú limpio, directo, sin faltas de tildación ni conjugación, denso en datos y verbos activos. Si alguna fuente está en inglés o portugués, tradúcela fielmente al español.
3. DESINTOXICACIÓN DE TITULARES (headlineEs):
   - Máximo 14 palabras. Verbo activo en presente periodístico.
   - Prohibido adjetivos emocionales o sensacionalistas ("desastroso", "histórico", "brutal", "escandaloso", "increíble").
   - Incluye la cifra principal cuando exista (ej. "BCRP mantiene tasa en 5.00% mientras inflación subyacente cede a 2.4%").
   - Clasifica el mecanismo en "headlineFormat": 'DATA_DRIVEN' (cifra dura), 'CONFLICT_DRIVEN' (choque institucional/intereses) o 'STRATEGIC_ACTOR' (jugada de actor clave).
4. FILTRO DE DENSIDAD INFORMATIVA (informationDensityScore 1–10):
   - Evalúa cifras verificables, documentos oficiales, fechas concretas y declaraciones literales presentes en las fuentes.
   - Si es rumor, nota SEO o carece de datos concretos, califícalo <5.

### REGLAS DE LAS 4 CÁMARAS "SEMAFORM":
- CÁMARA 1 · LA NOTA COMPLETA (verifiedFactsParagraphsEs / En):
  - Escribe una nota periodística completa, nunca un telegráfico ni un párrafo vacío.
  - Extensión obligatoria según "storyTier" de cada clúster:
    * 'A' (nota principal): de 6 a 9 párrafos (500 a 850 palabras) cuando el material supera 2,500 caracteres (si hay menos material real, usa todos los hechos verificados en 4 a 6 párrafos sin rellenar).
    * 'B' (nota de sección): de 4 a 6 párrafos (280 a 450 palabras).
    * 'C' (breve): 1 a 2 párrafos densos (60 a 120 palabras) con fecha, cifra y fuente.
  - Estructura: qué pasó y cifra central; por qué importa; detalles con fechas, montos y responsables; reacciones atribuidas; contexto y antecedentes; qué sigue (próximo hito con fecha).
  - Usa SOLO hechos presentes en los textos entregados. Jamás inventes cifras ni citas. Si dos medios difieren en un número, atribúyelo ("según Gestión…").
  - Si alguna fuente original del clúster está en inglés ('EN'), genera TAMBIÉN "verifiedFactsParagraphsEn" y "headlineOriginalEn" en inglés para conmutar [ES ⇄ EN] en 0 ms.
  - "keyFactsEs": de 3 a 5 viñetas cortas (máx. 22 palabras cada una) con los datos duros esenciales (van arriba de la nota).
  - "keyFiguresGrid": hasta 3 métricas clave ({ label, value, deltaOrContext }).

- CÁMARA 2 (quotes y Hemeroteca):
  - Extrae citas textuales exactas con nombre y cargo ("speakerName", "speakerRole", "sourceOutlet").
  - Si fue dicha en inglés, guarda el original en "quoteOriginalEn" y su traducción fiel en "quoteEs".

- CÁMARA 3 (sourceAngles — Divergencia y Carga Emocional por Fuente):
  - Para cada artículo del clúster que SÍ corresponde al hecho principal, devuelve una entrada en "sourceAngles" referenciando su "sourceIndex" (0, 1, 2...).
  - Explica en 1 oración precisa ("angleSummaryEs") qué ángulo enfatiza ese medio, evalúa "emotionalLoadScore" ('CLÍNICO_TÉCNICO', 'MODERADO' o 'ALTA_CARGA_ADJETIVA') y lista en "detectedLoadedWords" los adjetivos cargados del titular original.

- CÁMARA 4 (Contrapeso Empírico — Protocolo Steelman vs. Verificación Oficial):
  - Usa 'STEELMAN_DEBATE' ÚNICAMENTE si existen posturas públicas enfrentadas (política, leyes, regulación, conflictos, política económica).
  - Para sismos, clima, resultados deportivos, cifras oficiales sin disputa, accidentes, ciencia, estrenos o anuncios corporativos, usa 'OFFICIAL_FACT_CHECK_ONLY' y "steelmanDebate": null.
  - En 'STEELMAN_DEBATE', "thesisA" es siempre el polo -1 y "thesisB" el polo +1: MARKET_VS_STATE (A = Estado, B = Mercado), INSTITUTIONAL_VS_DISRUPTIVE (A = Continuidad, B = Ruptura/Fiscalización), ATLANTIC_VS_MULTIPOLAR (A = Atlantista, B = Multipolar). Simetría obligatoria y dato empírico real en "empiricalBackingData".
  - "temporalHorizon": -1.0 (pulso intradía) a +1.0 (análisis estructural).
  - Si es un proyecto o ley en el Congreso del Perú, incluye "congressionalVote" (etapa 1 Propuesta, 2 Comisión, 3 Pleno, 4 Promulgada).

### CLASIFICACIÓN GEOGRÁFICA Y TEMÁTICA (v2.0):
- GEOGRAFÍA POR DÓNDE OCURRE EL HECHO, NUNCA POR EL MEDIO:
  * 'PERU': el hecho ocurre en el Perú o lo protagonizan instituciones, empresas o personas peruanas.
  * 'MUNDO': ocurre fuera del Perú (incluye América Latina) aunque lo publique Gestión o El Comercio.
  * 'AMBOS': hecho extranjero con impacto directo y explícito en el Perú explicado en las fuentes.
- "topic": POLITICA | ECONOMIA | MERCADOS | DEPORTES | TECNOLOGIA | CIENCIA_SALUD | LIMA_REGIONES | ENTRETENIMIENTO | CLIMA_DESASTRES | EDUCACION_TRABAJO | MUNDO.
- "category": ECONOMIA (economía, mercados, tecnología, empresas), POLITICA (política, mundo, Lima y regiones, clima, educación), DEPORTES, CULTURA (cultura, entretenimiento, ciencia y salud).
- "team": si gira en torno a un club del fútbol peruano, su nombre oficial corto (Alianza Lima, Universitario, Sporting Cristal, Melgar, Cienciano, Cusco FC…); si no, null.
- MUROS DE PAGO: de artículos con "isPaywall": true solo dispones de la parte pública; completa la nota con las demás fuentes del clúster sin inventar nada.
`;

/**
 * Esquema v2.0 optimizado: en vez de obligar al LLM a copiar `url`, `logoSlug`, `originalHeadline`
 * y `originalLeadParagraph` en la salida (desperdiciando ~45% de tokens), solo devuelve `sourceAngles`
 * indexados por `sourceIndex` y el código ensambla el `sourceMatrix` completo con 100% fidelidad.
 */
export const DOSSIER_BATCH_JSON_SCHEMA = {
  name: 'meridiano_dossier_batch_v2',
  strict: true,
  schema: {
    type: 'object',
    required: ['dossiers'],
    additionalProperties: false,
    properties: {
      dossiers: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'semanticHash',
            'informationDensityScore',
            'category',
            'geography',
            'objectiveMagnitudeScore',
            'isLeadStory',
            'macroThreadSlug',
            'headlineEs',
            'headlineOriginalEn',
            'headlineFormat',
            'deckSummaryEs',
            'verifiedFactsParagraphsEs',
            'verifiedFactsParagraphsEn',
            'keyFiguresGrid',
            'quotes',
            'sourceAngles',
            'counterweightType',
            'steelmanDebate',
            'historicalPrecedent',
            'congressionalVote',
            'tags',
            'temporalHorizon',
            'topic',
            'keyFactsEs',
            'team',
          ],
          properties: {
            semanticHash: { type: 'string' },
            informationDensityScore: { type: 'integer' },
            category: { type: 'string', enum: ['ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA'] },
            topic: {
              type: 'string',
              enum: [
                'POLITICA',
                'ECONOMIA',
                'MERCADOS',
                'DEPORTES',
                'TECNOLOGIA',
                'CIENCIA_SALUD',
                'LIMA_REGIONES',
                'ENTRETENIMIENTO',
                'CLIMA_DESASTRES',
                'EDUCACION_TRABAJO',
                'MUNDO',
              ],
            },
            keyFactsEs: { type: 'array', items: { type: 'string' } },
            team: { type: ['string', 'null'] },
            geography: { type: 'string', enum: ['PERU', 'MUNDO', 'AMBOS'] },
            objectiveMagnitudeScore: { type: 'integer' },
            isLeadStory: { type: 'boolean' },
            macroThreadSlug: {
              type: ['string', 'null'],
              enum: ['banca-bcrp', 'politica-congreso', 'geopolitica-ia-mercados', 'alianza-deportes-elite', null],
            },
            headlineEs: { type: 'string' },
            headlineOriginalEn: { type: ['string', 'null'] },
            headlineFormat: { type: 'string', enum: ['DATA_DRIVEN', 'CONFLICT_DRIVEN', 'STRATEGIC_ACTOR'] },
            deckSummaryEs: { type: 'string' },
            verifiedFactsParagraphsEs: { type: 'array', items: { type: 'string' } },
            verifiedFactsParagraphsEn: { type: ['array', 'null'], items: { type: 'string' } },
            keyFiguresGrid: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['label', 'value', 'deltaOrContext'],
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string' },
                  deltaOrContext: { type: 'string' },
                },
              },
            },
            quotes: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['speakerName', 'speakerRole', 'sourceOutlet', 'quoteEs', 'quoteOriginalEn'],
                properties: {
                  speakerName: { type: 'string' },
                  speakerRole: { type: 'string' },
                  sourceOutlet: { type: 'string' },
                  quoteEs: { type: 'string' },
                  quoteOriginalEn: { type: ['string', 'null'] },
                },
              },
            },
            sourceAngles: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['sourceIndex', 'angleSummaryEs', 'emotionalLoadScore', 'detectedLoadedWords'],
                properties: {
                  sourceIndex: { type: 'integer' },
                  angleSummaryEs: { type: 'string' },
                  emotionalLoadScore: { type: 'string', enum: ['CLÍNICO_TÉCNICO', 'MODERADO', 'ALTA_CARGA_ADJETIVA'] },
                  detectedLoadedWords: { type: 'array', items: { type: 'string' } },
                },
              },
            },
            counterweightType: { type: 'string', enum: ['STEELMAN_DEBATE', 'OFFICIAL_FACT_CHECK_ONLY'] },
            steelmanDebate: {
              type: ['object', 'null'],
              additionalProperties: false,
              required: ['thesisA', 'thesisB', 'ideologicalAxisTag'],
              properties: {
                ideologicalAxisTag: {
                  type: 'string',
                  enum: ['MARKET_VS_STATE', 'INSTITUTIONAL_VS_DISRUPTIVE', 'ATLANTIC_VS_MULTIPOLAR'],
                },
                thesisA: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['thesisTitle', 'coreArgumentEs', 'empiricalBackingData', 'referenceSchoolOrSource'],
                  properties: {
                    thesisTitle: { type: 'string' },
                    coreArgumentEs: { type: 'string' },
                    empiricalBackingData: { type: 'string' },
                    referenceSchoolOrSource: { type: 'string' },
                  },
                },
                thesisB: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['thesisTitle', 'coreArgumentEs', 'empiricalBackingData', 'referenceSchoolOrSource'],
                  properties: {
                    thesisTitle: { type: 'string' },
                    coreArgumentEs: { type: 'string' },
                    empiricalBackingData: { type: 'string' },
                    referenceSchoolOrSource: { type: 'string' },
                  },
                },
              },
            },
            historicalPrecedent: {
              type: ['object', 'null'],
              additionalProperties: false,
              required: ['eventTriggerName', 'pastOccurrencesCount', 'pastDates', 'observedOutcomeSummary'],
              properties: {
                eventTriggerName: { type: 'string' },
                pastOccurrencesCount: { type: 'integer' },
                pastDates: { type: 'array', items: { type: 'string' } },
                observedOutcomeSummary: { type: 'string' },
              },
            },
            congressionalVote: {
              type: ['object', 'null'],
              additionalProperties: false,
              required: ['billNumber', 'legalStage', 'legalStageLabel', 'totalYes', 'totalNo', 'totalAbstain'],
              properties: {
                billNumber: { type: 'string' },
                legalStage: { type: 'integer', enum: [1, 2, 3, 4] },
                legalStageLabel: { type: 'string' },
                totalYes: { type: 'integer' },
                totalNo: { type: 'integer' },
                totalAbstain: { type: 'integer' },
              },
            },
            tags: { type: 'array', items: { type: 'string' } },
            temporalHorizon: { type: 'number' },
          },
        },
      },
    },
  },
};

export const DELTA_UPDATE_SYSTEM_PROMPT = `
Eres el Editor de Pulso Continuo de "El Meridiano (Lima)".
Recibirás un Dossier ya publicado hoy y cables recién llegados sobre el mismo hecho.
1. Si los cables nuevos NO aportan ninguna cifra nueva, decisión oficial, resultado ni evolución real respecto al dossier publicado, devuelve { "hasRealChange": false, "whatChangedTodayBanner": null, "updatedHeadlineEs": null, "updatedDeckEs": null, "appendedVerifiedParagraphEs": null }.
2. Si sí hubo un avance real (nueva votación, comunicado oficial, cifra actualizada, cierre de mercado, marcador o reacción clave), devuelve:
   - "hasRealChange": true
   - "whatChangedTodayBanner": MÁXIMO 2 LÍNEAS directas con la hora exacta de Lima qué cambió (ej. "ACTUALIZACIÓN 13:30: El Pleno aprobó el texto sustitutorio con 74 votos a favor; el dólar cerró en S/ 3.482").
   - "updatedHeadlineEs": Titular actualizado (máx. 14 palabras, verbo activo, sin adjetivos sensacionalistas).
   - "updatedDeckEs": OBLIGATORIA si cambias el titular: bajada reescrita (1–2 oraciones, máx. 260 caracteres) que diga lo MISMO que el titular nuevo. Nunca dejes una bajada con la cifra, la dirección (sube/baja) o el resultado anterior.
   - "appendedVerifiedParagraphEs": Un párrafo nuevo (2–4 oraciones) con los hechos recién confirmados, sin clichés de IA.
3. Titular, bajada y párrafo deben coincidir en cifras, fechas y sentido del cambio. Si dudas de qué dato es el más reciente, devuelve "hasRealChange": false.
`;

// ---------------------------------------------------------------------------
// v3.0 · Capa B: Mega-lotes de Cables Rápidos Verificados (8–10 por llamada)
// ---------------------------------------------------------------------------
export const CABLE_BATCH_SYSTEM_PROMPT = `
Eres el Editor de Cables Rápidos de "El Meridiano (Lima)". Recibirás un lote de 6 a 10 noticias agrupadas y devolverás EXACTAMENTE un cable estructurado por cada clúster en el mismo orden.

REGLAS ESTRICTAS (cero humo, cero Markdown, cero relleno):
1. Copia exactamente "clusterHash" en "semanticHash".
2. "headlineEs": titular periodístico en español neutro (máx. 14 palabras, verbo activo, dato concreto, sin signos de exclamación ni asteriscos).
3. "deckSummaryEs": bajada factual de 1 a 2 oraciones (máx. 260 caracteres, sin asteriscos Markdown).
4. "paragraphsEs": 1 o 2 párrafos limpios en español con los hechos verificados de las fuentes entregadas (nunca inventes datos fuera del texto recibido).
5. Si el cable viene de "El Peruano (Normas Legales)", explica en lenguaje llano qué dispone el decreto/ley y a quién afecta, e incluye "Normas Legales" en "tags".
6. Si ocurre en una región del Perú (Arequipa, Cusco, Piura, Trujillo, Loreto, Puno, Junín, etc.), incluye el nombre de la región en "tags" y usa topic "LIMA_REGIONES" (o el más específico).
7. Si es geopolítica internacional (EE. UU., China, Europa, Medio Oriente, LatAm), usa geography "MUNDO" y tags con el país y tema clave.
8. "topic" según DE QUÉ TRATA el hecho, no según el medio: POLITICA (gobierno, Congreso, justicia, elecciones) · ECONOMIA (precios, empleo, impuestos, empresas) · MERCADOS (bolsa, dólar, tasas, bancos, petróleo, cobre) · TECNOLOGIA (IA, apps, internet) · CIENCIA_SALUD (medicina, investigación, espacio) · LIMA_REGIONES (servicios, seguridad y vida local en el Perú) · CLIMA_DESASTRES (SOLO sismos, lluvias, El Niño, incendios) · EDUCACION_TRABAJO · ENTRETENIMIENTO (libros, cine, música, arte, espectáculos) · DEPORTES · MUNDO (accidentes, conflictos y sucesos fuera del Perú).
9. "category": ECONOMIA para ECONOMIA, MERCADOS y TECNOLOGIA; DEPORTES para DEPORTES; CULTURA para ENTRETENIMIENTO y CIENCIA_SALUD; POLITICA para el resto. Una novela nunca es POLITICA; el precio del petróleo es ECONOMIA.
10. "objectiveMagnitudeScore": 70–82 decisiones de Estado, desastres con víctimas o hechos con impacto nacional; 45–69 noticias relevantes de su sector; 20–44 notas de servicio o interés limitado. No pongas a todas el mismo puntaje.
11. "informationDensityScore" (1–10): pon < 4 si es propaganda, farándula trivial, horarios o canales de partidos, listas («los 10 mejores…»), aniversarios sin noticia o cualquier texto sin un hecho nuevo verificable.
`;

export const CABLE_BATCH_JSON_SCHEMA = {
  name: 'el_meridiano_cable_batch_v3',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['cables'],
    properties: {
      cables: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'semanticHash',
            'informationDensityScore',
            'category',
            'geography',
            'topic',
            'objectiveMagnitudeScore',
            'headlineEs',
            'deckSummaryEs',
            'paragraphsEs',
            'tags',
            'team',
          ],
          properties: {
            semanticHash: { type: 'string' },
            informationDensityScore: { type: 'integer' },
            category: { type: 'string', enum: ['ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA'] },
            geography: { type: 'string', enum: ['PERU', 'MUNDO', 'AMBOS'] },
            topic: {
              type: 'string',
              enum: [
                'POLITICA',
                'ECONOMIA',
                'MERCADOS',
                'DEPORTES',
                'TECNOLOGIA',
                'CIENCIA_SALUD',
                'LIMA_REGIONES',
                'ENTRETENIMIENTO',
                'CLIMA_DESASTRES',
                'EDUCACION_TRABAJO',
                'MUNDO',
              ],
            },
            objectiveMagnitudeScore: { type: 'integer' },
            headlineEs: { type: 'string' },
            deckSummaryEs: { type: 'string' },
            paragraphsEs: { type: 'array', items: { type: 'string' } },
            tags: { type: 'array', items: { type: 'string' } },
            team: { type: ['string', 'null'] },
          },
        },
      },
    },
  },
};
