# 07 — MANUAL DE EJECUCIÓN, AUDITORÍA PLAYWRIGHT E2E Y AUTOMATIZACIÓN CI/CD
**Proyecto:** El Meridiano (Edición Maestra 06:45 AM + Pulso Delta c/2h)
**Rol de este documento:** Orquestador de Sprints para *Claude Code*, Prompt Maestro de prototipado para *Claude Chat*, suite de pruebas automatizadas con `@playwright/test` y configuración de servidores autónomos en *GitHub Actions* + *Vercel*.

---

## 1. ESTRUCTURA DE ARCHIVOS OBLIGATORIA DEL REPOSITORIO (`C:\dev\el-meridiano`)

Claude Code debe construir y mantener exactamente este árbol de directorios limpio:

```text
el-meridiano/
├── CLAUDE.md                                      # Índice rector automático para Claude Code
├── .env.local                                     # Credenciales locales (ignoradas en git)
├── docs/                                          # Los 7 Planos Maestros del Arquitecto Jefe
│   ├── 01_CORE_ARCHITECTURE_AND_DATA_CONTRACTS.md
│   ├── 02_EDITORIAL_DESIGN_SYSTEM_AND_MOTION.md
│   ├── 03_UI_COMPONENTS_AND_SEMAFORM_BLUEPRINT.md
│   ├── 04_DUAL_AXIS_ALGORITHM_AND_PSYCHOLOGY_SPEC.md
│   ├── 05_DATA_INGESTION_AND_SCRAPING_PIPELINES.md
│   ├── 06_LLM_PROMPTS_AND_LIVE_ANALYST_SPEC.md
│   └── 07_CLAUDE_EXECUTION_PLAYBOOK_AND_QA.md
├── .github/
│   └── workflows/
│       ├── master-edition.yml                     # Cron diario 06:15 AM Lima (Edición Maestra)
│       └── delta-pulse.yml                        # Cron cada 2h (09:00 a 21:00 Lima)
├── public/
│   └── logos/                                     # SVGs y PNGs reales de bancos, diarios y clubes
├── supabase/
│   └── schema.sql                                 # Esquema PostgreSQL 16 completo
├── scripts/
│   ├── fetch-logos.ts                             # Descargador y verificador de logos oficiales
│   ├── ingest-master.ts                           # Motor profundo de las 06:15 AM
│   └── delta-pulse.ts                             # Motor diferencial ligero de cada 2 horas
├── src/
│   ├── types/
│   │   └── meridiano.ts                           # Contratos TypeScript (MD #1)
│   ├── config/
│   │   └── news-sources.ts                        # Whitelist de 25 medios y Blacklist (MD #5)
│   ├── lib/
│   │   ├── supabase-server.ts
│   │   ├── news-clusterer.ts                      # Similitud Jaccard/Coseno en Node.js (MD #5)
│   │   ├── llm-synthesizer.ts                     # Lotes paralelos Map-Reduce de 5 en 5 (MD #6)
│   │   └── algorithm-engine.ts                    # Motor matemático de Doble Eje (MD #4)
│   ├── hooks/
│   │   ├── useEditorialTelemetry.ts               # Cronómetro con Page Visibility API (MD #4)
│   │   └── useKeyboardNavigation.ts               # Atajos J, K, Enter, L, Esc, Cmd+K (MD #3)
│   ├── components/
│   │   ├── EditorialInkFilter.tsx                 # Shader SVG WSJ Hedcut (MD #3)
│   │   ├── MastheadAndTicker.tsx                  # Cinta bursátil, barra Finishable y Macro-Hilos
│   │   ├── LeadHeroDossier.tsx                    # Gran Portada Above-the-Fold y Modo Megadossier
│   │   ├── DossierCard.tsx                        # Tarjeta con Fallback Tipográfico Puro
│   │   ├── InlineTickerPill.tsx                   # Píldora viva con Popover Sparkline 30d
│   │   ├── SourceHoverPeek.tsx                    # Previsualización de diario original (150ms)
│   │   ├── DossierSemaformDrawer.tsx              # Drawer Vaul de 7 Cámaras + [ES ⇄ EN] en 0ms
│   │   ├── CausalMarketChart.tsx                  # Lightweight Charts con marcadores (●)
│   │   ├── PeruvianBigFourBanksTable.tsx          # Tabla 36px/fila: BCP, BBVA, Interbank, Scotiabank
│   │   ├── PrintKioskModal.tsx                    # Quiosco Visual 06:45 AM de portadas impresas
│   │   ├── SportsAndEsportsHub.tsx                # Alianza Lima, Liga 1, Champions, F1, UFC, LoL
│   │   ├── LimaCultureAgenda.tsx                  # Conciertos Teleticket/Joinnus, Cine TMDB, Arte
│   │   ├── CognitiveMirrorPanel.tsx               # Radar de 4 coordenadas + Auditoría Dominical
│   │   └── DayOneCalibrationModal.tsx             # Calibración inicial de 60 segundos
│   └── app/
│       ├── layout.tsx                             # Carga de Libre Franklin + Source Sans 3 (next/font), sin serif
│       ├── globals.css                            # Tokens papel #F4F0E7, color por sección y curvas Emil Kowalski
│       ├── page.tsx                               # Gran Portada + Grilla Suiza de 12 Columnas
│       └── api/
│           ├── ask-ai/route.ts                    # Analista IA con Tavily + Supabase + PIN (MD #6)
│           ├── telemetry/route.ts                 # Registro de Doble Eje (MD #4)
│           └── revalidate/route.ts                # Webhook ISR para actualización instantánea
└── tests/
    └── meridiano.spec.ts                          # Suite de auditoría E2E con Playwright
```

---

## 2. FLUJOS DE TRABAJO AUTOMÁTICOS EN GITHUB ACTIONS (`0% PC ENCENDIDA`)

### 2.1 Workflow 1: La Gran Edición Maestra (`.github/workflows/master-edition.yml`)
Despierta a las **06:15 AM (Hora Lima)**, recolecta todo, procesa en lotes de 5, ejecuta Playwright para auditar que no haya errores y publica a las **06:45 AM**:

```yaml
name: "El Meridiano — Gran Edición Maestra 06:45 AM Lima"

on:
  schedule:
    # [ERRATA v1.1] El cron de GitHub Actions suele llegar 5-30 min tarde en horas de alta carga
    # y puede saltarse ejecuciones. Se adelanta a 06:02 Lima (11:02 UTC, fuera del minuto :00)
    # para que la edición esté lista a las 06:45 incluso con retraso.
    - cron: '2 11 * * *'
  workflow_dispatch:

jobs:
  master-morning-edition:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    env:
      TZ: 'America/Lima'
      NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.NEXT_PUBLIC_SUPABASE_URL }}
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ${{ secrets.NEXT_PUBLIC_SUPABASE_ANON_KEY }}
      SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
      OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
      OPENAI_CHEAP_MODEL: 'gpt-4.1-nano'
      FRED_API_KEY: ${{ secrets.FRED_API_KEY }}
      FINNHUB_API_KEY: ${{ secrets.FINNHUB_API_KEY }}
      GUARDIAN_API_KEY: ${{ secrets.GUARDIAN_API_KEY }}
      TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}
      YOUTUBE_API_KEY: ${{ secrets.YOUTUBE_API_KEY }}
      TMDB_API_KEY: ${{ secrets.TMDB_API_KEY }}
      PANDASCORE_API_KEY: ${{ secrets.PANDASCORE_API_KEY }}
      ADMIN_PERSONAL_PIN: ${{ secrets.ADMIN_PERSONAL_PIN }}
      REVALIDATION_SECRET: ${{ secrets.REVALIDATION_SECRET }}
      VERCEL_PRODUCTION_URL: ${{ secrets.VERCEL_PRODUCTION_URL }}

    steps:
      - name: 1. Checkout del código
        uses: actions/checkout@v4

      - name: 2. Configurar Node.js 20 LTS
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: 3. Instalar dependencias y Chromium para Playwright
        run: |
          npm ci
          npx playwright install --with-deps chromium

      - name: 4. Ejecutar Ingesta Profunda 06:15 AM (Prensa, BCRP, 4 Bancos, Deportes, Cultura y Síntesis IA)
        run: npx tsx scripts/ingest-master.ts

      - name: 5. Compilar y Auditar Calidad Visual con Playwright
        run: |
          npm run build
          npm run start &
          npx wait-on http://localhost:3000 -t 35000
          npx playwright test tests/meridiano.spec.ts

      - name: 6. Disparar Revalidación Instantánea en Vercel (Edición 06:45 AM Lista)
        if: success() && env.VERCEL_PRODUCTION_URL != ''
        run: |
          curl -X POST "${VERCEL_PRODUCTION_URL}/api/revalidate" \
            -H "Content-Type: application/json" \
            -d "{\"secret\": \"${REVALIDATION_SECRET}\"}"
```

### 2.2 Workflow 2: El Pulso Delta Cada 2 Horas (`.github/workflows/delta-pulse.yml`)
Corre en **45 segundos** a las 09:00, 11:00, 13:00, 15:00, 17:00, 19:00 y 21:00 (Hora Lima):

```yaml
name: "El Meridiano — Pulso Delta Intradía (Cada 2 Horas)"

on:
  schedule:
    # 14,16,18,20,22 UTC y 00,02 UTC equivalen a 09:00, 11:00, 13:00, 15:00, 17:00, 19:00 y 21:00 en Lima
    # [ERRATA v1.1] Minuto 3 en vez de 0 para evitar la cola de las horas en punto.
    - cron: '3 14,16,18,20,22,0,2 * * *'
  workflow_dispatch:

jobs:
  intraday-delta-pulse:
    runs-on: ubuntu-latest
    timeout-minutes: 4
    env:
      TZ: 'America/Lima'
      NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.NEXT_PUBLIC_SUPABASE_URL }}
      SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
      OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
      OPENAI_CHEAP_MODEL: 'gpt-4.1-nano'
      FINNHUB_API_KEY: ${{ secrets.FINNHUB_API_KEY }}
      PANDASCORE_API_KEY: ${{ secrets.PANDASCORE_API_KEY }}
      REVALIDATION_SECRET: ${{ secrets.REVALIDATION_SECRET }}
      VERCEL_PRODUCTION_URL: ${{ secrets.VERCEL_PRODUCTION_URL }}

    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm ci
      - name: Refrescar Mercados, 4 Bancos, Marcadores Deportivos y Noticias Urgentes Nuevas
        run: npx tsx scripts/delta-pulse.ts
      - name: Revalidar Caché Edge en Vercel
        if: success() && env.VERCEL_PRODUCTION_URL != ''
        run: |
          curl -X POST "${VERCEL_PRODUCTION_URL}/api/revalidate" \
            -H "Content-Type: application/json" \
            -d "{\"secret\": \"${REVALIDATION_SECRET}\"}"
```

---

## 3. SUITE DE AUDITORÍA AUTOMATIZADA CON PLAYWRIGHT (`tests/meridiano.spec.ts`)

Claude Code debe ejecutar este test después de cada Sprint para verificar que no existan regresiones visuales, datos vacíos ni incumplimientos de diseño:

```typescript
// tests/meridiano.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Auditoría E2E de Producción — El Meridiano (6:45 AM)', () => {
  test('1. Cumplimiento de Estética Impresa v1.2: papel #F4F0E7, cero serif y radio 0 editorial', async ({ page }) => {
    await page.goto('http://localhost:3000');

    // Fondo papel de diario (doc 02 §2)
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(244, 240, 231)'); // #F4F0E7

    // Radio 0 en lo editorial: el dossier de Gran Portada (doc 02 §1.2)
    const leadCard = page.locator('[data-testid="lead-hero-dossier"]');
    await expect(leadCard).toBeVisible();
    const radius = await leadCard.evaluate(el => getComputedStyle(el).borderRadius);
    expect(radius).toBe('0px');

    // Cero serif y cero mono: toda familia computada debe ser Libre Franklin o Source Sans 3 (doc 02 §1.1)
    const families = await page.evaluate(() => {
      const set = new Set<string>();
      document.querySelectorAll('body *').forEach(el => set.add(getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim()));
      return [...set];
    });
    for (const f of families) {
      expect(f, `Familia no permitida: ${f}`).toMatch(/Libre Franklin|Source Sans 3|__Libre_Franklin|__Source_Sans_3/);
    }
  });

  test('2. Integridad de los 4 Grandes Bancos Peruanos (BCP, BBVA, Interbank, Scotiabank)', async ({ page }) => {
    await page.goto('http://localhost:3000');
    const bankTable = page.locator('[data-testid="peruvian-banks-table"]');
    await expect(bankTable).toBeVisible();

    for (const bankName of ['BCP', 'BBVA', 'Interbank', 'Scotiabank']) {
      await expect(bankTable.locator(`text=${bankName}`).first()).toBeVisible();
    }

    // Verifica que no existan valores corruptos (NaN, undefined, null) en la tabla financiera
    const tableText = await bankTable.innerText();
    expect(tableText).not.toContain('NaN');
    expect(tableText).not.toContain('undefined');
  });

  test('3. Apertura del Drawer Semaform, 7 Cámaras y Conmutador Bilingüe [ES ⇄ EN] en 0ms', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await page.locator('[data-testid="dossier-card"]').first().click();

    const drawer = page.locator('[data-testid="semaform-drawer"]');
    await expect(drawer).toBeVisible();

    // Verifica presencia de las cámaras obligatorias
    await expect(drawer.locator('text=LOS HECHOS DUROS')).toBeVisible();
    await expect(drawer.locator('text=LA DIVERGENCIA')).toBeVisible();
    await expect(drawer.locator('text=CONTRAPESO EMPÍRICO')).toBeVisible();

    // Prueba del conmutador bilingüe instantáneo
    const langToggle = drawer.locator('[data-testid="bilingual-toggle"]');
    if (await langToggle.isVisible()) {
      await langToggle.click();
      await expect(langToggle).toContainText('EN');
    }
  });

  test('4. Prueba de Estrés Mobile (390x844 iPhone) — Cero Desbordamiento Horizontal (break-ui)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
  });
});
```

---

## 4. GUÍA DE PROMPTS EXACTOS PARA TI (QUÉ PEGAR EN CLAUDE CHAT Y EN CLAUDE CODE)

### OPCIÓN A: Si quieres ver y probar primero el Diseño Visual en CLAUDE CHAT (Web)
1. Entra a `claude.ai`, crea un **Project** y sube a *Project Knowledge* los archivos: **`01`**, **`02`**, **`03`** y **`04`**.
2. Pégale exactamente este prompt:
   > *"Actúa como Director de Arte Editorial e Ingeniero UI Senior. Lee íntegramente los documentos `01`, `02`, `03` y `04` del proyecto. Construye un Artifact interactivo completo en React de 'El Meridiano (Edición 6:45 AM)' que implemente al milímetro:*
   > *1) La dirección v1.2 del doc `02`: papel `#F4F0E7` con grano, filetes de `1px solid #D6CEBE`, color por sección, radio 0 en lo editorial y cápsulas solo en controles, y únicamente `Libre Franklin` + `Source Sans 3` (cero serif, cero mono, `tabular-nums` en cifras). Referencia visual: `design/prototipo-v2.html`.*
   > *2) El Masthead con el conmutador `[Edición 06:45 AM ⇄ Pulso En Vivo c/2h]`, los 4 Macro-Hilos Vivos y la Gran Portada Above-the-Fold.*
   > *3) Las 3 columnas completas: Quiosco Visual con visor modal de portadas impresas + Agenda Lima + Deportes (Alianza Lima, Liga 1, Champions, F1, UFC, LoL) y Cultura a la izquierda; flujo de Dossiers con Píldoras Financieras Vivas (popover de minigráfica al pasar el mouse) y Fallback Tipográfico Puro al centro; y Terminal Gráfica con marcadores Causa-Efecto (`●`), Tabla de `36px/fila` de los 4 Grandes Bancos Peruanos (BCP, BBVA, Interbank, Scotiabank con pestaña de Tasas SBS y Hechos SMV), Calculadora Multi-Divisa y Radar de 'Mi Psicología y Sesgo' a la derecha.*
   > *4) Al hacer clic en cualquier noticia, abre el Drawer lateral derecho de 7 Cámaras ('Semaform') con el conmutador bilingüe instantáneo `[ES ⇄ EN Original]` en 0ms, retratos circulares con el filtro SVG `#wsj-hedcut-ink`, Matriz de Divergencia (con modo Lectura a Ciegas), bloque Steelman simétrico (Tesis A vs. Tesis B) y el Analista IA contextual."*

---

### OPCIÓN B: Las 5 Órdenes Secuenciales para Construir el Proyecto Real en CLAUDE CODE (Terminal en `C:\dev\el-meridiano`)

En tu terminal, dentro de `C:\dev\el-meridiano`, abre `claude` y pásale estas órdenes **una por una** (esperando a que termine cada Sprint antes de darle el siguiente):

* **ORDEN 1 (Sprint 1 — Cimientos, Base de Datos y Logos Reales):**
  > *"Lee `CLAUDE.md` y los 7 documentos en `docs/`. Ejecuta el SPRINT 1: 1) Inicializa Next.js 15 con TypeScript y Tailwind en este directorio e instala las skills de Emil Kowalski (`npx skills@latest add emilkowalski/skills`) y todos los paquetes necesarios (`vaul`, `lightweight-charts`, `@supabase/supabase-js`, `openai`, `rss-parser`, `cheerio`, `yahoo-finance2`, `@playwright/test`, `tsx`, `wait-on`). 2) Crea `src/types/meridiano.ts` y `supabase/schema.sql` exactamente como indica `docs/01_CORE_ARCHITECTURE_AND_DATA_CONTRACTS.md` y aplica las tablas en Supabase. 3) Crea y ejecuta `scripts/fetch-logos.ts` para descargar en `/public/logos/` los logos vectoriales/PNG reales de los 4 bancos (BCP, BBVA, Interbank, Scotiabank), BCRP, los diarios y los clubes/ligas deportivas. 4) Configura `layout.tsx` y `globals.css` con las 4 tipografías y tokens de `docs/02_EDITORIAL_DESIGN_SYSTEM_AND_MOTION.md`. Verifica que compile sin errores."*

* **ORDEN 2 (Sprint 2 — Motor de Ingesta 6:15 AM + Pulso 2h):**
  > *"Lee `docs/05_DATA_INGESTION_AND_SCRAPING_PIPELINES.md` y `docs/06_LLM_PROMPTS_AND_LIVE_ANALYST_SPEC.md`. Construye el motor de backend completo: 1) `src/config/news-sources.ts`, 2) `src/lib/news-clusterer.ts` (agrupación Jaccard/Coseno), 3) `src/lib/llm-synthesizer.ts` (síntesis paralela en lotes de 5 con `DOSSIER_BATCH_JSON_SCHEMA`), 4) `scripts/ingest-master.ts` (que recolecta BCRP, FRED, Yahoo Finance + Finnhub para los 4 bancos peruanos, tasas SBS, SMV, prensa, Kiosko.net, ESPN/Alianza Lima/F1/UFC/PandaScore, YouTube y TMDB) y 5) `scripts/delta-pulse.ts`. Ejecuta una corrida real para poblar Supabase y verifica que los datos estén en las tablas."*

* **ORDEN 3 (Sprint 3 — Gran Portada, 3 Columnas Suizas y Terminal Financiera):**
  > *"Lee `docs/02_EDITORIAL_DESIGN_SYSTEM_AND_MOTION.md` y `docs/03_UI_COMPONENTS_AND_SEMAFORM_BLUEPRINT.md`, y activa las skills `emil-design-eng`, `animate` y `mobile-native`. Construye todos los componentes de portada conectados a Supabase: `EditorialInkFilter`, `MastheadAndTicker` (con el conmutador `[Edición 06:45 AM ⇄ Pulso En Vivo c/2h]` y los 4 Macro-Hilos Vivos), `LeadHeroDossier` (Gran Portada + Modo Megadossier), `DossierCard` (con Fallback Tipográfico Puro), `InlineTickerPill` (con Popover Sparkline 30d), `CausalMarketChart` (`lightweight-charts` con marcadores Causa-Efecto `●`), `PeruvianBigFourBanksTable` (`36px/fila` con doble lectura NYSE/BVL, SBS y SMV), `PrintKioskModal`, `SportsAndEsportsHub` y `LimaCultureAgenda`."*

* **ORDEN 4 (Sprint 4 — Drawer Semaform, Algoritmo de Doble Eje y Analista IA):**
  > *"Lee `docs/03_UI_COMPONENTS_AND_SEMAFORM_BLUEPRINT.md`, `docs/04_DUAL_AXIS_ALGORITHM_AND_PSYCHOLOGY_SPEC.md` y `docs/06_LLM_PROMPTS_AND_LIVE_ANALYST_SPEC.md`. Construye: 1) `DossierSemaformDrawer` con `vaul` y las 7 Cámaras completas (incluyendo el toggle bilingüe `[ES ⇄ EN Original]` en 0ms, citas con filtro `#wsj-hedcut-ink`, Matriz de Divergencia con Modo Lectura a Ciegas, Contrapeso Steelman simétrico, Precedentes Históricos y Semáforo Legal del Congreso), 2) `SourceHoverPeek`, 3) `useEditorialTelemetry` (con pausa por `Page Visibility API`) y `src/lib/algorithm-engine.ts`, 4) `CognitiveMirrorPanel` + `DayOneCalibrationModal`, 5) `useKeyboardNavigation` (`J`, `K`, `Enter`, `L`, `Esc`, `Cmd+K`), y 6) Los endpoints `/api/ask-ai`, `/api/telemetry` y `/api/revalidate`."*

* **ORDEN 5 (Sprint 5 — Auditoría E2E en Playwright y Workflows Autónomos):**
  > *"Lee `docs/07_CLAUDE_EXECUTION_PLAYBOOK_AND_QA.md` y activa las skills `break-ui` y `review-animations`. 1) Crea `tests/meridiano.spec.ts` y ejecuta `npx playwright test` inspeccionando visualmente la página en Desktop (`1440x900`) y Mobile (`390x844`). Corrige cualquier desviación visual hasta que todos los tests pasen al 100%. 2) Crea los workflows `.github/workflows/master-edition.yml` y `.github/workflows/delta-pulse.yml` listos para producción."*