# 06 — ESPECIFICACIÓN DE PROMPTS IA, PROCESAMIENTO MAP-REDUCE Y ANALISTA EN VIVO
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Ingeniería de Prompts literal, contratos `json_schema` de salida estructurada (`Structured Outputs`), motor de ejecución en paralelo en lotes de 5 clústeres y arquitectura del endpoint interactivo `/api/ask-ai`.
**Regla de Presupuesto (<$3.00 USD/mes):** Todas las llamadas de síntesis masiva y del analista en vivo utilizan exclusivamente el modelo económico de alta velocidad configurado en `process.env.OPENAI_CHEAP_MODEL` (`gpt-4.1-nano` / `gpt-4o-mini` / serie 6 mini-nano), **sin** activar la herramienta de cobro por búsqueda nativa de OpenAI (la ingesta usa nuestros recolectores gratuitos y el chat en vivo usa `Tavily Search API` en su capa gratuita de 1,000 búsquedas/mes).

---

## 1. ARQUITECTURA DE SÍNTESIS PARALELA "MAP-REDUCE" (LOTES DE 4 A 5 CLÚSTERES)

### 1.1 Por qué está prohibido enviar 30 noticias en una sola llamada
Cuando se solicita a un modelo ligero sintetizar 30 noticias complejas en una sola petición, sufre de **Degradación de Atención en Mitad de Contexto**: redacta con gran riqueza los primeros 5 dossiers y comprime con pereza los restantes 25.

### 1.2 La Regla del Procesamiento en Lotes (`chunkSize = 5`)
El script `scripts/ingest-master.ts` toma los 25–30 clústeres ya agrupados matemáticamente por `clusterRawArticles()` (ver `05_DATA_INGESTION_AND_SCRAPING_PIPELINES.md`), los divide en **6 lotes de 4 a 5 clústeres cada uno** y los ejecuta en paralelo mediante `Promise.all`:

```typescript
// src/lib/llm-synthesizer.ts
import OpenAI from 'openai';
import type { DossierSemaform } from '@/types/meridiano';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function synthesizeAllClustersInBatches(
  clusters: any[],
  yesterdayHashes: string[],
  marketContextSummary: string,
  hemerotecaSnippets: any[]
): Promise<DossierSemaform[]> {
  const BATCH_SIZE = 5;
  const batches: any[][] = [];

  for (let i = 0; i < Math.min(clusters.length, 30); i += BATCH_SIZE) {
    batches.push(clusters.slice(i, i + BATCH_SIZE));
  }

  // Ejecución concurrente: 6 lotes en paralelo terminan en ~12 segundos con máxima densidad por dossier
  const batchResults = await Promise.all(
    batches.map((batch, batchIndex) =>
      synthesizeBatchWithOpenAI(batch, batchIndex === 0, yesterdayHashes, marketContextSummary, hemerotecaSnippets)
    )
  );

  return batchResults.flat();
}
```

---

## 2. EL SYSTEM PROMPT MAESTRO DE LAS 06:15 AM (PALABRA POR PALABRA)

El siguiente *System Prompt* es inmutable. Está diseñado para erradicar cualquier rastro de escritura robótica, forzar simetría en el protocolo *Steelman* y garantizar bilingüismo exacto:

```typescript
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
- CÁMARA 1 (verifiedFactsParagraphsEs / En):
  - Redacta de 2 a 3 párrafos densos únicamente con los hechos comprobados donde convergen las fuentes.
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
`;
```

---

## 3. ESQUEMA ESTRICTO DE SALIDA (`JSON_SCHEMA` PARA STRUCTURED OUTPUTS)

> **[ERRATA v1.1] Post-procesado obligatorio en `llm-synthesizer.ts` (fase Reduce), no en el LLM:**
> * `axisPole`: se asigna en código (`thesisA.axisPole = -1`, `thesisB.axisPole = 1`). No se pide al modelo.
> * `isLeadStory`: el valor del modelo se **ignora**. Cada lote de 5 elegiría su propio "lead"; el lead único se calcula después con `Objective_Magnitude` (doc 04 §3.4).
> * `semanticHash`: se calcula en código (hash del clúster normalizado), no se confía en el modelo, porque el Pulso Delta compara hashes entre corridas.
> * `temporalHorizon`: se acota a `[-1, 1]`.

Al usar `response_format: { type: "json_schema", json_schema: ... }`, garantizamos matemáticamente que OpenAI jamás devuelva un JSON roto ni omita un campo requerido por los componentes de React:

```typescript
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
            'temporalHorizon'
          ],
          properties: {
            semanticHash: { type: 'string' },
            informationDensityScore: { type: 'integer' },
            category: { type: 'string', enum: ['ECONOMIA', 'POLITICA', 'DEPORTES', 'CULTURA'] },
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
```

---

## 4. PROMPT DIFERENCIAL DEL PULSO DELTA CADA 2 HORAS (`DELTA_PULSE_PROMPT`)

Cuando el recolector intradía (`scripts/delta-pulse.ts`) detecta a las 09:00, 11:00, 13:00, 15:00, 17:00, 19:00 o 21:00 un desarrollo nuevo sobre una historia que ya estaba en la edición de las 06:45 AM, ejecuta este prompt quirúrgico de ultra bajo costo:

```typescript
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
```

---

## 5. ESPECIFICACIÓN COMPLETA DEL ANALISTA IA EN VIVO (`src/app/api/ask-ai/route.ts`)

Este endpoint alimenta tanto el bloque **Cámara 5 dentro del Drawer** (preguntas sobre la noticia abierta) como la consola global **`[⚡ Preguntar a la IA (⌘K)]`** (preguntas abiertas sobre el mercado, sobre los 4 bancos o sobre tu propia memoria de lectura del mes):

```typescript
// src/app/api/ask-ai/route.ts
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      question,
      mode, // 'DOSSIER_CONTEXT' | 'GLOBAL_HEMEROTECA' | 'MY_COGNITIVE_MEMORY'
      activeDossier,
      forceLiveWebSearch,
      pinCode
    } = body;

    // 1. Verificación de Seguridad · [ERRATA v1.2 · pendiente #9]
    // Sin PIN por defecto y sin comparar en claro: el PIN se valida en /api/session (HMAC-SHA256 con
    // PIN_HASH_SECRET, 5 intentos por IP cada 15 min), que emite la cookie httpOnly firmada
    // `meridiano_session`. Aquí solo se verifica la firma de esa cookie. Sin ADMIN_PERSONAL_PIN no hay acceso.
    const cookieStore = await cookies();
    const sessionOk = await verifySignedSession(cookieStore.get('meridiano_session')?.value); // src/lib/session.ts

    if (!sessionOk) {
      return NextResponse.json(
        { error: 'Ingresa tu PIN personal de 4 dígitos para consultar al Analista en Vivo.' },
        { status: 401 }
      );
    }

    // 2. Búsqueda en Vivo en Internet (Tavily API Gratis 1,000/mes + Google News RSS Perú/Mundo)
    let liveInternetResults = '';
    if (forceLiveWebSearch || question.toLowerCase().includes('última hora') || question.toLowerCase().includes('hoy')) {
      const searchPromises: Promise<any>[] = [];

      if (process.env.TAVILY_API_KEY) {
        searchPromises.push(
          fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: process.env.TAVILY_API_KEY,
              query: `${question} Perú mundo noticias`,
              search_depth: 'basic',
              max_results: 5
            })
          }).then(r => r.json()).catch(() => null)
        );
      }

      // Respaldo instantáneo gratuito con Google News RSS en español (Perú)
      const gNewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(question)}&hl=es-419&gl=PE&ceid=PE:es-419`;
      searchPromises.push(
        fetch(gNewsUrl).then(r => r.text()).then(xml => xml.slice(0, 3500)).catch(() => '')
      );

      const [tavilyJson, gNewsXml] = await Promise.all(searchPromises);
      liveInternetResults = JSON.stringify({
        tavily: tavilyJson?.results || [],
        googleNewsRssSnippet: gNewsXml ? gNewsXml.slice(0, 1800) : ''
      });
    }

    // 3. Recuperar Memoria de tu Base de Datos en Supabase (Últimas ediciones y los 4 Bancos)
    const { data: recentEdition } = await supabase
      .from('editions')
      .select('edition_date, markets_snapshot')
      .order('edition_date', { ascending: false })
      .limit(1)
      .single();

    const { data: relatedDossiers } = await supabase
      .from('dossiers')
      .select('edition_date, headline_es, deck_summary_es, key_figures_grid, tags')
      .order('edition_date', { ascending: false })
      .limit(12);

    // 4. Llamada Clínica al Modelo Económico de OpenAI
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_CHEAP_MODEL || 'gpt-4.1-nano',
      temperature: 0.15,
      max_tokens: 700,
      messages: [
        {
          role: 'system',
          content: `Eres el Analista Jefe en Vivo de "El Meridiano".
          REGLAS DE RESPUESTA:
          1. Responde con precisión quirúrgica, datos numéricos exactos, fechas y fuentes verificadas.
          2. Cero introducciones de relleno ("¡Claro! Con gusto te ayudo"). Entra directo al análisis en el primer renglón.
          3. Si la pregunta toca un tema con debate político o económico, presenta ambas posturas técnicas con igual rigor (Protocolo Steelman) sin tomar partido ni complacer el sesgo del usuario.
          4. Usa formato Markdown limpio con viñetas densas y cifras en negrita.`
        },
        {
          role: 'user',
          content: `
          [DOSSIER ABIERTO ACTUALMENTE]: ${JSON.stringify(activeDossier || 'Consulta Global')}
          [SNAPSHOT FINANCIERO Y 4 BANCOS HOY]: ${JSON.stringify(recentEdition?.markets_snapshot?.bcrpOfficialFx || {})}
          [HEMEROTECA RECIENTE EN SUPABASE]: ${JSON.stringify(relatedDossiers || [])}
          [RESULTADOS DE INTERNET EN TIEMPO REAL]: ${liveInternetResults}
          
          PREGUNTA DEL LECTOR: ${question}`
        }
      ]
    });

    return NextResponse.json({
      answerMarkdown: completion.choices[0].message.content,
      timestampLima: new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })
    });
  } catch (err: any) {
    return NextResponse.json({ error: 'Error al procesar consulta: ' + err.message }, { status: 500 });
  }
}
```