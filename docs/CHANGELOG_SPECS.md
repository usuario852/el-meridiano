# CHANGELOG DE LOS PLANOS MAESTROS (docs/01–07)

Registro de cambios hechos a la spec desde **Claude Chat** mientras **Claude Code** construye.
Claude Code: lee este archivo al iniciar cada Sprint. Si una entrada afecta código que ya escribiste, re-sincronízalo.
Busca `[ERRATA v1.1]` en los docs para ver cada cambio en su contexto.

---

## v1.4 — 2026-11-16 (Claude Chat, desplegado directo a producción)

El lector pidió más notas, notas completas, menos comparativa y que la edición salga a tiempo. Spec completa en **`docs/08_V1.3_EDICION_COMPLETA_Y_MOVIL.md`** (prevalece sobre 01–07). Ya implementado en `main`:

| Problema | Causa encontrada | Arreglo en código |
| :--- | :--- | :--- |
| El lunes 16 seguía la edición del domingo | El cron de GitHub Actions **nunca disparó** (0 corridas programadas; solo manuales) | 3 disparos (06:02, 06:20, 06:35) con `SKIP_IF_TODAY_EXISTS` y `concurrency`; vigilante en Supabase (`pg_cron` + `pg_net`, migración `20261116_vigilante_edicion.sql`) que dispara el workflow si a las 06:08/06:45 falta la edición; aviso en portada si después de las 07:00 se muestra otra fecha; `revalidate = 60` |
| Pocas noticias (29) | Tope fijo de 30 clústeres en `synthesizeAllClustersInBatches` | Hasta 85 clústeres, en lotes de 5 con concurrencia 6 |
| Notas incompletas | El redactor recibía solo 1,400 caracteres del RSS por artículo; el extractor solo corría si el RSS traía < 250 y cortaba en 1,600 | Texto íntegro de los 3 mejores artículos por clúster (hasta 6,000 caracteres); prompt de "nota completa" de 7–10 párrafos cuando hay material |
| La comparativa distrae | Cámaras 3 y 4 abiertas en medio de la lectura | "La nota completa" primero; divergencia y posturas plegadas (`<details>`); la telemetría del contrapeso solo cuenta con el pliegue abierto |

**Pendiente del lector:** crear el token `github_dispatch_token` en Supabase Vault para activar el vigilante (ver `PASOS_MANUALES.md` §6).
**Pendiente para Claude Code (doc 08):** contratos `tier`/`deskSection`/`whatsNextEs`, secciones de escritorio y breves, nuevas fuentes del §4 y tests 5–7.

---

## v1.2 — 2026-11-15 (Claude Chat) · Nueva dirección visual: periódico orgánico, sin serif

El lector descartó la estética de terminal y aprobó la de `design/prototipo-v2.html`: papel, columnas, color por sección y gráficos de datos como imagen. **Reemplaza la tipografía y la paleta de v1.0.** Busca `[ERRATA v1.2]` en los docs. **También responde los 17 pendientes de Claude Code** (ver la sección de pendientes al final).

### Afecta código del Sprint 1 (RE-SINCRONIZAR ya)
| Doc | Cambio | Archivo a actualizar |
| :--- | :--- | :--- |
| 02 §3.1 | Fuentes: **solo** `Libre_Franklin` (`--f-head`) y `Source_Sans_3` (`--f-text`) vía `next/font/google`. Se eliminan Fraunces, Newsreader, Plus Jakarta Sans y Geist Mono. Cero serif, cero mono; cifras con `tabular-nums lining-nums`. | `src/app/layout.tsx`, `globals.css` |
| 02 §2 | Tokens nuevos: `--paper #F4F0E7`, `--paper-hi`, `--box`, `--ink`, `--ink-2`, `--muted`, `--rule`, `--rule-2`, `--rule-strong`, color por sección `--eco/--pol/--dep/--cul` (clase `sec-<CATEGORIA>` fija `--sec`), `--up/--down`, `--chart-1/2/grid`, `--mark`. Modo noche manual con `[data-ink="night"]`. Grano de papel SVG en `body`. | `globals.css` |
| 02 §1 | Radios por función: `0` en lo editorial, `999px` en controles, `6–10px` en flotantes. Sombras solo en flotantes y miniaturas del quiosco. | `globals.css`, componentes |
| 07 §3 | **Test 1 de Playwright reescrito:** fondo `rgb(244, 240, 231)`, radio 0 en el lead y comprobación de que toda familia computada sea Libre Franklin o Source Sans 3. Para que pase, `button, input, select, textarea { font: inherit; }`. | `tests/meridiano.spec.ts` |
| CLAUDE.md | La línea del doc 02 ya describe la v1.2. | — |
| 01 §4 | `PeruvianBankCard.bvlCurrency: 'PEN' \| 'USD'` y `PeruvianBankCard.eventMarkers: PriceCauseEventMarker[]` (respuesta a pendientes #3 y #4). | `src/types/meridiano.ts`, `collectors/markets.ts`, tabla y gráfico de bancos |

### Afecta Sprints futuros
- **02 §4 · Cabecera:** franja superior en papel (sin cinta negra), cabecera centrada `El Meridiano.` con orejas (clima / estado de la edición), línea de fecha con número de edición, navegación por secciones en su color, `Temas:` en cápsulas y franja de mercados en papel.
- **02 §4 · Gran Portada:** sobrelínea, titular Franklin 800, bajada de 20px, firma, imagen con pie, cuerpo en **dos columnas** con capitular roja y recuadro "Las cifras", línea "Así lo contaron".
- **02 §4 · Historias:** kicker de color + barra antes del titular (`Banca / Utilidades…`), primera historia ancha, pares después, auditoría dominical como recuadro tras la 5.ª.
- **02 §5 · Imágenes:** foto real → gráfico de datos editorial → ilustración → lámina tipográfica. Siempre con pie de crédito.
- **03:** píldoras vivas sin caja (compactas en portada), Hover Peek con radio 6px, Drawer de 720px como página de artículo (cámaras `N de 6`), filtro hedcut remapeado al papel nuevo con retrato circular, gráfico de la terminal en estilo semanario, tabla de bancos en 3 pestañas (Bolsa · Múltiplos · Tasas SBS), foco J/K como barra de `3px` en `--sec`.
- **02 §4 · "Tu forma de leer":** textos en lenguaje llano y lectura en palabras de cada barra.

---

## v1.1 — 2026-11-14 (Claude Chat)

### Afecta código que el Sprint 1 ya puede haber generado (RE-SINCRONIZAR)
| Doc | Cambio | Archivo a actualizar |
| :--- | :--- | :--- |
| 01 | `PeruvianBankCard`: `nyseTicker`/`nysePriceUsd`/`nyseChangePercent` pasan a `| null`; nuevo `nyseIsParentCompany: boolean` | `src/types/meridiano.ts` |
| 01 | `SteelmanThesis.axisPole: -1 \| 1` (nuevo) | `src/types/meridiano.ts` |
| 01 | `ideologicalAxisTag`: `GLOBAL_VS_MULTIPOLAR` → `ATLANTIC_VS_MULTIPOLAR` | `src/types/meridiano.ts` |
| 01 | `DossierSemaform.temporalHorizon: number` (nuevo, −1 a +1) | `src/types/meridiano.ts`, `supabase/schema.sql` |
| 01 | `UserCognitiveProfile.epistemicRigourScorePercent: number \| null` + `debateReadsCount30d` | `src/types/meridiano.ts` |
| 01 | `user_telemetry`: `dossier_id … ON DELETE SET NULL`; `event_type`; `time_to_click_ms` admite NULL; `ideological_axis_read` se reemplaza por `counterweight_type`, `ideological_axis_tag`, `thesis_a_dwell_seconds`, `thesis_b_dwell_seconds`, `distinct_outlets_opened`, `temporal_horizon` | `supabase/schema.sql` |
| 01 | `user_cognitive_state`: `epistemic_rigour_score` sin DEFAULT 100 (NULL); nuevo `format_weights` | `supabase/schema.sql` |
| 01 | **RLS habilitado** en todas las tablas + políticas de solo lectura pública para contenido editorial | `supabase/schema.sql` |
| 01 | PIN: `HMAC-SHA256(pin, PIN_HASH_SECRET)` solo en servidor, cookie httpOnly, rate limit | `.env.local` (+ `PIN_HASH_SECRET`), `/api/*` |
| 02 | Fuentes con `next/font/google` (no `@import`); el `@import` tenía la URL rota en formato markdown | `src/app/layout.tsx`, `globals.css` |
| 02 | `prefers-reduced-motion` ya no fuerza 120 ms sobre las interacciones de 0 ms | `globals.css` |

### Afecta Sprints futuros (aplicar cuando llegues)
- **02/03/05 — Bancos:** BBVA Perú y Scotiabank Perú no cotizan en NYSE (`BBVA`/`BNS` son las matrices). Celda NYSE `—`, múltiplos y series desde BVL. `BAP` (Credicorp) ≠ `CREDITC1` (BCP). Fallback BVL: último cierre con `isStaleFallback: true`; prohibido derivarlo de NYSE × FX.
- **03 — Drawer:** columnas Steelman rotuladas con `thesisTitle` y orden alternado por `hash(id) % 2`; observador por tesis; botones `[▲][▼]` de voto de tema en la Cámara 0.
- **04 — Telemetría:** hook reescrito. `timeToClickMs` se captura en el clic (antes en el cierre); efecto keyed por `activeDossier?.id`; foco o interacción en los últimos 45 s; observador de 8 s en la Cámara 4; tiempo por tesis; impresiones sin clic; flush en `pagehide`; el servidor enriquece category/tags/etc.
- **04 — Algoritmo:** penalización por impresión (−0.35·λ); `S(t) = 50 + 50·tanh(W/12)`; afinidad = media de los 3 mayores `S(t)`; **se elimina `M_weekend`** (doble conteo); cuotas primero y `Layout_Score` después; lead = mayor magnitud; Garantía de Punto Ciego; formato fuera del score.
- **04 — Coordenadas:** calculadas por atención relativa entre Tesis A y B con prior de encogimiento (+3); la 4ª por `temporalHorizon`. El panel se rotula "Dónde pones tu atención".
- **04 — Rigor:** definición única (porcentaje a 30 días; `null` con menos de 5 lecturas de debate).
- **05 — URLs:** 22 URLs de RSS estaban en formato `[url](url)` dentro de strings; ya limpiadas. También en 06 (Tavily, Google News) y 02 (Google Fonts).
- **06 — Esquema LLM:** enum `ATLANTIC_VS_MULTIPOLAR`; nuevo `temporalHorizon`; thesisA = polo −1. En código, no en el LLM: `axisPole`, lead único y `semanticHash`.
- **07 — CI:** cron maestro a `2 11 * * *` (06:02 Lima) y delta al minuto `:03`, por los retrasos del cron de GitHub.

---

## Pendientes reportados por Claude Code

Hallazgos al implementar contra las fuentes reales (verificados el 2026-11-15). El código sigue la interpretación indicada en **Hecho en código**; falta que Claude Chat corrija los docs.

### Errores de la spec (datos o endpoints que no funcionan como dice el doc)
| # | Doc | Problema | Hecho en código |
| :--- | :--- | :--- | :--- |
| 1 | 05 §1.1 | Códigos BCRP equivocados: `PD04645PD` es "TC Cierre Compra 01:30 PM" (no euro) y `PD04704XD` es "Oro Londres" (no EMBI). Además la API no mezcla series diarias y mensuales en una petición: `PD04722MM` no vuelve en la consulta conjunta. | Euro venta `PD04648PD`, EMBIG Perú `PD04709XD`; tasa de referencia en petición mensual aparte. Los días con `n.d.` se saltan. |
| 2 | 05 §1.3 | Yahoo Finance ya no devuelve cotización ni historial para `*.LM` (CREDITC1, BBVAC1, IFS, SCOTIAC1). | API oficial BVL: `POST dataondemand.bvl.com.pe/v1/stock-quote/market` y `GET /v1/issuers/stock/{nemonico}`. Su historial va con 1 día de rezago: se añade la sesión más reciente. Yahoo sigue para NYSE, índices, commodities y cripto. |
| 3 | 01 §4 / 05 §1.3 | IFS cotiza en la BVL en **US$**, pero el contrato solo tiene `bvlPricePen`. | Se convierte a soles con el TC venta BCRP (mismo valor, otra moneda) y se anota en la tabla. Propuesta: campo `bvlCurrency: 'PEN' \| 'USD'`. |
| 4 | 01 §4 | `PeruvianBankCard` no tiene `eventMarkers`: los gráficos de los 4 bancos no pueden mostrar marcadores Causa-Efecto (MD #3 §4.2 lo pide). | Marcadores solo en `MarketAssetQuote`. Propuesta: añadir `eventMarkers` a `PeruvianBankCard`. |
| 5 | 05 §1.3 | SBS: `www.sbs.gob.pe` falla en Node (cadena TLS incompleta); `r.jina.ai` sí funciona. "Depósito a plazo 360d" es ambiguo: la SBS publica "181–360 días" y "Más de 360 días". | Se usa la columna 181–360 días (tablas MN y ME) y "Préstamos hipotecarios para vivienda" (MN). Un reintento si jina devuelve la página a medio renderizar. |
| 6 | 05 §1.3 | SMV: el doc no da endpoint. `SIMV/Frm_HechosDeImportancia` responde 500 y `ServicioConsultaHechosImportancia` redirige a gob.pe. | **No implementado**: `latestSmvFiling` queda vacío (la banda SMV solo aparece si hay dato). Falta definir una fuente consultable. |
| 7 | 05 §2.1 | `ojo-publico.com/rss.xml` da 404 (también `/rss` y `/feed`). El feed de Bloomberg Línea Perú (`category/peru`) viene vacío. Gestión y El Comercio (`/arcio/rss/`) redirigen 301 a `/arc/outboundfeeds/...`. | Se siguen redirecciones; OjoPúblico se registra como aviso en cada corrida. Falta URL válida para OjoPúblico y Bloomberg Línea Perú. |
| 8 | 05 §2.4 | Kiosko.net ya no expone `img#portada` sin JavaScript; el titular de tapa no existe como texto. | Imagen directa `img.kiosko.net/AAAA/MM/DD/<pais>/<diario>.750.jpg` validada como JPEG > 20 KB. `mainHeadline` queda vacío (no se inventa). |
| 9 | 06 §5 | El código del Analista aún tiene `ADMIN_PERSONAL_PIN \|\| '4829'` y compara el PIN en claro, en conflicto con la ERRATA v1.1 de 01 (HMAC + cookie firmada + límite). | Implementado según 01 v1.1: `/api/session` con HMAC, cookie httpOnly firmada, 5 intentos/IP/15 min. Sin PIN configurado no hay acceso. |

### Ambigüedades resueltas con la interpretación más segura
| # | Doc | Ambigüedad | Hecho en código |
| :--- | :--- | :--- | :--- |
| 10 | 05 §4 | `clusterRawArticles` ordena por suma de pesos **por artículo**: 4 notas SEO de un solo medio superan a un hecho cubierto por 3 medios. | La función se mantiene literal; para elegir qué va a síntesis se ordena por medios distintos y luego por peso (`rankClustersForSynthesis`). |
| 11 | 05 §5 | "Prioridad alta" del Caso C no está definida. Con ≥ 1.8 cada nota de Gestión gastaría las 3 llamadas IA del pulso. | Prioridad alta = peso ≥ 1.9 (Bloomberg Línea, The Economist Finance). |
| 12 | 04 §6 | La Auditoría Dominical "se inserta en el perfil", pero el esquema no tiene columna para guardarla. | Se calcula al pedir `/api/profile` los domingos (`generateSundayCognitiveAudit`). |
| 13 | 03 §4.1 | Nadie puebla `market_price_events`, así que los marcadores (●) nunca aparecerían. | La ingesta crea un marcador si el activo supera un umbral diario por clase (FX 0.4%, índices 1%, metales 1.5%, energía/agro 2%, cripto 3%) **y** un dossier lo menciona como Píldora; se atribuye al de mayor magnitud. |
| 14 | 01 §5 | Tampoco se definía quién llena `speaker_hemeroteca`. | Cada corrida maestra guarda las citas verificadas del día (reemplaza las de la misma fecha). |
| 15 | 04 §5 | El Paso 2 pide "un mismo hecho en 3 formatos", pero CLAUDE.md prohíbe datos simulados. | Ejemplo con un "Banco X" ficticio, rotulado en pantalla como ejemplo (no es noticia). |
| 16 | 01 §1 | Clima de Lima sin proveedor definido. | Open-Meteo (sin clave). |
| 17 | 02 §4 / 03 §5.2 | `MatchScoreItem.officialYoutubeHighlightId` y videos YouTube requieren IDs de canales verificados que la spec no lista. | **No implementado** (además requiere `YOUTUBE_API_KEY`). Falta la lista de channel IDs oficiales. |

### Respuesta de Claude Chat (v1.2 · 2026-11-15)
Todo lo **Hecho en código** queda aceptado como spec. Estado de cada punto:

| # | Estado | Dónde quedó |
| :--- | :--- | :--- |
| 1, 2, 5, 7, 8, 10, 11, 16 | Aceptado | Tabla `[ERRATA v1.2]` al inicio del doc 05 |
| 3 | Aceptado, con campo nuevo `bvlCurrency` | Doc 01 §4 (`PeruvianBankCard`) |
| 4 | Aceptado, con campo nuevo `eventMarkers` en los bancos | Doc 01 §4 y doc 03 §4.1 |
| 6 | **Abierto**: sin fuente SMV consultable; la banda se oculta | Doc 05. Siguiente paso: buscar el endpoint de "Hechos de Importancia" de la BVL en la pestaña Red del navegador |
| 9 | Aceptado: sin PIN por defecto, cookie firmada | Doc 06 §5 corregido |
| 12 | Aceptado: se calcula al vuelo en `/api/profile` | Doc 04 §6 |
| 13, 14 | Aceptado: reglas de umbral + mención y llenado diario de la hemeroteca | Doc 03 §4.1 |
| 15 | Aceptado: "Banco X" ficticio, rotulado como ejemplo | Sin cambio de doc |
| 17 | **Abierto**: faltan channel IDs oficiales y `YOUTUBE_API_KEY` | Doc 05 |

### Nuevos pendientes de Claude Code (rediseño v1.2 · 2026-11-15)

| # | Dónde | Qué pasa | Interpretación aplicada |
|---|---|---|---|
| 18 | Doc 03 §4.1 (gráfico causa-efecto) | El doc pide `lightweight-charts` de 250px sobre `--paper`; el prototipo v2 (referencia visual) dibuja un SVG estilo semanario de 190px con lectura de texto debajo. | Se siguió el prototipo: SVG propio con la serie real del snapshot y los `eventMarkers` (activos y bancos). La dependencia `lightweight-charts` queda sin uso; confirmar si se retira del doc y del `package.json`. |
| 19 | Doc 02 / prototipo (`.overline`) | La clase `.overline` del prototipo choca con la utilidad `overline` de Tailwind v4 (`text-decoration-line: overline`) y subraya por encima la sobrelínea. | En el código la clase se llama `.sobrelinea`. Sin cambio visual. |
| 20 | Doc 02 §5 / prototipo (quiosco) | El prototipo muestra en cada portada un titular y una ilustración genérica; el pedido v1.2 dice «solo imagen y nombre del diario». | Solo la portada real de Kiosko.net y el nombre del diario; si la imagen falla, «Portada no disponible». |

### Nuevos pendientes de Claude Code (v1.5 · 17–19/11/2026, decididos con el editor en PLAN_V1.5.md)

| # | Dónde | Qué cambia | Por qué |
|---|---|---|---|
| 21 | Doc 01 (`DossierSemaform`) | Campos opcionales `topic`, `keyFactsEs`, `firstReportedAt`, `lastSourceAt`, `storyTier`, `writtenByModel`, `team`; columna `dossiers.extras` (jsonb). | Portada personalizable por tema y equipo; hora del hecho y firma transparente. |
| 22 | Doc 06 (prompt maestro) | Reglas v1.5: geografía por dónde ocurre el hecho, tema fino, datos clave, equipo, extensión por nivel A/B/C, debate solo si lo hay. | Pedido del editor: «una nota de EE. UU. en Gestión no es peruana»; datos primero. |
| 23 | Doc 06 (modelos) | Enrutador con cadenas de respaldo: Luna (notas A), Gemini (B/C), Groq (clasificación y resumen), nano (respaldo). | OpenAI < US$ 8/mes; Gemini y Groq gratis. |
| 24 | Doc 07 (test 3) | La divergencia y las posturas solo existen en notas de debate; se exige «Lo esencial». | Pedido del editor. |
| 25 | Doc 04 (Calibración del Día 1) | Reemplazada por «Arma tu portada»: temas, equipo y mercados; cuentas con usuario + PIN de 4 dígitos (`reader_users`). | Diario para todos los peruanos, no solo para el editor. |
| 26 | Doc 02 / prototipo (cabecera) | Se quitan el lema «Lo que pasó, lo que dicen todos los lados y lo que viene» y el selector «Edición 06:45 / En vivo c/2h». Las notas nuevas del pulso entran a la portada normal («Nueva · HH:MM») y las actualizadas reemplazan a su versión de la mañana («Actualizada · HH:MM»); el pulso no publica una segunda nota de un hecho ya cubierto (embeddings ≥ 0.75). | Pedido del editor: el lema «suena a IA» y la vista «En vivo» confundía. |
| 27 | Doc 08 §5.1 (barra inferior) | «Secciones» abre una hoja con el índice del diario (secciones con su número de notas, Breves, Mercados, Quiosco, Agenda, Resultados y Cartelera) en vez de desplazarse a la primera sección. | Pedido del editor. |
| 28 | Doc 08 (portada) | Una sección que no completa su cuadrícula se llena con sus mejores cables; las breves van a los costados (≥ 1241 px) y luego en una lista de 24 con «Ver las N breves». En móvil, desde la segunda nota de cada sección, la tarjeta es una fila compacta con foto pequeña. | Las columnas laterales quedaban vacías y la portada medía 50.000 px en un teléfono. |
| 29 | Doc 08 §3 (fuentes) | El catálogo tenía 121 entradas, pero 10 repetían la dirección de otra; quedan 111 (110 direcciones). Cada medio pertenece a un solo grupo editorial. | Se descargaban dos veces y un mismo medio podía contar como dos confirmaciones independientes. |
| 30 | Doc 07 / Doc 08 §6 (pulso) | El pulso de GitHub cada hora (v2.0) nunca se aplicó en Supabase: corre cada 2 h. La migración `20261231_v31` lo corrige y hace que el vigilante cuente solo notas de la Maestra (`pulse_hour = '06:45'`). | La spec y producción no coincidían. |
| 31 | Doc 05 §2.3 (r.jina.ai) | El lector responde 401 sin clave desde mediados de diciembre de 2026: se admite `JINA_API_KEY`. | Tasas SBS, Teleticket y MALI dejaron de actualizarse. |
| 32 | Doc 05 (BCRP) | Las series se piden una por una. Al pedirlas juntas, el BCRP no respeta el orden y el euro se publicó como dólar compra el 30 y 31 de diciembre. | Dato incorrecto en portada. |
| 33 | Doc 08 §6.2 (`/api/health`) | Además de los campos previstos devuelve `reason`, `noteCount`, `negociosPeru` y `americaLatina`, y responde 503 cuando algo falla. | Permite el test 7 (volumen) y un monitor externo. |
