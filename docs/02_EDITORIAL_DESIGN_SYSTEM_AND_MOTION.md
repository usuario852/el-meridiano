# 02 — SISTEMA DE DISEÑO EDITORIAL, TIPOGRAFÍA Y COREOGRAFÍA CINÉTICA (v1.2 · periódico orgánico, sin serif)
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Referencias de Dirección de Arte:** *The Economist* (gráficos de datos como imagen principal, rojo de marca, recuadros de cifras), *The Guardian* (color por sección, kickers de color antes del titular, jerarquía modular), un diario de papel real (cabecera centrada con orejas, línea de fecha con número de edición, columnas de texto con filetes). **Referencia viva:** `design/prototipo-v2.html`.
**Ingeniería de Interacción:** Basada estrictamente en las reglas de Emil Kowalski (`emil-design-eng`, `animate`, `mobile-native`, `break-ui`, `review-animations`).

---

## 1. LEYES DE LA EDICIÓN IMPRESA (RESTRICCIONES BLOQUEANTES)

> **[ERRATA v1.2 · 2026-11-15] Nueva dirección visual aprobada por el lector:** periódico de papel, orgánico y real, al estilo de *The Economist* y *The Guardian*, **sin ninguna fuente serif**. Reemplaza la v1.0 (Fraunces/Newsreader, radio 0 absoluto, cinta negra de terminal). La referencia visual viva es `design/prototipo-v2.html`: ante cualquier duda de aspecto, se copia de ahí.

Cualquier interfaz generada por un agente cae por defecto en plantillas SaaS. En **El Meridiano** estas reglas son bloqueantes (el test 1 de Playwright verifica las marcadas con ✓):

1. **CERO SERIF (✓):** ninguna familia serif en ningún texto, ni siquiera en citas o capitulares. Solo `Libre Franklin` y `Source Sans 3` (§3).
2. **RADIOS POR FUNCIÓN, NO POR COSTUMBRE (✓ en el lead):**
   * `0px` en todo lo **editorial**: tarjetas de noticia, el dossier de Gran Portada, recuadros, gráficos, fotos, ilustraciones, tablas y portadas del quiosco. La página se lee como papel cortado.
   * `999px` (cápsula) solo en **controles**: botones de la barra superior, filtros de tema, pestañas, chips del analista, conmutadores y el input de pregunta.
   * `6–10px` solo en **superficies flotantes**: popovers, modales, toast; el bottom sheet móvil lleva `14px 14px 0 0`.
   * Círculos solo como marca de dato: logos de los 4 bancos, puntos de gráficos, nodos del semáforo legal y cursores de las barras bipolares.
3. **SIN TARJETAS FLOTANTES EN EL LIENZO:** la separación entre noticias se logra con **filetes** (`1px solid var(--rule)`) y con recuadros de tono (`--box`). Sombra solo en: el Drawer, popovers, modales, toast y la "sombra de papel" de las miniaturas del quiosco (`0 1px 0 var(--rule-2), 0 3px 10px rgba(26,25,23,.08)`).
4. **SIN BLANCO PURO NI GRADIENTES DECORATIVOS:** el fondo es papel (`#F4F0E7`) con grano sutil (ruido SVG `feTurbulence` al 5.5% de opacidad, desactivado en modo noche). Solo se permite un `mask-image` de desvanecimiento al borde de franjas con scroll horizontal.
5. **NADA DE ESTÉTICA DE TERMINAL:** sin fuentes monoespaciadas, sin cinta negra fija, sin etiquetas en mayúsculas espaciadas en cada módulo. Las mayúsculas quedan para pocas etiquetas cortas (orejas de la cabecera, "Mercados").

---

## 2. COLOR: PAPEL, TINTA Y COLOR POR SECCIÓN

```css
:root {
  /* Papel */
  --paper: #F4F0E7;       /* Lienzo principal (papel de diario) */
  --paper-hi: #FBF9F4;    /* Hoja del Drawer, popovers, modales, fondo de gráficos */
  --box: #EAE3D5;         /* Recuadros: "Las cifras", auditoría, SMV, datos empíricos, marcador */

  /* Tinta */
  --ink: #1A1917;         /* Titulares, cuerpo y cifras */
  --ink-2: #3D3A35;       /* Bajadas (standfirst), texto secundario */
  --muted: #67625A;       /* Horas, créditos, ejes, metadatos */

  /* Filetes */
  --rule: #D6CEBE;        /* Filete fino entre noticias y columnas */
  --rule-2: #B9AF9C;      /* Bordes de controles, filete medio */
  --rule-strong: #1A1917; /* Doble filete de la cabecera (3px + 1px) y cierres de sección */

  /* Color por sección (pilares estilo The Guardian) */
  --eco: #C70000;         /* Economía · también acento de marca (punto del logo, capitular, barra de progreso) */
  --pol: #052962;         /* Política */
  --dep: #00618F;         /* Deportes */
  --cul: #735A3D;         /* Cultura */

  /* Mercados (forma ▲▼ además de color; nunca solo color) */
  --up: #146B41;
  --down: #B3261E;

  /* Gráficos (estilo semanario) */
  --chart-1: #2E5E8C;     /* Serie principal */
  --chart-2: #9DB7CF;     /* Serie secundaria */
  --chart-grid: #D6CEBE;  /* Rejilla horizontal */

  --mark: #FCEB8C;        /* Resaltador amarillo: palabras cargadas, hemeroteca, "Qué cambió hoy" */

  /* Curvas cinéticas oficiales (Emil Kowalski) */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
}

/* Modo noche: manual (botón "Modo noche" en la franja superior, recordado en localStorage). */
[data-ink="night"] {
  --paper: #171614; --paper-hi: #1E1C1A; --box: #26231F;
  --ink: #ECE7DC; --ink-2: #C9C3B6; --muted: #9C968A;
  --rule: #36322C; --rule-2: #4E4940; --rule-strong: #ECE7DC;
  --eco: #FF6B5E; --pol: #8FB0F0; --dep: #5CB8E8; --cul: #D5B58A;
  --up: #4CC98A; --down: #FF7B70; --mark: #5C4F12;
  --chart-1: #8FB8E0; --chart-2: #3E5A75; --chart-grid: #36322C;
}
```

**Uso del color de sección:** cada tarjeta, el Drawer y cada módulo llevan la clase `sec-ECONOMIA | sec-POLITICA | sec-DEPORTES | sec-CULTURA`, que fija `--sec`. Con él se pintan el *kicker* del titular, la línea superior de los recuadros, el número de cámara y la capitular del Drawer. El resto de la página es tinta sobre papel.

**Contraste verificado (WCAG AA ≥ 4.5:1):** todos los tokens de texto pasan sobre `--paper`, y sobre `--box` en los recuadros. Si se agrega un color nuevo, debe medirse antes de usarse.

---

## 3. TIPOGRAFÍA: DOS SANS DE DIARIO (CERO SERIF)

| Familia | Rol | Por qué |
| :--- | :--- | :--- |
| **Libre Franklin** (variable, 300–900) | Cabecera, titulares, kickers, cifras grandes, botones, encabezados de sección | Heredera de la *Franklin Gothic*, la sans clásica de los titulares de diario. Da voz de periódico sin serif. |
| **Source Sans 3** (variable, 300–800) | Bajadas, cuerpo de lectura, tablas, metadatos | Humanista y cálida: aguanta textos largos en el Drawer a 18.5px. |

No hay fuente monoespaciada. **Toda cifra** (precios, porcentajes, marcadores, horas, tablas) usa `font-variant-numeric: tabular-nums lining-nums` en la familia de su contexto.

### 3.1 Carga de fuentes (`next/font/google` en `src/app/layout.tsx`)

```tsx
// src/app/layout.tsx
import { Libre_Franklin, Source_Sans_3 } from 'next/font/google';

const franklin = Libre_Franklin({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--f-head', display: 'swap' });
const sourceSans = Source_Sans_3({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--f-text', display: 'swap' });

// <html lang="es" className={`${franklin.variable} ${sourceSans.variable}`}>
// CSS: body { font-family: var(--f-text), system-ui, 'Segoe UI', Roboto, Arial, sans-serif; }
//      h1, h2, h3, .kicker { font-family: var(--f-head), 'Franklin Gothic Medium', 'Arial Narrow', Arial, sans-serif; }
```

Referencia para prototipos en HTML suelto:
```css
@import url('https://fonts.googleapis.com/css2?family=Libre+Franklin:ital,wght@0,300..900;1,400..700&family=Source+Sans+3:ital,wght@0,300..800;1,400..600&display=swap');
```

### 3.2 Escala tipográfica y reglas para el español (`break-ui`)
El español tiene palabras ~30% más largas que el inglés: todo titular lleva `text-wrap: balance` y todo párrafo `text-wrap: pretty`.

| Rol | Familia y peso | Tamaño / interlínea / tracking | Regla de comportamiento |
| :--- | :--- | :--- | :--- |
| **Cabecera "El Meridiano."** | Franklin 850 | `clamp(2.6rem, 1.2rem + 4.6vw, 5.4rem)` / `0.9` / `-0.045em` | Centrada (es la única pieza centrada). El punto final va en `--eco`. Lema debajo en Source Sans *italic* 14px `--muted`. |
| **Titular de Gran Portada** | Franklin 800 | `clamp(2.1rem, 1rem + 2.6vw, 3.55rem)` / `1.02` / `-0.03em` | Alineado a la izquierda. Sin adjetivos emocionales. |
| **Bajada de Gran Portada (standfirst)** | Source Sans 400 | `20px` / `1.4` | `--ink-2`. Lleva las Píldoras Financieras Vivas en versión compacta. |
| **Cuerpo de Gran Portada** | Source Sans 400 | `16.5px` / `1.55` | **Dos columnas de texto** con filete entre ellas (`columns: 2; column-rule: 1px solid var(--rule)`), `hyphens: auto` y capitular Franklin 800 en `--eco`. Una columna en móvil. |
| **Titular de tarjeta** | Franklin 700 | `22px` (`27px` si es ancha) / `1.12` / `-0.018em` | Empieza con un **kicker** en color de sección y barra: `Banca / Utilidades de la banca…`. El kicker es una palabra complementaria (no repite la primera del titular). |
| **Bajada de tarjeta** | Source Sans 400 | `16px` / `1.5` | `--ink-2`. |
| **Sobrelínea (overline)** | Franklin 700 | `13px` | En `--sec`: `Economía · Perú` + `Síntesis de 4 medios` en `--muted`. |
| **Encabezado de módulo** | Franklin 800 | `17px` | Filete superior de `3px` en `--sec` (o tinta). Nota a la derecha en Source Sans 13px `--muted`. |
| **Titular del Drawer** | Franklin 800 | `clamp(1.9rem, 1.3rem + 1.5vw, 2.6rem)` / `1.05` | — |
| **Cuerpo del Drawer (`verified_facts`)** | Source Sans 400 | `18.5px` / `1.62`, `max-width: 64ch` | Capitular Franklin 800 en `--sec`. |
| **Citas (`quotes`)** | Franklin 600 | `21px` / `1.3` | Sin cursiva serif: comillas tipográficas “ ” en `--sec`. Atribución en Source Sans 14px. |
| **Cifras grandes ("Las cifras", fila de 3 cifras)** | Franklin 800 | `24–26px` / `-0.02em` | `tabular-nums`. Etiqueta debajo en Source Sans 13.5px. |
| **Tablas (bancos, mercados, Liga 1)** | Source Sans 400 | `14–14.5px`, fila de `34–38px` | Cabecera en Franklin 700 12px `--muted` con filete inferior de tinta. |
| **Botones y controles** | Franklin 600 | `12.5–15px` | Cápsula `999px` (§1.2). |

---

## 4. MAQUETACIÓN ESPACIAL: GRAN PORTADA + GRILLA SUIZA DE 12 COLUMNAS

El contenedor principal tiene `max-width: 1480px`, centrado con `margin: 0 auto` y `padding: 0 32px` en Desktop (`0 18px` en Mobile). Sin bordes laterales: el papel ocupa toda la ventana. Las columnas se separan con filetes verticales de `1px solid var(--rule)`.

### 4.1 Niveles Estructurales Verticales (De arriba hacia abajo)

#### Nivel 0: Barra de progreso + Franja superior
* **Barra de progreso de la edición (`height: 3px`, `--eco`):** en el borde superior de la ventana; `transform: scaleX(leídos / total)` con `transform-origin: left`.
* **Franja superior (en papel, sin fondo negro):** a la izquierda la fecha (`Domingo 15 de noviembre de 2026 · Lima, Perú`); a la derecha tres botones cápsula: `Hemeroteca`, `Preguntar a la IA ⌘K` y `Modo noche`. Filete inferior `1px var(--rule)`.

#### Nivel 1: La cabecera del diario
* **Fila de cabecera (grilla `1fr auto 1fr`):**
  * *Oreja izquierda:* `EL TIEMPO EN LIMA`, ícono ilustrado y `19 °C, nublado parcial. Índice UV 6`.
  * *Centro:* **El Meridiano.** (Franklin 850, punto en `--eco`) y el lema en cursiva: *"Lo que pasó, lo que dicen todos los lados y lo que viene"*.
  * *Oreja derecha:* `ESTA EDICIÓN` · `Cerrada a las 06:45. Próxima actualización: 09:00` + conmutador cápsula `[Edición 06:45 | En vivo c/2h]` (`0ms`).
* **Línea de fecha:** doble filete (`3px` arriba, `1px` abajo, tinta) con `Año I · Número N · Edición dominical | Síntesis de 25 medios peruanos e internacionales | Lima, 15.11.2026`.
* **Navegación de secciones:** `Portada · Perú · Mundo` + `Economía · Política · Deportes · Cultura` (cada una en su color, con subrayado de `4px` al activarse, `0ms`) + `Temas:` con los 4 macro-hilos como cápsulas (`Banca y BCRP`, `Congreso`, `Geopolítica e IA`, `Alianza Lima`) + buscador cápsula.
* **Franja de mercados (en papel, con scroll horizontal y desvanecimiento al borde):** `MERCADOS  Dólar BCRP 3.749 ▲0.12% · Euro 4.020 ▼0.08% · BVL General · S&P 500 · Nasdaq · Cobre · Oro · Petróleo · Bitcoin`, todo con `tabular-nums`.

#### Nivel 2: La Gran Portada (Above the Fold — El Impacto Inicial)
Al abrir la página a las 6:45 AM, el lector recibe el impacto de una **Gran Portada de Diario** dividida en una grilla de **12 columnas** con filetes verticales continuos de `1px solid var(--rule)`:

* **Columna Central Dominante (Columnas 4 a 9 — 6 columnas de ancho):**
  * **El Dossier #1 de Gran Portada (`isLeadStory: true`):**
    * Sobrelínea en `--sec`: `Economía · Perú` + `Síntesis de 4 medios`. Si tuvo actualización intradía, banda en resaltador amarillo (`--mark`) con borde izquierdo de sección: **Actualización 11:00.** *Qué cambió hoy…*
    * **Titular** en Franklin 800 (§3.2), sin adjetivos emocionales.
    * **Bajada (standfirst)** de 20px con Píldoras Financieras Vivas compactas.
    * **Firma:** `Por la redacción de El Meridiano · Con información de Bloomberg Línea, Gestión… · Lima, 06:45`, entre filetes finos.
    * **Imagen principal (`border-radius: 0`):** foto periodística real HD si existe (`REAL_PRESS_PHOTO`, `16 / 9`); si no, un **gráfico de datos editorial** o una **ilustración** (§5). Siempre con pie de crédito: `Gráfico: El Meridiano con datos del MEF`.
    * **Cuerpo en dos columnas** con capitular roja (los dos primeros párrafos de `verifiedFactsParagraphsEs`) + enlace subrayado en `--sec`: `Leer el dossier completo, con las dos posturas →`.
    * **Recuadro "Las cifras"** a la derecha del cuerpo (`--box`, filete superior `3px --sec`): las 3 `keyFiguresGrid` en Franklin 800 26px.
    * **Línea de fuentes:** `Así lo contaron: Bloomberg Línea · Gestión · La República · Reuters`, cada nombre con *Hover Peek*.
  * **Sub-Grilla de Portada (Debajo del Dossier #1):**
    * Dos columnas con filetes superiores. La primera historia va **ancha** (imagen a la izquierda, texto a la derecha); las siguientes van en pares, con imagen arriba cuando la tienen. Tras la 5.ª historia se inserta la **Auditoría Dominical** (solo los domingos) como recuadro ancho. La última historia sin pareja ocupa todo el ancho.

* **Columna Izquierda: Quiosco Visual, Agenda de Lima y Pulso Deportivo/Cultural (Columnas 1 a 3 — 3 columnas de ancho):**
  1. **Módulo 1 — Quiosco Matutino 06:45 AM (Portadas Impresas Reales):**
     * Muestra en cuadrícula `2x2` las miniaturas reales de las portadas en papel del día (*Gestión, El Comercio, La República, Financial Times / El País*) + lista de titulares de tapa. Al hacer clic en cualquier portada, abre un visor de alta resolución.
  2. **Módulo 2 — Agenda del Día (Hora Exacta de Lima):**
     * Lista con la hora en Franklin 800 (la próxima en `--eco`): hora exacta (`08:30`, `10:00`, `14:00`, `20:00`), categoría y qué se espera hoy (sesiones del BCRP/FED, votaciones del Congreso, partidos del día).
  3. **Módulo 3 — Hub Deportivo y Cultural en Lima:**
     * Tarjeta prioritaria de **Alianza Lima** + Top 5 de **Liga 1** + Marcadores directos de **Champions, Libertadores, Premier, LaLiga, Serie A, NBA, F1, UFC, Tenis y Esports (LoL/CS2)** con botón de video resumen de YouTube.
     * Cartelera de **Conciertos Confirmados en Lima**, **Estrenos de Cine (TMDB)** y **Exposiciones**.

* **Columna Derecha: Terminal Financiera, Los 4 Bancos y Tu Psicología (Columnas 10 a 12 — 3 columnas de ancho):**
  1. **Módulo 1 — Gráfico Interactivo con Marcadores Causa-Efecto (`lightweight-charts`):**
     * Cabecera con selector instantáneo (`0ms`) del activo activo (por defecto `USD/PEN` o `BAP`, pero cambia al hacer clic en cualquier banco o commodity de abajo) y botones de temporalidad `[1D | 1S | 1M | 1A]`.
     * Sobre la curva del gráfico se pintan los **Marcadores Editoriales (`●`)** en los días de pico; al pasar el cursor muestra el titular exacto de qué noticia causó ese movimiento.
  2. **Módulo 2 — Radar Obligatorio de los 4 Grandes Bancos Peruanos (`36px` por fila):**
     * Tabla de alta precisión con los logos reales de **BCP (`BAP` / `CREDITC1`), BBVA Perú (`BBVAC1`), Interbank (`IFS` / `IFS.LM`) y Scotiabank Perú (`SCOTIAC1`)**.
     * **[ERRATA v1.1]** BBVA Perú y Scotiabank Perú **no cotizan en NYSE**. `BBVA` (NYSE) es la matriz española y `BNS` (NYSE) la matriz canadiense: si se muestran, van en gris `--muted` con la etiqueta `matriz` y **nunca** se usan para P/E ni Dividend Yield del banco peruano (esos múltiplos salen de la cotización BVL y los EEFF locales).
     * Muestra simultáneamente cotización NYSE (USD) y BVL (S/), variación %, P/E, Dividend Yield, sub-pestaña de **Tasas SBS Reales** (Depósitos a plazo 360d y Tasa Hipotecaria) y alerta del último **Hecho de Importancia en la SMV**.
  3. **Módulo 3 —Tabla de Commodities, Bolsas y Cripto (`BTC` y `ETH`):**
     * Con altura de fila `36px` y clic directo para cargar su curva en el gráfico superior.
  4. **Módulo 4 — Calculadora Rápida Multi-Divisa (PEN ⇄ USD ⇄ EUR ⇄ BTC):**
     * Inputs en Franklin 700 con `tabular-nums` y solo filete inferior, que calculan en vivo al tipo de cambio oficial del BCRP del día.
  5. **Módulo 5 — Espejo Cognitivo y Algoritmo de Doble Eje:**
     * Titulado **"Tu forma de leer"**, con la aclaración *"Mide a qué postura le dedicas tiempo, no lo que piensas. Nunca cambia qué noticias ves ni en qué orden."* Barras bipolares de las 4 coordenadas (*Estado ↔ Mercado*, *Continuidad ↔ Ruptura*, *Atlantista ↔ Multipolar*, *Lo inmediato ↔ Lo de fondo*) con lectura en palabras (`al centro`, `algo inclinado`, `inclinado`) además del número, el **Rigor** en Franklin 300 40px y el recuadro **"Tu punto ciego de hoy"**.

---

## 5. IMÁGENES SIN FOTOS FEAS: FOTO REAL → GRÁFICO → ILUSTRACIÓN → LÁMINA

Cuando un dossier no tiene una fotografía periodística real HD verificada, o la imagen falla al cargar (`onError`), **está prohibido** mostrar un ícono roto, un cuadro gris vacío o una foto de stock. Se usa, en este orden:

1. **Gráfico de datos editorial** (lo preferido para Economía y Política): SVG con barra corta de `44×5px` en `--sec` arriba a la izquierda, título Franklin 800, subtítulo con la unidad (`% anual`, `US$ por libra`), rejilla horizontal en `--chart-grid` con etiquetas a la derecha, eje base en tinta, serie en `--chart-1` y el dato destacado en `--sec`. Para proyecciones revisadas, el valor anterior va como contorno punteado con la nota `antes: 3.2`. En tarjetas angostas se dibuja con `viewBox` de 380px para que el texto siga legible.
2. **Ilustración editorial** (Deportes y Cultura): formas planas en una paleta de tierra (`#8E2B1F`, `#C8962E`, `#2F3E62`, `#EBDDBF`, `#5E6B3A`) más los colores del tema. Ejemplos del prototipo: la tribuna blanquiazul de Matute (canvas), un manto Paracas para el MALI y un chip partido en dos para la tregua EE. UU.–China.
3. **Lámina tipográfica**: fondo `--box`, filete superior `3px --sec`, la cifra maestra en Franklin 800 (`fallbackHighlightMetric.bigNumberOrQuote`) y su etiqueta debajo.

Toda imagen lleva pie: `Gráfico: El Meridiano con datos de <fuente>` o `Ilustración: El Meridiano`. Los retratos de voceros sin foto usan una silueta grabada genérica (trama de líneas), nunca un rostro inventado.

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
* **En Desktop (`>= 1024px`):** Se desliza desde el borde derecho (`width: 720px`, `max-width: 94vw`, fondo `--paper-hi`), usando `transform: translate3d(100%, 0, 0) → translate3d(0, 0, 0)` con curva `cubic-bezier(0.32, 0.72, 0, 1)`.
* **En Mobile (`< 1024px`):** Actúa como un *Bottom Sheet* nativo (`height: 94dvh`, esquinas superiores de `14px`, usando `dvh` para evitar el bug de `100vh` en Safari iOS), soportando arrastre 1:1 con el dedo, proyección de velocidad al soltar (flick para cerrar) y amortiguación (*rubber-banding*) si se estira hacia arriba.

### 6.5 Protección Táctil (`mobile-native`) y Accesibilidad
```css
/* Evita que los teléfonos se queden con el estado hover pegado tras un toque */
@media (hover: hover) and (pointer: fine) {
  .dossier-card:hover .dossier-headline {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 5px;
    text-decoration-color: var(--sec);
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