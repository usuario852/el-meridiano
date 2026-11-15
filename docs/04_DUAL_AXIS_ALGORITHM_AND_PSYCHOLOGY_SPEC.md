# 04 — ESPECIFICACIÓN MATEMÁTICA DEL ALGORITMO DE DOBLE EJE Y TELEMETRÍA PSICOLÓGICA
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Especificación algorítmica exacta para curar y ordenar la portada según los intereses del lector (**Eje 1: Relevancia Temática**), manteniendo una neutralidad clínica inquebrantable en el contenido y mapeando su perfil ideológico/cognitivo sin encerrarlo en una cámara de eco (**Eje 2: Espejo Epistémico**).

---

## 1. EL PROBLEMA FUNDAMENTAL Y LA SOLUCIÓN DE "DOBLE EJE SEPARADO"

Los algoritmos de recomendación tradicionales colapsan **interés temático** y **complacencia ideológica** en una sola función objetivo (`maximizar tiempo en pantalla`). Eso provoca que el usuario reciba únicamente información diseñada para darle la razón (sesgo de confirmación).

En **El Meridiano**, el motor matemático (`src/lib/algorithm-engine.ts`) establece una **Pared Cortafuegos Estricta** entre dos subsistemas:

| Subsistema | Qué controla en el periódico | Qué tiene PROHIBIDO hacer |
| :--- | :--- | :--- |
| **Eje 1: Motor de Afinidad Temática y Formato Cognitivo (`Topic & Format Engine`)** | 1. Ordena qué dossiers suben a la parte superior de cada columna.<br>2. Adapta qué tipo de titular (`DATA_DRIVEN`, `CONFLICT_DRIVEN`, `STRATEGIC_ACTOR`) se prioriza visualmente según la velocidad de reacción del lector.<br>3. Detecta **Puntos Ciegos** (temas de alta magnitud objetiva que el usuario está ignorando). | **Prohibido alterar el ángulo ideológico, ocultar fuentes contrarias o inclinar el bloque *Steelman*.** |
| **Eje 2: Motor de Coordenadas Políticas y Rigor Epistémico (`Cognitive Mirror Engine`)** | 1. Calcula en tiempo real la posición del lector en 4 ejes políticos, económicos y filosóficos (`-1.0` a `+1.0`).<br>2. Mide el **Índice de Rigor Epistémico (`0%` a `100%`)** según si el usuario lee ambos lados de una controversia.<br>3. Genera la **Auditoría Dominical (Domingos 06:45 AM)**. | **Su peso en la fórmula de visibilidad de noticias es `0.00`:** una noticia jamás gana ni pierde visibilidad por coincidir o chocar con la postura política del lector. |

---

## 2. CAPTURA DE TELEMETRÍA SIN FALSOS POSITIVOS (`src/hooks/useEditorialTelemetry.ts`)

Un error clásico en analítica web es medir el tiempo desde que se abre una noticia hasta que se cierra, sin notar que el usuario cambió de pestaña, bloqueó el celular o dejó la ventana abierta mientras hacía otra cosa.

> **[ERRATA v1.1] Cambios respecto a v1.0:**
> 1. `timeToClickMs` se capturaba al **cerrar** el Drawer, así que medía "exposición + lectura". Ahora se captura en el **clic** (`registerCardClick`).
> 2. El efecto dependía del objeto `activeDossier`: cada refetch del Pulso Delta disparaba un beacon falso. Ahora depende de `activeDossier?.id`.
> 3. La regla "foco **o** interacción en los últimos 45 s" no estaba implementada. Ahora sí.
> 4. El observador de 8 s de la Cámara 4 y el conteo de medios abiertos no existían. Ahora sí, y además se mide el tiempo **por tesis** (A/B), que es la única señal válida para el Eje 2.
> 5. Se envían **impresiones sin clic** (antes la afinidad solo podía crecer).
> 6. Se envía el beacon también en `pagehide` (cerrar la pestaña con el Drawer abierto no ejecuta el cleanup de React).
> 7. El cliente solo envía **medidas**. `category`, `geography`, `tags`, `headlineFormat`, `counterweightType`, `ideologicalAxisTag` y `temporalHorizon` los completa `/api/telemetry` leyendo el dossier en Supabase (no se confía en el cliente).

### 2.1 Reglas de Medición Limpia en el Cliente (Browser / Mobile)
1. **Latencia de Atracción (`timeToClickMs`):**
   * Tiempo **acumulado** que la tarjeta estuvo al menos **50% dentro del viewport** (`IntersectionObserver`, `threshold: 0.5`) antes del clic o del `Enter`. Si el lector la ve, se va y vuelve, solo cuenta el tiempo realmente expuesta.
   * Se captura **en el momento del clic** y se acota a `[300, 60000]` ms. Si la tarjeta nunca se registró en viewport (por ejemplo, un enlace desde el gráfico), vale `null` y no participa en el término de atracción.
   * *Interpretación:* `timeToClickMs < 3500` → **Atracción Cognitiva Inmediata (Fast-Hook)**.
2. **Tiempo de Lectura Activa Real (`activeDwellSeconds`):**
   * El reloj suma 1 s solo si: Drawer abierto **y** `document.visibilityState === 'visible'` **y** (`document.hasFocus()` **o** hubo `pointerdown`/`keydown`/`wheel`/`touchstart`/`scroll` en los últimos **45 s**).
   * Techo anti-outliers: **180 s**.
   * Solo se reporta si `activeDwellSeconds >= 3`.
3. **Lectura de Contrapeso (`openedBothPerspectives`):**
   * `true` si la **Cámara 4** acumuló **≥ 8 s activos** visible (≥ 35% de ella en pantalla, o ocupando ≥ 50% del alto de pantalla), **o** si el lector abrió los enlaces originales de **≥ 2 medios distintos** de la `sourceMatrix`.
4. **Tiempo por Tesis (`thesisADwellSeconds`, `thesisBDwellSeconds`) — NUEVO:**
   * Cada columna del Steelman tiene su propio observador. Una tesis cuenta como "en lectura" si está ≥ 60% visible **o** si ocupa ≥ 50% del alto de pantalla (en Mobile una tesis puede ser más alta que la pantalla y nunca llegar al 60%).
   * Se registra por tesis (A = polo −1, B = polo +1), **no** por columna izquierda/derecha, porque el orden visual se alterna (doc 03 §3).
5. **Impresiones sin clic (`IMPRESSION_NO_CLICK`) — NUEVO:**
   * Una tarjeta que acumuló **≥ 1.5 s** visible y no se abrió se envía en lote al ocultarse la página (`visibilitychange → hidden` / `pagehide`). Cada id se envía una sola vez por sesión. Si más tarde ese mismo día se abre, el servidor descarta la impresión.

### 2.2 Implementación Completa del Hook de Telemetría

```typescript
// src/hooks/useEditorialTelemetry.ts
'use client';
import { useCallback, useEffect, useRef } from 'react';
import type { DossierSemaform } from '@/types/meridiano';

const MAX_ACTIVE_SECONDS = 180;
const INTERACTION_GRACE_MS = 45_000;
const COUNTERWEIGHT_MIN_SECONDS = 8;
const MIN_SECONDS_TO_REPORT = 3;
const MIN_IMPRESSION_MS = 1_500;
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
// Pasos finos (cada 5%) para que el criterio "≥ 50% del alto de pantalla" se reevalúe con precisión.
const VISIBILITY_STEPS = Array.from({ length: 21 }, (_, i) => i / 20);

type ThesisKey = 'A' | 'B';
type CardExposure = { visibleMs: number; visibleSince: number | null };

function sendTelemetry(payload: unknown) {
  // String → Content-Type text/plain (CORS-safelisted). El servidor hace JSON.parse(await req.text()).
  const body = JSON.stringify(payload);
  const queued = typeof navigator.sendBeacon === 'function' && navigator.sendBeacon('/api/telemetry', body);
  if (!queued) {
    void fetch('/api/telemetry', { method: 'POST', body, keepalive: true }).catch(() => {});
  }
}

function exposureMs(card: CardExposure | undefined, now: number): number {
  if (!card) return 0;
  return card.visibleMs + (card.visibleSince === null ? 0 : now - card.visibleSince);
}

export function useEditorialTelemetry(activeDossier: DossierSemaform | null) {
  const activeId = activeDossier?.id ?? null;

  // --- Exposición de tarjetas en portada ---
  const exposures = useRef<Map<string, CardExposure>>(new Map());
  const clickedIds = useRef<Set<string>>(new Set());
  const reportedImpressions = useRef<Set<string>>(new Set());
  const pendingTimeToClick = useRef<number | null>(null);

  // --- Estado de la lectura en curso ---
  const activeSeconds = useRef(0);
  const lastInteraction = useRef(0);
  const counterweightVisible = useRef(false);
  const counterweightSeconds = useRef(0);
  const thesisVisible = useRef<Record<ThesisKey, boolean>>({ A: false, B: false });
  const thesisSeconds = useRef<Record<ThesisKey, number>>({ A: 0, B: 0 });
  const outletsOpened = useRef<Set<string>>(new Set());
  const toggledTranslation = useRef(false);

  const registerCardInViewport = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId) ?? { visibleMs: 0, visibleSince: null };
    if (card.visibleSince === null) card.visibleSince = performance.now();
    exposures.current.set(dossierId, card);
  }, []);

  const registerCardLeftViewport = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId);
    if (!card || card.visibleSince === null) return;
    card.visibleMs += performance.now() - card.visibleSince;
    card.visibleSince = null;
  }, []);

  // Llamar en el onClick / Enter de la tarjeta, ANTES de abrir el Drawer.
  const registerCardClick = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId);
    pendingTimeToClick.current = card
      ? Math.max(300, Math.min(60_000, Math.round(exposureMs(card, performance.now()))))
      : null;
    clickedIds.current.add(dossierId);
  }, []);

  // Ref callback para la Cámara 4 (React 19: el ref callback puede devolver cleanup).
  const counterweightRef = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const rootH = entry.rootBounds?.height ?? window.innerHeight;
        // La Cámara 4 puede medir más de 2 pantallas: también cuenta si ocupa ≥ 50% del alto visible.
        counterweightVisible.current =
          entry.intersectionRatio >= 0.35 || entry.intersectionRect.height >= rootH * 0.5;
      },
      { threshold: VISIBILITY_STEPS }
    );
    io.observe(el);
    return () => { io.disconnect(); counterweightVisible.current = false; };
  }, []);

  // Ref callback por tesis: thesisRef('A') / thesisRef('B').
  const thesisRef = useCallback((key: ThesisKey) => (el: HTMLElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const rootH = entry.rootBounds?.height ?? window.innerHeight;
        thesisVisible.current[key] =
          entry.intersectionRatio >= 0.6 || entry.intersectionRect.height >= rootH * 0.5;
      },
      { threshold: VISIBILITY_STEPS }
    );
    io.observe(el);
    return () => { io.disconnect(); thesisVisible.current[key] = false; };
  }, []);

  // --- Ciclo de vida de una lectura (clave: id, no el objeto) ---
  useEffect(() => {
    if (!activeId) return;

    activeSeconds.current = 0;
    counterweightSeconds.current = 0;
    thesisSeconds.current = { A: 0, B: 0 };
    outletsOpened.current = new Set();
    toggledTranslation.current = false;
    lastInteraction.current = performance.now();
    const timeToClickMs = pendingTimeToClick.current;
    pendingTimeToClick.current = null;
    let sent = false;

    const markInteraction = () => { lastInteraction.current = performance.now(); };
    INTERACTION_EVENTS.forEach((e) =>
      document.addEventListener(e, markInteraction, { capture: true, passive: true })
    );

    const interval = window.setInterval(() => {
      const engaged =
        document.visibilityState === 'visible' &&
        (document.hasFocus() || performance.now() - lastInteraction.current < INTERACTION_GRACE_MS);
      if (!engaged || activeSeconds.current >= MAX_ACTIVE_SECONDS) return;
      activeSeconds.current += 1;
      if (counterweightVisible.current) counterweightSeconds.current += 1;
      if (thesisVisible.current.A) thesisSeconds.current.A += 1;
      if (thesisVisible.current.B) thesisSeconds.current.B += 1;
    }, 1000);

    const flush = () => {
      if (sent || activeSeconds.current < MIN_SECONDS_TO_REPORT) return;
      sent = true;
      sendTelemetry({
        eventType: 'OPEN',
        dossierId: activeId,
        timeToClickMs,
        activeDwellSeconds: activeSeconds.current,
        openedBothPerspectives:
          counterweightSeconds.current >= COUNTERWEIGHT_MIN_SECONDS || outletsOpened.current.size >= 2,
        thesisADwellSeconds: thesisSeconds.current.A,
        thesisBDwellSeconds: thesisSeconds.current.B,
        distinctOutletsOpened: outletsOpened.current.size,
        toggledTranslation: toggledTranslation.current,
        deviceType: window.matchMedia('(max-width: 1023px)').matches ? 'mobile' : 'desktop',
      });
    };
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', flush);
      INTERACTION_EVENTS.forEach((e) =>
        document.removeEventListener(e, markInteraction, { capture: true })
      );
      flush();
    };
  }, [activeId]);

  // --- Impresiones sin clic, en lote, al ocultar la página ---
  useEffect(() => {
    const flushImpressions = () => {
      if (document.visibilityState !== 'hidden') return;
      const now = performance.now();
      const ids = [...exposures.current.entries()]
        .filter(([id, card]) =>
          !clickedIds.current.has(id) &&
          !reportedImpressions.current.has(id) &&
          exposureMs(card, now) >= MIN_IMPRESSION_MS)
        .map(([id]) => id);
      if (ids.length === 0) return;
      ids.forEach((id) => reportedImpressions.current.add(id));
      sendTelemetry({ eventType: 'IMPRESSION_NO_CLICK', dossierIds: ids });
    };
    document.addEventListener('visibilitychange', flushImpressions);
    window.addEventListener('pagehide', flushImpressions);
    return () => {
      document.removeEventListener('visibilitychange', flushImpressions);
      window.removeEventListener('pagehide', flushImpressions);
    };
  }, []);

  return {
    registerCardInViewport,
    registerCardLeftViewport,
    registerCardClick,
    counterweightRef,
    thesisRef,
    markOutletOpened: (outletName: string) => { outletsOpened.current.add(outletName); },
    markTranslationToggled: () => { toggledTranslation.current = true; },
  };
}
```

**Voto explícito (`VOTE`):** la Cámara 0 del Drawer tiene dos botones discretos `[▲ Más de este tema]` `[▼ Menos de este tema]`. Envían de inmediato `{ eventType: 'VOTE', dossierId, explicitVote: 1 | -1 }`. Solo afectan al Eje 1 (afinidad por etiqueta), nunca a las coordenadas.

---

## 3. ECUACIONES MATEMÁTICAS DEL MOTOR DE PORTADA (`src/lib/algorithm-engine.ts`)

`algorithm-engine.ts` debe ser **puro** (sin I/O ni `Date.now()` interno: recibe `now` como parámetro) y con tests unitarios de cada fórmula.

### 3.1 Decaimiento Temporal Exponencial (Memoria con Frescura)
Cada evento $i$ con antigüedad $d_i$ en días (fraccional) tiene peso:

$$\lambda_i = e^{-0.08 \cdot d_i}$$

*(Hoy `1.00`; hace 7 días `0.57`; hace 21 días `0.19`.)* Ventana: últimos **30 días**, máximo **500** eventos.

### 3.2 Peso Bruto por Etiqueta (`W(t)`) — [ERRATA v1.1: impresiones negativas]
Para cada etiqueta $t$, sumando los eventos cuyo dossier contiene $t$:

$$W(t) = \sum_{i \in \text{OPEN}(t)} \lambda_i \left( \frac{4000}{\max(1000,\ \text{ttc}_i)} + \frac{\text{dwell}_i}{25} \right) \;+\; \sum_{i \in \text{VOTE}(t)} 1.5\,\lambda_i\,v_i \;-\; \sum_{i \in \text{IMPR}(t)} 0.35\,\lambda_i$$

* Si $\text{ttc}_i$ es `null`, el término de atracción vale `1.0` (neutro).
* Rangos por lectura: atracción `1.14`–`4.0`, profundidad `0.12`–`7.2`.

### 3.3 Puntaje de Etiqueta y Afinidad del Dossier (`User_Topic_Affinity`) — [ERRATA v1.1: normalización definida]
Antes "se normaliza a 0–100" sin fórmula. Ahora, con **50 como neutro** (etiqueta desconocida):

$$S(t) = 50 + 50 \cdot \tanh\!\left(\frac{W(t)}{12}\right)$$

$$\text{User\_Topic\_Affinity}(D) = \text{promedio de los 3 mayores } S(t),\ t \in D.\text{tags}$$

*(Si el dossier tiene menos de 3 etiquetas, se promedian las que tenga. Referencias: una lectura rápida y profunda (`W≈8`) → `S≈79`; diez impresiones ignoradas hoy (`W=−3.5`) → `S≈36`.)*

### 3.4 Ecuación Maestra de Jerarquía (`Layout_Score`) — [ERRATA v1.1: sin doble conteo de fin de semana]

$$\text{Layout\_Score}(D) = 0.60 \cdot \text{Objective\_Magnitude}(D) + 0.40 \cdot \text{User\_Topic\_Affinity}(D)$$

* **Se elimina `M_weekend = 1.45`.** El modo `WEEKEND_EDITION` (doc 01 §2.2) ya reserva el 50% de la portada para Deportes; multiplicar además por 1.45 contaba el fin de semana dos veces.
* **Orden de aplicación:** (1) las cuotas de `ElasticityMode` y la regla 50% Perú / 50% Mundo deciden **cuántos** espacios recibe cada categoría y geografía; (2) `Layout_Score` ordena **dentro** de cada cuota.
* **Gran Portada (`isLeadStory`)** = el dossier de mayor `Objective_Magnitude` (la afinidad no decide la noticia del día). En empate, decide `Layout_Score`.
* **Garantía de Punto Ciego:** el dossier con mayor `Objective_Magnitude ≥ 88` cuya `User_Topic_Affinity < 40` se inserta en una de las **4 primeras posiciones** de la columna central, con el kicker `PUNTO CIEGO`.
* **Formato de titular (`headlineFormat`):** **no** entra en `Layout_Score`; solo modula la prominencia visual. Vector `formatWeights` (suma 1, en `user_cognitive_state.format_weights`). Tras cada `OPEN` con `ttc < 3500`: $w_f \leftarrow w_f + 0.08\,(1 - w_f)$ y se renormaliza.
* **Invariante de Imparcialidad:** las coordenadas ideológicas **no participan** en `Layout_Score`. Test obligatorio: con un mismo conjunto de dossiers, cambiar las coordenadas del usuario a cualquier valor produce **exactamente** el mismo orden.

---

## 4. CÁLCULO DE LAS 4 COORDENADAS Y DEL RIGOR EPISTÉMICO

> **[ERRATA v1.1] Por qué cambia:** en v1.0 las coordenadas no podían calcularse. Ningún dossier tiene "inclinación" (el Steelman es equilibrado por diseño) y `ideological_axis_read` nunca se definía. La única señal observable y honesta es **a qué tesis dedica atención el lector** dentro del Steelman. Por eso el panel debe rotularse **"Dónde pones tu atención"**, nunca "lo que crees": pasar tiempo en una tesis puede ser estar de acuerdo o estar examinándola críticamente.

Ejes (`-1.00` a `+1.00`):
1. **`marketVsState`** ← debates con `ideologicalAxisTag = MARKET_VS_STATE` (−1 Estado / +1 Mercado).
2. **`institutionalVsDisruptive`** ← `INSTITUTIONAL_VS_DISRUPTIVE` (−1 Continuidad / +1 Ruptura).
3. **`atlanticVsMultipolar`** ← `ATLANTIC_VS_MULTIPOLAR` (−1 Atlantista / +1 Multipolar).
4. **`shortTermVsStructural`** ← `temporalHorizon` de **todos** los dossiers leídos (no requiere Steelman).

### 4.1 Coordenadas 1–3 (atención por tesis)
Para cada lectura $i$ de un debate del eje $X$, con tiempos $a_i$ (Tesis A, polo −1) y $b_i$ (Tesis B, polo +1), y solo si $a_i + b_i \geq 8$ s:

$$s_i = \frac{b_i - a_i}{a_i + b_i} \qquad w_i = \lambda_i \cdot \min\!\left(1, \frac{a_i + b_i}{40}\right)$$

$$\text{Coord}_X = \frac{\sum_i w_i\, s_i}{\sum_i w_i + 3}$$

El `+3` es un **prior de encogimiento hacia 0**: con pocas lecturas la coordenada se queda cerca del centro y no muestra extremos falsos (con 1 lectura ideal, el máximo posible es `±0.25`).

### 4.2 Coordenada 4 (horizonte temporal)

$$\text{Coord}_4 = \frac{\sum_i \lambda_i \cdot \text{dwell}_i \cdot \text{temporalHorizon}_i}{\sum_i \lambda_i \cdot \text{dwell}_i + 60}$$

### 4.3 Índice de Rigor Epistémico (definición única)
v1.0 lo definía a la vez como contador "+1 punto" y como porcentaje, y lo inicializaba en `100`. Ahora:

* **Lectura de debate:** evento `OPEN` con `counterweightType === 'STEELMAN_DEBATE'`.
* **Lectura con contraste bilateral:** lectura de debate con `activeDwellSeconds ≥ 20` **y** (`min(a, b) ≥ 4` **o** `distinctOutletsOpened ≥ 2`).

$$\text{Epistemic\_Rigour\_Percent} = 100 \cdot \frac{\text{Lecturas con contraste bilateral (30 días)}}{\text{Lecturas de debate (30 días)}}$$

* Vale `null` (el panel muestra "Calibrando…") hasta tener **≥ 5** lecturas de debate.
* **Alerta silenciosa** para la Auditoría Dominical: lectura de debate con `activeDwellSeconds < 12` y Cámara 4 sin abrir. Se agrupan por etiqueta para la frase *"en noticias sobre [X] cerraste el N% sin revisar la otra tesis"*.

---

## 5. PROTOCOLO DE ARRANQUE EN FRÍO: LA CALIBRACIÓN DEL DÍA 1 (`<DayOneCalibrationModal />`)

Cuando ingresas tu PIN de 4 dígitos por primera vez y `is_day_one_calibrated === false` en la tabla `user_cognitive_state`, se despliega una ficha editorial de **60 segundos** dividida en 2 pasos rápidos:

1. **Paso 1 — Prioridad de Radar Temático (Seleccionar tus pilares iniciales):**
   * Muestra 12 bloques con pesos ajustables (`Prioridad Alta`, `Normal`):
     * `Banca Peruana (BCP, BBVA, Interbank, Scotiabank)`
     * `Política Monetaria (BCRP, Tasas, Inflación y Dólar)`
     * `Wall Street, FED y Mercados Globales`
     * `Minería, Cobre, Oro y Energía`
     * `Congreso de la República, MEF y Leyes en Perú`
     * `Geopolítica (EE. UU., China, Europa, LatAm)`
     * `Inteligencia Artificial, Semiconductores y Big Tech`
     * `Alianza Lima y Liga 1 Perú`
     * `Fútbol Élite (Champions, Libertadores, Ligas Europeas)`
     * `Fórmula 1, UFC, NBA y Tenis`
     * `Esports (League of Legends Worlds/MSI y CS2)`
     * `Conciertos en Lima, Cine y Cultura`
2. **Paso 2 — Preferencia de Formato Cognitivo (Prueba A/B de 3 Titulares):**
   * Presenta un mismo hecho redactado en los 3 formatos (`DATA_DRIVEN`, `CONFLICT_DRIVEN`, `STRATEGIC_ACTOR`). El que elijas inicializa tu vector de formato en Supabase para que desde la primera mañana a las 6:45 AM tu portada ya esté calibrada.
3. **[ERRATA v1.1] Cómo entra la calibración en las fórmulas:**
   * Cada bloque marcado `Prioridad Alta` genera **eventos sintéticos** `VOTE` (+1) para sus etiquetas canónicas (ej. `Banca Peruana` → `BCP`, `BBVA`, `Interbank`, `Scotiabank`), fechados en el momento de la calibración. Decaen con el mismo $\lambda$ que cualquier evento: en ~3 semanas la conducta real domina.
   * El formato elegido en el Paso 2 inicializa `format_weights` en `{elegido: 0.50, otros: 0.25}`.
   * Las coordenadas **no** se calibran: arrancan en `0` y el Rigor en `null`.

---

## 6. LA AUDITORÍA DOMINICAL DEL LECTOR (DOMINGOS 06:45 AM)

Todos los domingos, `generateSundayCognitiveAudit()` calcula tu **Radiografía Semanal** al pedir `/api/profile` (**[ERRATA v1.2 · pendiente #12]**: se calcula al vuelo, no se guarda; el esquema no necesita columna nueva). Se muestra como recuadro ancho en la portada del domingo (doc 02 §4) y arriba de tu perfil:

* **Estructura del Reporte Dominical (`sundayAuditSummaryEs`):**
  1. **Volumen y Velocidad Mental:** *"Esta semana analizaste [N] dossiers con un tiempo activo promedio de [X]s por lectura. Los titulares que dispararon tu clic más rápido (<2.8s) fueron los de [Cifras Duras / Fricción Institucional]."*
  2. **Movimiento de Tus Coordenadas:** *"En Economía tu atención se inclinó [+0.45 hacia la tesis de Mercado], mientras que en Geopolítica dedicaste un 60% más de tiempo al eje [China / Multipolaridad]."*
  3. **Auditoría de Imparcialidad Personal (Rigor Epistémico):** *"Examinaste el Contrapeso Steelman en el [82%] de los temas polémicos. Sin embargo, en noticias sobre [Congreso / Regulación], cerraste el 70% de las notas sin revisar la Tesis B."*
  4. **Tus 3 Puntos Ciegos de la Semana:** Lista los 3 dossiers con mayor `objectiveMagnitudeScore` (>88/100) de la semana que pasaste por alto sin abrir, con un botón directo para revisarlos en 2 minutos.