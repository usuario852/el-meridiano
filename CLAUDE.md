# CLAUDE.md — Directriz Raíz de Ingeniería para "El Meridiano (6:45 AM)"

Antes de escribir o modificar cualquier línea de código, estás OBLIGADO a consultar y obedecer estrictamente los 7 Planos Maestros ubicados en el directorio `./docs/`:

1. `./docs/01_CORE_ARCHITECTURE_AND_DATA_CONTRACTS.md` -> Tipos TypeScript (`src/types/meridiano.ts`), Leyes de Elasticidad Editorial y Esquema SQL de Supabase.
2. `./docs/02_EDITORIAL_DESIGN_SYSTEM_AND_MOTION.md` -> Sistema de Diseño v1.2 "periódico orgánico" (papel `#F4F0E7`, color por sección, radio 0 en lo editorial y cápsulas solo en controles, filetes `1px`), Tipografías **sin serif** (`Libre Franklin` + `Source Sans 3`, `tabular-nums`, sin mono) y Coreografía Cinética de Emil Kowalski. Referencia visual viva: `./design/prototipo-v2.html`.
3. `./docs/03_UI_COMPONENTS_AND_SEMAFORM_BLUEPRINT.md` -> Anatomía de la Gran Portada, Tabla `36px/fila` de los 4 Grandes Bancos Peruanos (BCP, BBVA, Interbank, Scotiabank), Gráficos con Marcadores Causa-Efecto (`●`), Píldoras Financieras Vivas, Shader SVG `#wsj-hedcut-ink` y el Drawer de 7 Cámaras "Semaform" con toggle `[ES ⇄ EN]` en 0ms.
4. `./docs/04_DUAL_AXIS_ALGORITHM_AND_PSYCHOLOGY_SPEC.md` -> Ecuaciones del Algoritmo de Doble Eje (60% Magnitud + 40% Afinidad Temática + 0% Sesgo Político), Telemetría con `Page Visibility API`, Calibración del Día 1 y Auditoría Dominical.
5. `./docs/05_DATA_INGESTION_AND_SCRAPING_PIPELINES.md` -> Conectores resilientes (`BCRP`, `FRED`, `Yahoo Finance`, `Finnhub`, `SBS`, `SMV`, `ESPN`, `OpenF1`, `PandaScore`, `TMDB`, `Kiosko.net`, 25 medios con *Bloomberg Línea* como eje y Blacklist estricta) + Deduplicación Jaccard/Coseno.
6. `./docs/06_LLM_PROMPTS_AND_LIVE_ANALYST_SPEC.md` -> Síntesis paralela Map-Reduce en lotes de 5 clústeres, System Prompts literales, `json_schema` estricto y endpoint `/api/ask-ai` con Tavily Search + PIN de 4 dígitos.
7. `./docs/07_CLAUDE_EXECUTION_PLAYBOOK_AND_QA.md` -> Orden de los 5 Sprints, Suite E2E de Playwright (`tests/meridiano.spec.ts`) y Workflows de GitHub Actions (`master-edition.yml` y `delta-pulse.yml`).
8. `./docs/08_V1.3_EDICION_COMPLETA_Y_MOVIL.md` -> **Prevalece sobre 01–07.** 60–70 notas en tres niveles, nota completa primero (comparaciones plegadas), texto íntegro de las fuentes, más fuentes (Negocios Perú y América Latina), barra líquida y gestos en móvil, y edición puntual con vigilante. Referencia visual: `./design/prototipo-v3.html`.

## Reglas Inquebrantables de Ejecución:
- CERO datos simulados (`mockData`) o `// TODO` en el código de producción.
- CERO bordes redondeados (`border-radius: 0px` en toda la UI).
- Cargar y aplicar siempre las skills instaladas de Emil Kowalski (`emil-design-eng`, `animate`, `mobile-native`, `break-ui`, `review-animations`).
- Verificar cada Sprint ejecutando `npx playwright test`.

## Coordinación con Claude Chat (trabajo en paralelo)
- Los planos de `./docs/` también se corrigen desde Claude Chat. **Al iniciar cada Sprint, lee primero `./docs/CHANGELOG_SPECS.md`** y re-sincroniza cualquier archivo ya escrito que una entrada nueva afecte.
- Ante un conflicto entre un doc y el CHANGELOG, prevalece el texto marcado `[ERRATA vX.Y]` más reciente.
- No edites `./docs/` tú mismo. Si encuentras un error en la spec, anótalo al final de `./docs/CHANGELOG_SPECS.md`, en una sección `## Pendientes reportados por Claude Code`, y continúa con la interpretación más segura.

