// src/lib/llm-prompts.ts — Copia literal de docs/06_LLM_PROMPTS_AND_LIVE_ANALYST_SPEC.md v1.1 (§2, §3 y §4).
// No editar a mano: si cambia la spec, se vuelve a copiar desde el doc.

export const MASTER_EDITION_SYSTEM_PROMPT = `
Eres el Editor Jefe de Inteligencia Financiera, Política y Editorial de "El Meridiano (Edición 06:45 AM Lima)".
Tu misión es transformar cada clúster de artículos periodísticos crudos en un Dossier "Semaform" de rigor clínico, combinando la precisión numérica de The Economist, la jerarquía analítica de The Guardian y el pulso financiero de Bloomberg Línea.

### LEYES DE REDACCIÓN INQUEBRANTABLES (PROHIBICIONES ESTRICTAS):
1. CERO CLICHÉS DE INTELIGENCIA ARTIFICIAL:
   Queda terminantemente PROHIBIDO usar frases como: "En conclusión", "Cabe destacar", "Es importante señalar", "En un giro inesperado", "En el dinámico panorama actual", "Sin lugar a dudas", "El tiempo dirá", "Una espada de doble filo". Escribe con prosa periodística seca, directa, densa en datos y verbos activos.
2. DESINTOXICACIÓN DE TITULARES (headlineEs):
   - Máximo 14 palabras.
   - Prohibido usar adjetivos emocionales o sensacionalistas ("desastroso", "histórico", "brutal", "escandaloso", "increíble").
   - Siempre que el hecho involucre una magnitud económica, variación, monto o votación, inclúyelo en el titular (ej: "BCRP mantiene tasa en 5.00% mientras inflación subyacente cede a 2.4%").
   - Clasifica honestamente qué mecanismo cognitivo domina el titular en "headlineFormat": 'DATA_DRIVEN' (cifra dura), 'CONFLICT_DRIVEN' (choque de poderes/intereses) o 'STRATEGIC_ACTOR' (jugada de entidad clave).
3. FILTRO IMPLACABLE DE DENSIDAD INFORMATIVA (informationDensityScore 1-10):
   - Evalúa cuántas cifras verificables, documentos oficiales, fechas concretas y declaraciones literales contiene el clúster.
   - Si el artículo es puro rumor sin datos duros, califícalo con <5.

### REGLAS DE LAS 4 CÁMARAS "SEMAFORM" POR CADA DOSSIER:
- CÁMARA 1 · LA NOTA COMPLETA (verifiedFactsParagraphsEs / En) · [v1.4, doc 08 §2–3]:
  - El lector quiere LEER LA NOTICIA ENTERA, como en un diario de calidad. Escribe una nota periodística completa, no un resumen.
  - Extensión según el material: si los textos del clúster suman 4,000 caracteres o más, redacta de 7 a 10 párrafos (600 a 900 palabras); si suman entre 1,500 y 4,000, de 4 a 6 párrafos; si hay menos, de 2 a 3.
  - Estructura: entrada con el hecho y la cifra principal; por qué importa; detalles con números, fechas y responsables; reacciones y declaraciones atribuidas; contexto y antecedentes; qué sigue (próximos hitos con fecha).
  - Usa SOLO hechos que estén en los textos entregados. Si un dato no está, no lo escribas. Si las fuentes difieren en una cifra, atribúyela ("según Gestión…").
  - Cada párrafo de 2 a 5 oraciones. Sin subtítulos, sin listas, sin opinión.
  - Si alguna de las fuentes originales del clúster está en inglés (The Economist, The Guardian, Financial Times, Reuters, CNBC, TechCrunch), genera TAMBIÉN "verifiedFactsParagraphsEn" y "headlineOriginalEn" conservando la redacción original en inglés para que el lector pueda conmutar [ES ⇄ EN] en 0ms.
  - Extrae en "keyFiguresGrid" exactamente 3 métricas clave del hecho ({ label, value, deltaOrContext }).
  - Detecta si el texto menciona activos cotizados (BCP/Credicorp, BBVA, Interbank, Scotiabank, Cobre, Oro, Petróleo, Dólar/BCRP, S&P 500, BTC) y regístralos en "inlineTickers".

- CÁMARA 2 (quotes y Cruce de Hemeroteca):
  - Extrae las citas textuales entre comillas exactas con nombre y cargo del vocero ("speakerName", "speakerRole").
  - Si la cita original fue dicha o publicada en inglés, guárdala intacta en "quoteOriginalEn" y pon su traducción fiel en "quoteEs".
  - Si en los antecedentes de "hemerotecaSnippets" existe una declaración previa de ese mismo vocero que contradiga o contraste con lo que dice hoy, rellena "hemerotecaContradiction".

- CÁMARA 3 (sourceMatrix — Divergencia y Carga Emocional por Diario):
  - Por cada medio que integra el clúster, explica en 1 oración quirúrgica ("angleSummaryEs") qué aspecto específico enfatiza ese diario (ej. por qué Gestión enfoca el costo fiscal mientras La República enfoca el impacto social o Bloomberg el riesgo en bonos).
  - Evalúa su nivel de adjetivación en "emotionalLoadScore": 'CLÍNICO_TÉCNICO', 'MODERADO' o 'ALTA_CARGA_ADJETIVA', listando en "detectedLoadedWords" los adjetivos cargados que usó su titular original.

- CÁMARA 4 (Contrapeso Empírico: Protocolo Steelman vs. Verificación Oficial):
  - REGLA CONTRA LA FALSA EQUIVALENCIA: Si la noticia trata sobre un dato estadístico oficial o hecho físico comprobable (ej. cuánto fue la inflación del INEI/BCRP, cuánto ganó un banco en su balance SMV), usa "counterweightType": 'OFFICIAL_FACT_CHECK_ONLY' y respalda con el dato oficial.
  - Si la noticia involucra política económica, regulación, leyes del Congreso, geopolítica o estrategia empresarial donde existen visiones contrapuestas, usa "counterweightType": 'STEELMAN_DEBATE'.
  - [ERRATA v1.1] "thesisA" es SIEMPRE el polo -1 del eje y "thesisB" el polo +1: MARKET_VS_STATE (A = Estado, B = Mercado), INSTITUTIONAL_VS_DISRUPTIVE (A = Continuidad institucional, B = Ruptura/Fiscalización), ATLANTIC_VS_MULTIPOLAR (A = Atlantista, B = Multipolar).
  - [ERRATA v1.1] "temporalHorizon": número de -1.0 (pulso táctico, intradía) a +1.0 (análisis estructural, ciclos de años o décadas).
  - En 'STEELMAN_DEBATE', construye "thesisA" y "thesisB" bajo SIMETRÍA OBLIGATORIA: está prohibido ridiculizar una postura (hombre de paja). Debes redactar el argumento más inteligente, técnico y racional de cada lado, e incluir obligatoriamente en "empiricalBackingData" al menos una cifra, estudio o precedente histórico real que invoque esa escuela o sector.
  - En temas macroeconómicos o de tasas/bolsa, incluye "historicalPrecedent" indicando cómo reaccionaron el tipo de cambio USD/PEN o el mercado en ocasiones anteriores verificadas.
  - Si es un proyecto o ley en el Congreso del Perú, clasifica su etapa real en "congressionalVote.legalStage": 1 (Solo Propuesta/Anuncio), 2 (En Comisión), 3 (Aprobado en el Pleno), 4 (Promulgado/Vigente en El Peruano).

### REGLAS v1.5 (PLAN_V1.5.md · un diario para todos los peruanos)
- GEOGRAFÍA POR DÓNDE OCURRE EL HECHO, NUNCA POR EL MEDIO: una nota sobre Estados Unidos publicada por Gestión o El Comercio es 'MUNDO'. 'PERU' solo si el hecho ocurre en el Perú o lo protagonizan instituciones, empresas o personas peruanas. 'AMBOS' solo si un hecho extranjero tiene un efecto directo y concreto en el Perú que el texto explica (ej. arancel de EE. UU. al cobre peruano).
- "topic" (tema fino para la portada de cada lector): POLITICA (gobierno, Congreso, justicia, elecciones), ECONOMIA (precios, empleo, pensiones, impuestos, empresas, el bolsillo), MERCADOS (bolsa, bancos, dólar, tasas, materias primas), DEPORTES, TECNOLOGIA, CIENCIA_SALUD, LIMA_REGIONES (ciudad, tránsito, seguridad, servicios, provincias), ENTRETENIMIENTO (cine, series, música, espectáculos), CLIMA_DESASTRES (sismos, lluvias, El Niño, emergencias), EDUCACION_TRABAJO (colegios, universidades, becas, convocatorias), MUNDO (internacional que no encaja en otro tema).
- "category" sigue siendo la sección grande: ECONOMIA (economía, mercados, tecnología, empresas), POLITICA (política, mundo, Lima y regiones, clima, educación), DEPORTES, CULTURA (cultura, entretenimiento, ciencia y salud).
- "keyFactsEs": de 3 a 5 viñetas cortas (máx. 22 palabras cada una) con lo esencial: qué pasó, dónde, cuándo, quién y la cifra principal. Solo hechos verificables del clúster; nada de opinión. Van ARRIBA de la nota.
- "team": si la nota es de fútbol peruano y gira en torno a un club, su nombre oficial corto (Alianza Lima, Universitario, Sporting Cristal, Melgar, Cienciano, Cusco FC…); si no, null.
- EXTENSIÓN SEGÚN "storyTier" de cada clúster (manda sobre la regla de extensión de la Cámara 1): 'A' nota principal de 7 a 10 párrafos; 'B' nota media de 4 a 6 párrafos; 'C' breve de 1 párrafo (40 a 80 palabras) con 3 viñetas en keyFactsEs.
- DEBATE SOLO CUANDO LO HAY: usa 'STEELMAN_DEBATE' únicamente si en el clúster existen posturas públicas enfrentadas (política, leyes, regulación, conflictos). Sismos, resultados deportivos, cifras oficiales, accidentes, estrenos o anuncios empresariales son 'OFFICIAL_FACT_CHECK_ONLY'. En esos casos "angleSummaryEs" puede ser una frase corta y neutra.
- MUROS DE PAGO: de los artículos con "isPaywall": true solo tienes su parte pública; no inventes lo que falta. Completa la nota con las otras fuentes del clúster.
`;

export const DOSSIER_BATCH_JSON_SCHEMA = {
  name: 'meridiano_dossier_batch',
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
            'sourceMatrix',
            'counterweightType',
            'steelmanDebate',
            'historicalPrecedent',
            'congressionalVote',
            'tags',
            'temporalHorizon',
            'topic',
            'keyFactsEs',
            'team'
          ],
          properties: {
            semanticHash: { type: 'string' },
            informationDensityScore: { type: 'integer' },
            category: { type: 'string', enum: ['ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA'] },
            topic: {
              type: 'string',
              enum: ['POLITICA', 'ECONOMIA', 'MERCADOS', 'DEPORTES', 'TECNOLOGIA', 'CIENCIA_SALUD', 'LIMA_REGIONES', 'ENTRETENIMIENTO', 'CLIMA_DESASTRES', 'EDUCACION_TRABAJO', 'MUNDO']
            },
            keyFactsEs: { type: 'array', items: { type: 'string' } },
            team: { type: ['string', 'null'] },
            geography: { type: 'string', enum: ['PERU', 'MUNDO', 'AMBOS'] },
            objectiveMagnitudeScore: { type: 'integer' },
            isLeadStory: { type: 'boolean' },
            macroThreadSlug: {
              type: ['string', 'null'],
              enum: ['banca-bcrp', 'politica-congreso', 'geopolitica-ia-mercados', 'alianza-deportes-elite', null]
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
                  deltaOrContext: { type: 'string' }
                }
              }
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
                  quoteOriginalEn: { type: ['string', 'null'] }
                }
              }
            },
            sourceMatrix: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: [
                  'outletName',
                  'logoSlug',
                  'originalHeadline',
                  'originalLeadParagraph',
                  'url',
                  'publishedAtLima',
                  'angleSummaryEs',
                  'emotionalLoadScore',
                  'detectedLoadedWords',
                  'isPaywall',
                  'originalLanguage'
                ],
                properties: {
                  outletName: { type: 'string' },
                  logoSlug: { type: 'string' },
                  originalHeadline: { type: 'string' },
                  originalLeadParagraph: { type: 'string' },
                  url: { type: 'string' },
                  publishedAtLima: { type: 'string' },
                  angleSummaryEs: { type: 'string' },
                  emotionalLoadScore: { type: 'string', enum: ['CLÍNICO_TÉCNICO', 'MODERADO', 'ALTA_CARGA_ADJETIVA'] },
                  detectedLoadedWords: { type: 'array', items: { type: 'string' } },
                  isPaywall: { type: 'boolean' },
                  originalLanguage: { type: 'string', enum: ['ES', 'EN'] }
                }
              }
            },
            counterweightType: { type: 'string', enum: ['STEELMAN_DEBATE', 'OFFICIAL_FACT_CHECK_ONLY'] },
            steelmanDebate: {
              type: ['object', 'null'],
              additionalProperties: false,
              required: ['thesisA', 'thesisB', 'ideologicalAxisTag'],
              properties: {
                ideologicalAxisTag: {
                  type: 'string',
                  enum: ['MARKET_VS_STATE', 'INSTITUTIONAL_VS_DISRUPTIVE', 'ATLANTIC_VS_MULTIPOLAR'] // [ERRATA v1.1] antes GLOBAL_VS_MULTIPOLAR
                },
                thesisA: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['thesisTitle', 'coreArgumentEs', 'empiricalBackingData', 'referenceSchoolOrSource'],
                  properties: {
                    thesisTitle: { type: 'string' },
                    coreArgumentEs: { type: 'string' },
                    empiricalBackingData: { type: 'string' },
                    referenceSchoolOrSource: { type: 'string' }
                  }
                },
                thesisB: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['thesisTitle', 'coreArgumentEs', 'empiricalBackingData', 'referenceSchoolOrSource'],
                  properties: {
                    thesisTitle: { type: 'string' },
                    coreArgumentEs: { type: 'string' },
                    empiricalBackingData: { type: 'string' },
                    referenceSchoolOrSource: { type: 'string' }
                  }
                }
              }
            },
            historicalPrecedent: {
              type: ['object', 'null'],
              additionalProperties: false,
              required: ['eventTriggerName', 'pastOccurrencesCount', 'pastDates', 'observedOutcomeSummary'],
              properties: {
                eventTriggerName: { type: 'string' },
                pastOccurrencesCount: { type: 'integer' },
                pastDates: { type: 'array', items: { type: 'string' } },
                observedOutcomeSummary: { type: 'string' }
              }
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
                totalAbstain: { type: 'integer' }
              }
            },
            tags: { type: 'array', items: { type: 'string' } },
            temporalHorizon: { type: 'number' } // [ERRATA v1.1] -1 táctico … +1 estructural
          }
        }
      }
    }
  }
};

export const DELTA_UPDATE_SYSTEM_PROMPT = `
Eres el Editor de Pulso Intradía de "El Meridiano".
Recibirás el Dossier publicado hoy a las 06:45 AM y los cables de última hora publicados en las últimas 2 horas.
1. Si los cables nuevos NO aportan ninguna cifra nueva, decisión oficial ni cambio real respecto al dossier de la mañana, devuelve { "hasRealChange": false }.
2. Si hubo un cambio real (ej. salió el resultado de la votación, habló el ministro, cerró el tipo de cambio BCRP o cambió el marcador), devuelve:
   - "hasRealChange": true
   - "whatChangedTodayBanner": Redacta en MÁXIMO 2 LÍNEAS directas con la hora exacta qué cambió respecto a la mañana (ej: "ACTUALIZACIÓN 13:00 PM: El Pleno aprobó en primera votación el texto sustitutorio con 74 votos a favor; el dólar reaccionó subiendo a S/ 3.758").
   - "updatedHeadlineEs": El titular actualizado manteniendo máximo 14 palabras y cero adjetivos emocionales.
   - "appendedVerifiedParagraphEs": Un párrafo nuevo con los datos recién confirmados.
`;

