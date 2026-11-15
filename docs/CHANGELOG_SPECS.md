# CHANGELOG DE LOS PLANOS MAESTROS (docs/01–07)

Registro de cambios hechos a la spec desde **Claude Chat** mientras **Claude Code** construye.
Claude Code: lee este archivo al iniciar cada Sprint. Si una entrada afecta código que ya escribiste, re-sincronízalo.
Busca `[ERRATA v1.1]` en los docs para ver cada cambio en su contexto.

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
