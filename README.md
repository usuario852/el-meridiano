# El Meridiano

Diario digital peruano. Cada mañana reúne lo publicado por unos 110 medios y fuentes oficiales, agrupa las notas que cuentan el mismo hecho y publica una edición propia con fuentes a la vista; durante el día la actualiza.

Producción: <https://el-meridiano.vercel.app>

## Cómo funciona

| Pieza | Dónde | Cuándo |
| --- | --- | --- |
| Edición Maestra | `scripts/ingest-master.ts` en GitHub Actions (`master-edition.yml`) | 06:02 en Lima, con respaldos |
| Pulso | `scripts/delta-pulse.ts` en GitHub Actions (`delta-pulse.yml`) | lo dispara `pg_cron` desde Supabase |
| Pulso rápido | `/api/cron/pulse` en Vercel | cada 30 min desde Supabase; necesita `revalidation_secret` en Vault |
| Vigilante | función `meridiano_dispatch` en Supabase | 06:08 y 06:45: relanza la Maestra si falta |
| Sitio | Next.js 15 en Vercel, datos en Supabase | caché de 60 s |
| Calidad | `.github/workflows/calidad.yml` | cada cambio en `main` y cada pull request |

`GET /api/health` responde 200 si la edición de hoy salió y los pulsos llegan, y 503 con el motivo si no. Sirve para cualquier monitor externo.

## Desarrollo

```bash
npm ci
cp .env.example .env.local   # y completa los valores
npm run dev
```

| Comando | Qué hace |
| --- | --- |
| `npm run typecheck` · `npm run lint` · `npm run test:unit` | revisiones rápidas, sin red ni base |
| `npm run build && npx playwright test` | pruebas del sitio en escritorio y móvil; necesita las claves públicas de Supabase |
| `npm run ingest:master:dry` · `npm run ingest:delta:dry` | corren el motor sin escribir en la base (sí gastan IA) |

`CHROMIUM_PATH` permite usar un Chromium ya instalado en Playwright.

## Dónde está cada cosa

- `docs/`: los planos del producto. El 08 prevalece; los cambios se registran en `docs/CHANGELOG_SPECS.md`.
- `src/config/news-sources.ts`: catálogo de medios, listas de exclusión y filtros.
- `src/lib/`: motor editorial (agrupación, deduplicación, síntesis, clasificación) y carga de datos.
- `src/lib/collectors/`: mercados, BCRP, prensa, SMV, deportes, clima y cartelera.
- `supabase/migrations/`: esquema y tareas programadas, en orden de fecha. Se aplican a mano.
- `.github/workflows/android-apk.yml`: compila la app Android que envuelve el sitio.

Los módulos que usa el navegador no pueden importar código de Node: `tests/unit/client-bundle.test.ts` lo comprueba.

## Secretos

Los nombres están en `.env.example`. Se guardan en GitHub Actions, Vercel y Supabase Vault, nunca en el repositorio.
