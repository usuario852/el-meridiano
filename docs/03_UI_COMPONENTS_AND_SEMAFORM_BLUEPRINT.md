# 03 — PLANO MAESTRO DE COMPONENTES INTERACTIVOS Y ARQUITECTURA "SEMAFORM"
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Especificación funcional, estructural y de micro-interacción de cada componente de la interfaz (`React 19 / Next.js 15`).
**Regla de Fidelidad:** Ningún componente aquí especificado puede simplificarse a un mero bloque de texto. Cada módulo debe implementar exactamente sus sub-elementos, estados interactivos, filtros SVG y contratos de datos definidos en `01_CORE_ARCHITECTURE_AND_DATA_CONTRACTS.md`.

---

## 1. EL FILTRO GLOBAL DE GRABADO EN TINTA (WSJ HEDCUT SVG SHADER — COSTO $0.00)

Para que las fotografías de los voceros en las citas textuales (`BilingualQuote`) tengan la estética clásica de dibujo en tinta sobre papel prensa del *Wall Street Journal* y *The Economist* sin gastar un centavo en generación de imágenes por IA, el `layout.tsx` raíz debe inyectar este `<svg>` oculto una sola vez en el DOM:

```tsx
// Componente global oculto en src/components/EditorialInkFilter.tsx
export function EditorialInkFilter() {
  return (
    <svg width="0" height="0" className="hidden" aria-hidden="true">
      <defs>
        <filter id="wsj-hedcut-ink" colorInterpolationFilters="sRGB">
          {/* 1. Convierte a escala de grises de alto contraste */}
          <feColorMatrix
            type="matrix"
            values="0.33 0.33 0.33 0 0
                    0.33 0.33 0.33 0 0
                    0.33 0.33 0.33 0 0
                    0    0    0    1 0"
            result="gray"
          />
          <feComponentTransfer in="gray" result="highContrast">
            <feFuncR type="linear" slope="1.65" intercept="-0.28" />
            <feFuncG type="linear" slope="1.65" intercept="-0.28" />
            <feFuncB type="linear" slope="1.65" intercept="-0.28" />
          </feComponentTransfer>
          {/* 2. Mapea el negro a Tinta (#111111) y el blanco al Papel Crema (#F6F3EC) */}
          <feComponentTransfer in="highContrast">
            <feFuncR type="table" tableValues="0.066 0.964" />
            <feFuncG type="table" tableValues="0.066 0.952" />
            <feFuncB type="table" tableValues="0.066 0.925" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
```
* **Uso en retratos de citas:** Cualquier `<img>` de vocero aplica `style={{ filter: 'url(#wsj-hedcut-ink) contrast(1.15)' }}` con borde `1px solid var(--ink-primary)` y `border-radius: 0px`.
* **Uso en fotografías principales de noticias (`og:image`):** Se muestran a **todo color periodístico real HD**, con una sutil curva cálida editorial (`filter: contrast(1.03) saturate(0.95)`).

---

## 2. COMPONENTES INTERACTIVOS TRANSVERSALES (MICRO-MECÁNICAS)

### 2.1 Las "Píldoras Financieras Vivas" Incrustadas en el Texto (`<InlineTickerPill />`)
Cuando un párrafo de `deckSummaryEs` o `verifiedFactsParagraphsEs` menciona una entidad financiera, materia prima o banco registrado en `inlineTickers` (ej. `"Credicorp"`, `"BCP"`, `"BBVA"`, `"Interbank"`, `"Scotiabank"`, `"Cobre"`, `"Oro"`, `"BCRP"`, `"S&P 500"`), el motor de renderizado de texto reemplaza la palabra plana por este componente vivo:

* **Estado en Reposo (Inline dentro de la oración):**
  * Subrayado punteado fino (`border-bottom: 1px dashed var(--accent-navy)`), fondo `rgba(5, 41, 98, 0.05)`, padding `0 4px`, `border-radius: 0px`.
  * Al lado del nombre en *Newsreader*, muestra en `Geist Mono 11.5px` el badge de precio y variación:
    `Credicorp [BAP $182.40 ▲+1.4%]` (en verde `--market-up-ink` o rojo `--market-down-ink`).
* **Estado Hover / Tap (`<SparklinePopover />` — `150ms var(--ease-out)`):**
  * Al pasar el cursor (en Desktop) o tocar (en Mobile), despliega un popover flotante de `220px x 110px` anclado a la palabra (`transform-origin: bottom center`):
    1. Cabecera con el ticker exacto, precio actual y variación porcentual.
    2. **Minigráfica SVG de los últimos 30 días (`sparkline30d`)** trazada con `<polyline>` de `1.5px` de grosor y área sombreada debajo.
    3. Botón rápido `[Cargar en Terminal Derecha →]` que envía ese ticker al gráfico principal de `lightweight-charts` en `0ms`.

### 2.2 Previsualización Inteligente de Medios Originales (`<SourceHoverPeek />`)
Cada botón de fuente externa (`[Logo Bloomberg Línea]`, `[Logo Gestión]`, `[Logo El Comercio]`, `[Logo The Economist]`) nunca es un simple link ciego:
* Al mantener el cursor `120ms` sobre el botón:
  * Despliega una tarjeta rectangular (`width: 320px`, `background: var(--bg-elevated)`, `border: 1px solid var(--ink-primary)`, `border-radius: 0px`) que muestra:
    1. **Logo oficial del medio** + Nombre + Hora exacta de publicación en Lima (`06:12 AM`) + Badge de idioma (`[ES]` o `[EN]`) + Indicador honesto `[🔓 Abierto]` o `[🔒 Muro de Pago]`.
    2. **Titular Literal Original (`originalHeadline`):** Tal como lo publicó ese medio, resaltando en amarillo pálido las palabras emocionales detectadas en `detectedLoadedWords`.
    3. **Primer Párrafo Original (`originalLeadParagraph`):** 3 líneas del texto original para que el lector compare antes de decidir si abre la pestaña externa (`target="_blank" rel="noopener noreferrer"`).

---

## 3. ANATOMÍA DEL PANEL LATERAL: EL DRAWER "SEMAFORM" (`<DossierSemaformDrawer />`)

Implementado con `vaul` en React. Se abre al hacer clic en cualquier tarjeta de dossier o al presionar `Enter` sobre la tarjeta seleccionada con `J`/`K`.
* **Dimensiones:** `width: 680px` fijo a la derecha en Desktop (`100dvh`, scroll vertical interno independiente); *Bottom Sheet* de `92dvh` en Mobile con barra superior de arrastre táctil (`width: 40px, height: 4px, background: var(--rule-medium)`).

El interior del Drawer se divide estrictamente en **7 Cámaras Verticales** separadas por filetes gruesos de `2px solid var(--ink-primary)`:

```
+-------------------------------------------------------------------------+
| [CÁMARA 0: CABECERA STICKY DEL DRAWER]                                  |
| [ECONOMÍA · PERÚ] · 4 FUENTES  [▲][▼] [🌐 ES ⇄ EN] [✂️ Ficha] [✕]     |
+-------------------------------------------------------------------------+
| [BANDA DE ACTUALIZACIÓN (Solo si isIntradayUpdate === true)]            |
| ⚡ QUÉ CAMBIÓ HOY (13:00 PM): "El MEF confirmó hace 40 min que..."      |
+-------------------------------------------------------------------------+
| TITULAR COMPLETO EN FRAUNCES (28px - 32px)                              |
| Sumilla y metadatos: Densidad Informativa [9/10] · Hilo: [Banca y BCRP] |
| +---------------------------------------------------------------------+ |
| | FOTO PERIODÍSTICA HD O REPRODUCTOR OFICIAL DE YOUTUBE (16:9)        | |
| +---------------------------------------------------------------------+ |
+=========================================================================+
| ■ CÁMARA 1: LOS HECHOS DUROS VERIFICADOS (CONSENSO MULTI-FUENTE)        |
| • Cuadrícula de 3 Cifras Clave en Geist Mono 20px Bold                  |
| • Párrafos en Newsreader 17.5px con Capitular (Drop Cap) y Píldoras     |
|   Financieras Vivas incrustadas.                                        |
+=========================================================================+
| ■ CÁMARA 2: CITAS TEXTUALES Y DETECTOR DE HEMEROTECA                    |
| +---------------------------------------------------------------------+ |
| | [Retrato Ink] “Cita literal exacta en español o inglés original...” | |
| |               — JULIO VELARDE, Presidente del BCRP (vía Gestión)    | |
| | [⚠️ MEMORIA DE HEMEROTECA — 14 Ago 2026]: Declaró anteriormente...  | |
| +---------------------------------------------------------------------+ |
+=========================================================================+
| ■ CÁMARA 3: LA DIVERGENCIA (MATRIZ DE ENFOQUE Y CARGA POR DIARIO)       |
| Cabecera con botón: [Alternar: Vista Tabla ⇄ Comparador Cara a Cara]   |
| [Logo Bloomberg] | Enfoque: Flujo de bonos soberanos | [Clínico]        |
| [Logo Gestión]   | Enfoque: Costo regulatorio banca  | [Técnico]        |
| [Logo República] | Enfoque: Impacto en comisiones    | [Carga Media]    |
+=========================================================================+
| ■ CÁMARA 4: EL CONTRAPESO EMPÍRICO (PROTOCOLO STEELMAN + PRECEDENTES)   |
| +----------------------------------+----------------------------------+ |
| | TESIS A (Polo -1 del eje)        | TESIS B (Polo +1 del eje)        | |
| | • Mejor argumento técnico        | • Mejor argumento técnico        | |
| | • Dato Empírico: [Cifra dura]    | • Dato Empírico: [Cifra dura]    | |
| +----------------------------------+----------------------------------+ |
| [📊 PRECEDENTE HISTÓRICO VERIFICADO]: En las últimas 4 ocasiones...     |
| [🏛️ SEMÁFORO LEGAL CONGRESO (Si aplica)]: [1]──[2]──[● 3. Pleno]──[4]   |
+=========================================================================+
| ■ CÁMARA 5: ANALISTA IA CONTEXTUAL (CONECTADO A TAVILY + SUPABASE)      |
| Chips 1-clic: [¿Quién gana/pierde?] [Impacto en los 4 Bancos]           |
|               [Antecedentes en BD]  [🌐 Qué pasó en la última hora]     |
| [Input: Preguntar sobre esta noticia...]                  [Enviar ↵]    |
+=========================================================================+
| ■ CÁMARA 6: FUENTES ORIGINALES VERIFICADAS (LINKS DIRECTOS)             |
| [↗ Abrir en Bloomberg Línea] [↗ Abrir en Gestión] [↗ Abrir en El País]  |
+-------------------------------------------------------------------------+
```

### Detalle Técnico de las Mecánicas Exclusivas del Drawer:

0. **Voto de tema `[▲][▼]` (Cámara 0) — [ERRATA v1.1]:** "Más / Menos de este tema". Envía un evento `VOTE` (doc 04 §2.2). Solo afecta la afinidad temática (Eje 1).

1. **Conmutador Bilingüe Instantáneo (`[🌐 ES ⇄ EN Original]` — `0ms`):**
   * Estado local `const [langMode, setLangMode] = useState<'ES' | 'EN'>('ES')`.
   * Si el lector hace clic en el botón (o presiona la tecla `L` con el Drawer abierto), todos los párrafos (`verifiedFactsParagraphs`), titulares y citas que provengan de medios en inglés (*The Economist, The Guardian, Reuters, Bloomberg*) conmutan en **0 milisegundos** entre la traducción al español y el texto original en inglés, registrando `toggled_translation: true` en la telemetría.
2. **Modo "Cara a Cara / Lectura a Ciegas de Sesgo" (En Cámara 3):**
   * Incluye un toggle **`[👁️ Lectura a Ciegas de Fuentes]`**. Cuando se activa, oculta temporalmente los logos y nombres de los diarios (*Gestión*, *La República*, *El Comercio*) y los muestra como `Fuente A`, `Fuente B` y `Fuente C` con sus párrafos lado a lado. Al hacer clic en `[Revelar Medios]`, descubre qué diario escribió cada texto para entrenar el juicio objetivo del lector.
3. **Simetría del Steelman y medición por tesis (Cámara 4) — [ERRATA v1.1]:**
   * Las etiquetas de columna salen de `thesisA.thesisTitle` / `thesisB.thesisTitle`, no de un rótulo fijo "Ortodoxa/Crítica" (no todos los ejes son Mercado vs. Estado).
   * Para neutralizar el sesgo de orden, la columna izquierda alterna de forma determinista: `hash(dossier.id) % 2 === 0` → A a la izquierda; si no, B a la izquierda. En Mobile (apiladas) aplica el mismo orden.
   * Cada columna tiene su propio `IntersectionObserver` (cuenta si está ≥ 60% visible o si ocupa ≥ 50% del alto de pantalla) que acumula segundos activos por tesis (`thesisADwellSeconds`, `thesisBDwellSeconds`) para la telemetría del Eje 2 (ver doc 04 §2.2).
4. **Exportador de "Recorte de Periódico" (`[✂️ Ficha]`):**
   * Al hacer clic, copia al portapapeles un bloque formateado con estética de informe ejecutivo (Titular + 3 Cifras Clave + Síntesis + Contrapeso Steelman + Links originales) listo para pegar en WhatsApp, Notion o notas personales.

---

## 4. ESPECIFICACIÓN DE LA COLUMNA DERECHA: TERMINAL FINANCIERA Y LOS 4 BANCOS

### 4.1 Terminal Gráfica con Marcadores Causa-Efecto (`<CausalMarketChart />`)
Construida sobre `lightweight-charts` (TradingView) en un contenedor de `height: 250px`, fondo `--bg-surface` (`#EFECE4`) y bordes rectos:
* **Selectores de Temporalidad (`0ms`):** `[1D]` · `[1S]` · `[1M]` · `[1A]`.
* **Marcadores Editoriales Causa-Efecto (`series.setMarkers(...)`):**
  * El componente recibe el array `eventMarkers` del activo seleccionado.
  * Pinta sobre la línea de precios un círculo carmesí (`#E3120B`) o azul (`#052962`) en las fechas donde ocurrió una noticia clave que movió el activo.
  * **Interacción:** Al pasar el cursor sobre el marcador o tocarlo, muestra en la barra superior de la gráfica:
    `📌 12 Nov: "BCRP mantiene tasa en 5.00% ante inflación subyacente" (+0.42%) — [Ver Dossier →]`.

### 4.2 Tabla Maestra de los 4 Grandes Bancos Peruanos (`<PeruvianBigFourBanksTable />`)
Este módulo es **fijo e inamovible** en la Columna Derecha. Tiene dos pestañas internas de cambio instantáneo (`0ms`):

#### Pestaña A: `[1. Cotización Bursátil (NYSE + BVL) y Múltiplos]`
Cada fila tiene exactamente **`height: 36px`**, `font-family: var(--font-mono)` y `tabular-nums`:

| Banco (Logo + Nombre) | NYSE (USD) | BVL Lima (S/) | Var. Día | P/E | Div. Yield |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `[Logo BCP]` **BCP (Credicorp)** | `BAP $182.40` | `CREDITC1 S/ 683.5` | `▲ +1.42%` | `9.8x` | `5.1%` |
| `[Logo BBVA]` **BBVA Perú** | `— (matriz BBVA $10.45)` | `BBVAC1 S/ 1.68` | `▼ -0.35%` | `7.4x` | `6.8%` |
| `[Logo IBK]` **Interbank (IFS)** | `IFS $28.90` | `IFS.LM S/ 108.2` | `▲ +0.88%` | `8.2x` | `4.9%` |
| `[Logo SBP]` **Scotiabank Perú** | `— (matriz BNS $52.10)` | `SCOTIAC1 S/ 21.5` | `▲ +0.15%` | `10.1x`| `5.4%` |

> **[ERRATA v1.1]** BBVA Perú y Scotiabank Perú no tienen ADR propio en NYSE. La celda NYSE muestra `—` y, opcionalmente, la cotización de la matriz en `--ink-muted` con la etiqueta `MATRIZ` (`nyseIsParentCompany === true`). `Var. Día`, `P/E` y `Div. Yield` de esas dos filas se calculan **siempre** sobre la cotización BVL. Los valores de esta tabla son ilustrativos de formato, no datos.

* **Interacción de Fila:** Hacer clic en cualquiera de los 4 bancos carga inmediatamente su curva histórica (`1D | 1S | 1M | 1A`) y sus eventos Causa-Efecto en la **Terminal Gráfica** de arriba.
* **Banda Inferior SMV:** Si alguno de los 4 bancos reportó un **Hecho de Importancia en la SMV** en las últimas 48h, aparece debajo de la tabla un recuadro con borde izquierdo carmesí:
  `[🏛️ SMV HECHO DE IMPORTANCIA · BCP]: "Acuerdo de Directorio sobre distribución de dividendos..." [↗ Ver Doc Oficial]`.

#### Pestaña B: `[2. Tasas Reales en Perú (Reporte SBS)]`
Muestra en la misma tabla de `36px/fila` el comparativo real extraído de la SBS para los 4 bancos:
* **Depósito a Plazo 360d (Soles S/)** | **Depósito a Plazo 360d (USD $)** | **Tasa Hipotecaria Promedio (S/)** | **ROE (%)**.

---

## 5. ESPECIFICACIÓN DE LA COLUMNA IZQUIERDA: QUIOSCO, DEPORTES Y CULTURA LIMA

### 5.1 El Quiosco Visual de Portadas Impresas (`<PrintKioskModal />`)
* En la Columna Izquierda muestra una grilla `2x2` con las imágenes reales de las primeras planas impresas del día (*Gestión, El Comercio, La República, Financial Times / El País*).
* Al hacer clic en cualquier miniatura o en el botón **`[🔍 Abrir Quiosco de Portadas en Alta Resolución]`**, se abre un visor modal limpio (`border-radius: 0px`) que permite pasar con las flechas del teclado (`←` / `→`) por las portadas completas en papel del día con zoom óptico.

### 5.2 El Hub Deportivo y Esports (`<SportsAndEsportsHub />`)
Diseñado con resultados **100% directos y visibles al instante** (cero filtros de blur anti-spoiler):
1. **Cabecera Fija "Radar Blanquiazul" (`Alianza Lima`):**
   * Escudo oficial de **Alianza Lima** (`/logos/alianza-lima.png`), marcador del último partido, fecha/hora y rival del próximo encuentro, posición actual en la **Liga 1** y acceso directo al video resumen oficial de YouTube.
2. **Selector Compacto de Competiciones (`0ms`):**
   * Pestañas rápidas: `[Liga 1 y Libertadores]` · `[Champions y Europa]` · `[NBA / Tenis]` · `[F1 / UFC]` · `[Esports: LoL / CS2]`.
   * *En F1 y UFC:* Muestra el top 3 del último Gran Premio / horarios del próximo circuito de F1, y la cartelera estelar de UFC con nombres, récords (`27-1-0`) y resultado directo del combate.
   * *En Esports:* Muestra resultados y llaves de **Worlds / MSI / LCK / LEC de League of Legends** y Majors de **CS2**.

### 5.3 Cartelera Cultural de Lima (`<LimaCultureAgenda />`)
Lista editorial con miniatura vertical (`aspect-ratio: 2 / 3` para pósters de cine de TMDB o `16 / 9` para conciertos) que muestra:
* **Conciertos Confirmados en Lima:** Artista, recinto (*Estadio Nacional, Arena 1, Costa 21, Gran Teatro Nacional*), fecha exacta y link directo a *Teleticket / Joinnus*.
* **Cine en Cartelera Peruana:** Los 3 estrenos más relevantes de la semana con director y puntuación crítica.
* **Exposiciones en Lima:** Agenda activa del *MALI, MAC Lima y CC PUCP*.

---

## 6. NAVEGACIÓN DE TECLADO ESTILO TERMINAL BLOOMBERG (`<KeyboardCommandManager />`)

El periódico debe poder operarse al 100% sin tocar el mouse cuando estás en tu computadora:
* **`J` / `K`:** Mueve el foco visual (borde azul marino de `2px solid var(--accent-navy)`) hacia el siguiente / anterior dossier de la portada en `0ms`.
* **`Enter`:** Abre el Drawer *Semaform* del dossier enfocado.
* **`L`:** (Con el Drawer abierto) Alterna instantáneamente el idioma `[ES ⇄ EN Original]` en `0ms`.
* **`Esc`:** Cierra el Drawer, el Quiosco de portadas o el modal de IA.
* **`⌘K` o `Ctrl+K` (o tecla `/`):** Abre la consola global de **`[⚡ Preguntar a la IA / Buscar en Hemeroteca]`**.
* **`1`, `2`, `3`, `4`:** En la gráfica financiera, cambia la temporalidad entre `1D`, `1S`, `1M` y `1A` en `0ms`.