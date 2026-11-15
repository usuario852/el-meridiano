# 02 — SISTEMA DE DISEÑO EDITORIAL, TIPOGRAFÍA Y COREOGRAFÍA CINÉTICA
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Referencias de Dirección de Arte:** *The Economist* (autoridad, filetes carmesí, síntesis numérica), *The Guardian* (tipografía afilada de alto contraste, jerarquía modular), *Financial Times / Bloomberg Línea* (superficie cálida de papel, densidad tabular financiera).
**Ingeniería de Interacción:** Basada estrictamente en las reglas de Emil Kowalski (`emil-design-eng`, `animate`, `mobile-native`, `break-ui`, `review-animations`).

---

## 1. LEYES ANTI-"AI SLOP" (RESTRICCIONES GEOMÉTRICAS ABSOLUTAS)

Cualquier interfaz generada por un agente tiende por defecto a vicios visuales genéricos de plantillas SaaS. En **El Meridiano**, las siguientes reglas son bloqueantes (su incumplimiento hace fallar el test de Playwright):

1. **PROHIBICIÓN DE BORDES REDONDEADOS (`border-radius: 0px`):**
   * Ningún contenedor, fotografía, botón, etiqueta, input, tabla, modal, popover o drawer puede tener `rounded-sm`, `rounded-md`, `rounded-lg`, `rounded-xl` ni `rounded-full` (única excepción permitida: los puntos indicadores de `6px x 6px` en los gráficos o el indicador pulsante de "En Vivo").
   * La estética de prensa impresa exige ángulos rectos de **90 grados**.
2. **PROHIBICIÓN DE SOMBRAS FLOTANTES EN EL LIENZO (`box-shadow: none`):**
   * En la portada y las 3 columnas no existen tarjetas flotantes con sombra. La separación entre noticias y módulos se logra **exclusivamente mediante filetes (líneas divisorias continuas de `1px solid`)** y cambios sutiles en el tono del papel (`--bg-paper` vs. `--bg-surface`).
   * Solo los elementos superpuestos sobre el lienzo (el Drawer lateral y los Popovers de previsualización de enlaces/minigráficas) pueden usar una sombra estructural seca de borde (`-1px 0 0 var(--rule-heavy), -16px 0 40px rgba(17, 17, 17, 0.12)`).
3. **PROHIBICIÓN DE GRADIENTES DECORATIVOS Y BLANCO PURO:**
   * Prohibido usar `#FFFFFF` como fondo de página y prohibido usar gradientes lineales/radiales decorativos.

---

## 2. ARQUITECTURA CROMÁTICA: PAPEL PRENSA Y TINTA

```css
:root {
  /* Superficies de Papel Editorial (Lectura matutina sin fatiga visual) */
  --bg-paper: #F6F3EC;          /* Lienzo principal del periódico */
  --bg-surface: #EFECE4;        /* Módulos financieros, tabla de 4 bancos, Quiosco, cajas Semaform */
  --bg-surface-hover: #E6E2D8;  /* Estado hover sutil en filas de tablas y tarjetas */
  --bg-elevated: #FAF8F4;       /* Superficie del Drawer lateral y Popovers */
  --bg-inverse: #111111;        /* Franja superior del ticker bursátil y badges de alto contraste */

  /* Tintas Tipográficas */
  --ink-primary: #111111;       /* Negro carbón de imprenta para titulares, cuerpo y cifras */
  --ink-secondary: #423F39;     /* Sumillas, cargos de voceros, contexto secundario */
  --ink-muted: #757067;         /* Horas, créditos fotográficos, ejes de gráficos */
  --ink-on-inverse: #F6F3EC;    /* Texto sobre la franja negra superior */

  /* Sistema de Filetes Suizos (Rules & Hairlines) */
  --rule-hairline: #D4CFC3;     /* Filete continuo de 1px que divide columnas, filas y noticias */
  --rule-medium: #A8A295;       /* Filete de énfasis medio en tablas financieras */
  --rule-heavy: #111111;        /* Filete grueso de 2px o 3px para cabeceras de sección y Masthead */

  /* Acentos Editoriales de Identidad */
  --accent-crimson: #E3120B;    /* Rojo The Economist: Barra Finishable, alertas, filetes de portada */
  --accent-navy: #052962;       /* Azul The Guardian: Síntesis multi-fuente, píldoras vivas, enlaces */
  --accent-amber: #B45309;      /* Indicador de actualización intradía o caché verificado */

  /* Semántica Bursátil (Tonos secos de terminal financiera, nunca neón) */
  --market-up-ink: #096A48;
  --market-up-bg: rgba(9, 106, 72, 0.09);
  --market-down-ink: #C81E1E;
  --market-down-bg: rgba(200, 30, 30, 0.09);

  /* Curvas Cinéticas Oficiales (Emil Kowalski) */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
}

/* Modo Tinta Invertida (Para los pulsos nocturnos de las 19:00 y 21:00 PM) */
[data-theme="night"] {
  --bg-paper: #121210;
  --bg-surface: #1A1916;
  --bg-surface-hover: #24221E;
  --bg-elevated: #1E1D1A;
  --bg-inverse: #0A0A09;
  --ink-primary: #EDEAE2;
  --ink-secondary: #B8B3A8;
  --ink-muted: #7D7970;
  --rule-hairline: #2C2A26;
  --rule-medium: #45423B;
  --rule-heavy: #EDEAE2;
  --accent-crimson: #FF3B30;
  --accent-navy: #6B9EFF;
  --market-up-ink: #2DD4BF;
  --market-up-bg: rgba(45, 212, 191, 0.12);
  --market-down-ink: #F87171;
  --market-down-bg: rgba(248, 113, 113, 0.12);
}
```

---

## 3. INGENIERÍA TIPOGRÁFICA (OPCIÓN 2: MODERNA FILOSA)

El carácter de **El Meridiano** reside en el contraste dramático entre sus 4 familias tipográficas. Ninguna puede sustituirse por fuentes del sistema (`Arial`, `Inter` o `Georgia`).

### 3.1 Carga de Fuentes (OBLIGATORIO: `next/font/google` en `src/app/layout.tsx`)
> **[ERRATA v1.1]** En producción NO se usa `@import` (bloquea el render y provoca FOUT). Las 4 familias existen en `next/font/google` y se exponen como variables CSS:

```tsx
// src/app/layout.tsx
import { Fraunces, Newsreader, Plus_Jakarta_Sans, Geist_Mono } from 'next/font/google';

const fraunces = Fraunces({ subsets: ['latin'], axes: ['opsz', 'SOFT', 'WONK'], style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const newsreader = Newsreader({ subsets: ['latin'], axes: ['opsz'], style: ['normal', 'italic'], variable: '--font-serif', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-ui', display: 'swap' });
const geistMono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-mono', display: 'swap' });

// <html lang="es" className={`${fraunces.variable} ${newsreader.variable} ${jakarta.variable} ${geistMono.variable}`}>
```

El `@import` siguiente queda solo como referencia para prototipos en Claude Chat (HTML suelto):

```css
@import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;0,9..144,800;1,9..144,600;1,9..144,700&family=Geist+Mono:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');
```

### 3.2 Escala, Ajustes Ópticos y Reglas Anti-Desborde en Español (`break-ui`)
El idioma español tiene palabras y oraciones ~30% más largas que el inglés. Es obligatorio aplicar las siguientes reglas tipográficas:

| Rol | Familia y Configuración CSS | Tamaño / Línea / Kerning | Regla de Comportamiento |
| :--- | :--- | :--- | :--- |
| **Masthead (Nombre del Diario)** | `'Fraunces', serif`<br>`font-variation-settings: "opsz" 144, "SOFT" 0, "WONK" 1;` | `clamp(2.4rem, 4vw, 3.8rem)`<br>`font-weight: 800`<br>`letter-spacing: -0.04em` | Centrado o alineado al eje principal con doble filete inferior (`3px` + `1px`). |
| **Titular de Gran Portada (Hero Lead Story)** | `'Fraunces', serif`<br>`font-variation-settings: "opsz" 72, "SOFT" 0;` | `clamp(2.1rem, 3.1vw, 3.25rem)`<br>`line-height: 1.04`<br>`letter-spacing: -0.03em` | `text-wrap: balance;` obligatorio. Permite palabras clave en `italic` para acento editorial. |
| **Titulares de Dossier (Columna Central)** | `'Fraunces', serif`<br>`font-variation-settings: "opsz" 48, "SOFT" 0;` | `clamp(1.25rem, 1.5vw, 1.55rem)`<br>`line-height: 1.15`<br>`letter-spacing: -0.02em` | `text-wrap: balance;`. Máximo 3 líneas visibles en tarjeta cerrada; nunca truncar con `...` a mitad de una cifra. |
| **Titulares Compactos (Quiosco / Deportes / Secundarios)** | `'Fraunces', serif`<br>`font-weight: 600` | `16px` (`1rem`)<br>`line-height: 1.22`<br>`letter-spacing: -0.015em` | Ideal para listas densas de alta escaneabilidad. |
| **Sumillas de Portada (`deck_summary`)** | `'Newsreader', serif`<br>`font-weight: 400` | `15.5px` (`0.968rem`)<br>`line-height: 1.48`<br>`color: var(--ink-secondary)` | `text-wrap: pretty;`. Conecta el titular con los datos duros e incrusta las Píldoras Financieras Vivas. |
| **Cuerpo de Lectura en Drawer (`verified_facts`)** | `'Newsreader', serif`<br>`font-weight: 400` | `17.5px` (`1.09rem`)<br>`line-height: 1.64`<br>`max-width: 62ch` | Capitular editorial (Drop Cap) en el primer párrafo del Drawer (`font-family: Fraunces; font-size: 3.1rem; float: left; line-height: 0.82; padding-right: 10px;`). |
| **Citas Textuales (`quotes`)** | `'Newsreader', serif`<br>`font-style: italic; font-weight: 500` | `18px`<br>`line-height: 1.5` | Borde izquierdo de `3px solid var(--accent-crimson)` o `var(--accent-navy)`. |
| **Kicker / Etiquetas de Sección y Botones UI** | `'Plus Jakarta Sans', sans-serif`<br>`font-weight: 700; text-transform: uppercase;` | `11px` (`0.6875rem`)<br>`letter-spacing: 0.07em` | Ej: `ECONOMÍA · PERÚ` (en rojo `#E3120B`) o `SÍNTESIS DE 4 MEDIOS` (en azul `#052962`). |
| **Datos Financieros, 4 Bancos, Precios y Horas** | `'Geist Mono', monospace`<br>`font-variant-numeric: tabular-nums slashed-zero;` | `12.5px` en tablas (`height: 36px`)<br>`11.5px` en metadatos de hora | **Regla inquebrantable:** Todo número, porcentaje, divisa o marcador deportivo va en `Geist Mono` con `tabular-nums`. |

---

## 4. MAQUETACIÓN ESPACIAL: GRAN PORTADA + GRILLA SUIZA DE 12 COLUMNAS

El contenedor principal tiene `max-width: 1640px`, centrado con `margin: 0 auto`, `padding: 0 20px` en Desktop (`0 12px` en Mobile), y bordes laterales visibles `1px solid var(--rule-hairline)`.

### 4.1 Niveles Estructurales Verticales (De arriba hacia abajo)

#### Nivel 0: Barra "Finishable" de Progreso + Cinta Bursátil (Sticky Top)
* **Barra de Progreso de Edición (`height: 2px`):** En el borde superior absoluto de la ventana, una línea en `--accent-crimson` (`#E3120B`) cuyo ancho (`transform: scaleX(...)` con `transform-origin: left`) refleja qué fracción de los dossiers principales del día ya abriste.
* **Cinta Bursátil Oscura (`background: var(--bg-inverse)`, `height: 32px`):**
  * Muestra en una fila horizontal con `Geist Mono 11.5px`:
    `BCRP USD/PEN: Compra 3.742 | Venta 3.749 ▲+0.12%` · `EUR/PEN: 4.02` · `BVL Gral: +0.45%` · `S&P 500: +0.68%` · `Nasdaq: +0.92%` · `Cobre: $4.21/lb ▲` · `Oro: $2,648/oz ▲` · `WTI: $71.40` · `BTC: $89,420` · `ETH: $3,180`.
  * A la derecha de la cinta: Estado del motor (`● EDICIÓN 06:45 AM VERIFICADA · PRÓXIMO PULSO: 09:00 AM`) y botón de cambio de tema (`[☀ Papel / ☾ Tinta Nocturna]`).

#### Nivel 1: El Masthead (Cabecera Editorial y Controles de Mando)
* **Fila Superior del Masthead:**
  * *Izquierda:* Fecha completa en Lima (`DOMINGO 15 DE NOVIEMBRE, 2026 · LIMA, PERÚ`), clima actual (`19°C · UV 6`) y botón `[📅 Hemeroteca]`.
  * *Centro:* Título monumental **EL MERIDIANO** en *Fraunces* con el subtítulo *"Síntesis Multi-Fuente, Mercados y Análisis de Doble Eje"*.
  * *Derecha:*
    1. **Conmutador de Tiempo (`0ms`):** `[Edición 06:45 AM]` ⇄ `[Pulso En Vivo c/2h]`.
    2. **Botón Destacado `[⚡ Preguntar a la IA (⌘K)]`:** Borde `1px solid var(--ink-primary)`, fondo `--bg-surface`.
* **Fila Inferior del Masthead (Barra de Filtros y Macro-Hilos Vivos):**
  * Separada por un filete superior de `2px solid var(--rule-heavy)` y un filete inferior de `1px solid var(--rule-hairline)`.
  * *Izquierda (Filtro Geográfico y Categorías — `0ms`):* `[Todo (100%)]` | `[Perú 🇵🇪 (50%)]` | `[Mundo 🌍 (50%)]` — `Economía` · `Política` · `Deportes` · `Cultura`.
  * *Centro-Derecha (Los 4 Macro-Hilos Vivos Permanentes):*
    Píldoras cuadradas con ícono de carpeta viva:
    `[▸ Hilo: Banca y BCRP]` · `[▸ Hilo: Congreso y Política]` · `[▸ Hilo: Geopolítica, IA y Mercados]` · `[▸ Hilo: Alianza Lima y Élite]` + Buscador rápido `[🔍 Filtrar...]`.

#### Nivel 2: La Gran Portada (Above the Fold — El Impacto Inicial)
Al abrir la página a las 6:45 AM, el lector recibe el impacto de una **Gran Portada de Diario** dividida en una grilla de **12 columnas** con filetes verticales continuos de `1px solid var(--rule-hairline)`:

* **Columna Central Dominante (Columnas 4 a 9 — 6 columnas de ancho):**
  * **El Dossier #1 de Gran Portada (`isLeadStory: true`):**
    * Filete superior de `3px solid var(--accent-crimson)`.
    * Kicker: `[ECONOMÍA · PERÚ]` + `[DOSSIER CONSOLIDADO DE 4 MEDIOS]` + Si tuvo actualización intradía, banda ámbar: `[ACTUALIZACIÓN 11:00 AM: QUÉ CAMBIÓ HOY]`.
    * **Titular Gigante en `Fraunces` (42px–52px)** desintoxicado de adjetivos emocionales.
    * **Fotografía Periodística Real HD (`aspect-ratio: 16 / 9`, `border-radius: 0px`):** Con pie de foto y crédito de agencia debajo en `11.5px`.
    * **Fila de 3 Cifras Maestras (`keyFiguresGrid`):** Tres bloques horizontales separados por filetes de `1px` mostrando los números clave en `Geist Mono 18px bold`.
    * **Sumilla Editorial Densa (`Newsreader 16px`):** Con **Píldoras Financieras Vivas** incrustadas dentro de las oraciones y citas destacadas.
    * **Barra de Fuentes Originales y Acción:** Botones con los logos reales de cada diario (`[Logo Bloomberg Línea]`, `[Logo Gestión]`, `[Logo El Comercio]`) con *Hover Peek* + Botón principal **`[Leer Dossier Semaform y Contrapeso Steelman (↵)]`**.
  * **Sub-Grilla de Portada (Debajo del Dossier #1):**
    * Dos columnas simétricas (3 cols + 3 cols) con los Dossiers #2 y #3 (con fotos `4:3` o **Modo Tipográfico Puro** si no hay foto real), seguidos del resto de los 20+ dossiers del día.

* **Columna Izquierda: Quiosco Visual, Agenda de Lima y Pulso Deportivo/Cultural (Columnas 1 a 3 — 3 columnas de ancho):**
  1. **Módulo 1 — Quiosco Matutino 06:45 AM (Portadas Impresas Reales):**
     * Muestra en cuadrícula `2x2` las miniaturas reales de las portadas en papel del día (*Gestión, El Comercio, La República, Financial Times / El País*) + lista de titulares de tapa. Al hacer clic en cualquier portada, abre un visor de alta resolución.
  2. **Módulo 2 — Agenda del Día (Hora Exacta de Lima):**
     * Línea de tiempo vertical con `Geist Mono`: hora exacta (`08:30`, `10:00`, `14:00`, `20:00`), categoría y qué se espera hoy (sesiones del BCRP/FED, votaciones del Congreso, partidos del día).
  3. **Módulo 3 — Hub Deportivo y Cultural en Lima:**
     * Tarjeta prioritaria de **Alianza Lima** + Top 5 de **Liga 1** + Marcadores directos de **Champions, Libertadores, Premier, LaLiga, Serie A, NBA, F1, UFC, Tenis y Esports (LoL/CS2)** con botón de video resumen de YouTube.
     * Cartelera de **Conciertos Confirmados en Lima**, **Estrenos de Cine (TMDB)** y **Exposiciones**.

* **Columna Derecha: Terminal Financiera, Los 4 Bancos y Tu Psicología (Columnas 10 a 12 — 3 columnas de ancho):**
  1. **Módulo 1 — Gráfico Interactivo con Marcadores Causa-Efecto (`lightweight-charts`):**
     * Cabecera con selector instantáneo (`0ms`) del activo activo (por defecto `USD/PEN` o `BAP`, pero cambia al hacer clic en cualquier banco o commodity de abajo) y botones de temporalidad `[1D | 1S | 1M | 1A]`.
     * Sobre la curva del gráfico se pintan los **Marcadores Editoriales (`●`)** en los días de pico; al pasar el cursor muestra el titular exacto de qué noticia causó ese movimiento.
  2. **Módulo 2 — Radar Obligatorio de los 4 Grandes Bancos Peruanos (`36px` por fila):**
     * Tabla de alta precisión con los logos reales de **BCP (`BAP` / `CREDITC1`), BBVA Perú (`BBVAC1`), Interbank (`IFS` / `IFS.LM`) y Scotiabank Perú (`SCOTIAC1`)**.
     * **[ERRATA v1.1]** BBVA Perú y Scotiabank Perú **no cotizan en NYSE**. `BBVA` (NYSE) es la matriz española y `BNS` (NYSE) la matriz canadiense: si se muestran, van en gris `--ink-muted` con la etiqueta `MATRIZ` y **nunca** se usan para P/E ni Dividend Yield del banco peruano (esos múltiplos salen de la cotización BVL y los EEFF locales).
     * Muestra simultáneamente cotización NYSE (USD) y BVL (S/), variación %, P/E, Dividend Yield, sub-pestaña de **Tasas SBS Reales** (Depósitos a plazo 360d y Tasa Hipotecaria) y alerta del último **Hecho de Importancia en la SMV**.
  3. **Módulo 3 —Tabla de Commodities, Bolsas y Cripto (`BTC` y `ETH`):**
     * Con altura de fila `36px` y clic directo para cargar su curva en el gráfico superior.
  4. **Módulo 4 — Calculadora Rápida Multi-Divisa (PEN ⇄ USD ⇄ EUR ⇄ BTC):**
     * Inputs en `Geist Mono` que calculan en vivo al tipo de cambio oficial del BCRP del día.
  5. **Módulo 5 — Espejo Cognitivo y Algoritmo de Doble Eje:**
     * Barras bipolares de tus 4 coordenadas (*Mercado vs. Estado*, *Institucional vs. Ruptura*, *Atlantismo vs. Multipolaridad*, *Corto Plazo vs. Estructural*), tu **Índice de Rigor Epistémico (%)**, tus temas de mayor velocidad de atracción y alerta de **Puntos Ciegos del día**.

---

## 5. REGLA DEL "MODO TIPOGRÁFICO PURO" (FALLBACK VISUAL SIN FOTOS FEAS)

Cuando un dossier no cuente con una fotografía periodística real HD verificada (`assetType === 'PURE_TYPOGRAPHIC_FALLBACK'`) o si la imagen externa falla al cargar (`onError`):
* **Prohibido** mostrar un ícono de imagen rota, un cuadro gris vacío o una foto genérica de stock.
* El componente renderiza automáticamente una **Lámina Tipográfica Estilo *The Economist***:
  * Fondo `--bg-surface` (`#EFECE4`), borde superior de `2px solid var(--ink-primary)`, mostrando en tamaño gigante (`Fraunces 32px Italic` o `Geist Mono 36px Bold`) la cifra maestra del artículo o la cita textual más contundente entre comillas tipográficas (`“...”`) con el sello del vocero debajo.

---

## 6. COREOGRAFÍA CINÉTICA Y FÍSICAS (REGLAS ESTRICTAS EMIL KOWALSKI)

Toda transición en **El Meridiano** obedece el árbol de decisión de frecuencia y propósito:

### 6.1 Acciones de Frecuencia Alta (100+ veces) → `0ms` (CERO ANIMACIÓN)
Las siguientes interacciones deben ocurrir de manera **instantánea** (`transition: none`), porque cualquier animación retrasa la lectura analítica:
* Navegación por teclado entre noticias (`J` para bajar, `K` para subir, `Esc` para cerrar).
* Cambio de filtro geográfico (`Todo | Perú | Mundo`) o de categoría.
* Conmutador `[Edición 06:45 AM] ⇄ [Pulso En Vivo c/2h]`.
* Conmutador bilingüe **`[ES ⇄ EN Original]`** dentro del Drawer.
* Selección de un banco o commodity para actualizar el gráfico de `lightweight-charts` o cambio entre `1D | 1S | 1M | 1A`.

### 6.2 Feedback Físico de Presión (Botones, Píldoras y Fuentes) → `140ms var(--ease-out)`
```css
.pressable-editorial {
  transition: transform 140ms var(--ease-out), background-color 140ms ease;
}
.pressable-editorial:active {
  transform: scale(0.97);
}
```
* Nunca animar `width`, `height`, `margin` o `top/left`. Solo `transform` y `opacity` en GPU.

### 6.3 Popovers Anclados (*Hover Peek* de Diarios y Minigráficas de Píldoras Vivas) → `150ms var(--ease-out)`
Cuando pasas el cursor sobre una **Píldora Financiera Viva** dentro de un párrafo o sobre el botón de un diario original (`↗ Bloomberg Línea`):
```css
.editorial-popover {
  transform-origin: var(--transform-origin, bottom center);
  transition: opacity 150ms var(--ease-out), transform 150ms var(--ease-out);
}
.editorial-popover[data-starting-style],
.editorial-popover[data-ending-style] {
  opacity: 0;
  transform: scale(0.96) translateY(4px);
}
/* Si el lector mueve el mouse de un enlace al enlace vecino, el segundo abre en 0ms */
.editorial-popover[data-instant] {
  transition-duration: 0ms;
}
```

### 6.4 El Panel Lateral "Semaform" (Drawer con `vaul`) → `380ms var(--ease-drawer)`
* **En Desktop (`>= 1024px`):** Se desliza desde el borde derecho (`width: 680px`, `max-width: 92vw`), usando `transform: translate3d(100%, 0, 0) → translate3d(0, 0, 0)` con curva `cubic-bezier(0.32, 0.72, 0, 1)`.
* **En Mobile (`< 1024px`):** Actúa como un *Bottom Sheet* nativo (`height: 92dvh`, usando `dvh` para evitar el bug de `100vh` en Safari iOS), soportando arrastre 1:1 con el dedo, proyección de velocidad al soltar (flick para cerrar) y amortiguación (*rubber-banding*) si se estira hacia arriba.

### 6.5 Protección Táctil (`mobile-native`) y Accesibilidad
```css
/* Evita que los teléfonos se queden con el estado hover pegado tras un toque */
@media (hover: hover) and (pointer: fine) {
  .dossier-card:hover .dossier-headline {
    color: var(--accent-navy);
  }
}

/* Elimina destellos grises/azules al tocar en iOS/Android */
* {
  -webkit-tap-highlight-color: transparent;
}

/* Evita que iOS haga auto-zoom al tocar el buscador o el input de la IA */
input, select, textarea {
  font-size: 16px;
}

/* [ERRATA v1.1] Antes: `transition-duration: 120ms !important` en `*`, lo que AÑADÍA 120ms
   a las interacciones que deben ser 0ms (popover [data-instant], toggles). Ahora se eliminan
   los desplazamientos/escalas y se conserva solo el fundido de opacidad. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
  }
  .pressable-editorial:active { transform: none; }
  .editorial-popover[data-starting-style],
  .editorial-popover[data-ending-style] { transform: none; }
}
```