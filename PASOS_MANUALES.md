# Pasos manuales para encender El Meridiano

Solo tú puedes hacer estos pasos: crear cuentas, aceptar términos y copiar llaves secretas.
**No pegues las llaves en el chat.** Pégalas en `C:\dev\el-meridiano\.env.local` (una por línea,
`NOMBRE=valor`) y avísale a Claude con un «listo». Claude las sube a GitHub Actions y a Vercel
sin mostrarlas.

## 1. Obligatorias (sin estas no sale la edición)

| Variable | Dónde se saca | Tiempo |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | supabase.com → proyecto **el-meridiano** → Project Settings → API Keys → pestaña «API Keys» → **Secret key** (`sb_secret_…`), botón «Reveal» y copiar. | 1 min |
| `OPENAI_API_KEY` | platform.openai.com → API keys → «Create new secret key». En Billing carga **US$ 5–10** de crédito (sin saldo la síntesis falla). Una edición diaria cuesta centavos. | 3 min |
| `ADMIN_PERSONAL_PIN` | Lo inventas tú: **4 dígitos**. Es el PIN de tu perfil de lector y del analista. | — |

## 2. Opcionales (las pediste todas: hacen el diario más completo)

| Variable | Para qué | Dónde se saca (todas gratis) |
|---|---|---|
| `TAVILY_API_KEY` | El analista busca en la web en vivo («¿Qué hay de nuevo?») | app.tavily.com → API Keys (`tvly-…`) |
| `TMDB_API_KEY` | Cartelera de cine con pósters | themoviedb.org → crear cuenta → Settings → API → solicitar «Developer» → copiar **API Key (v3)** |
| `PANDASCORE_API_KEY` | Resultados de esports (LoL, CS2) | app.pandascore.co → registrarse → copiar el token |
| `FINNHUB_API_KEY` | Noticias de mercados y empresas | finnhub.io → Get free API key |
| `GUARDIAN_API_KEY` | Prensa internacional en inglés (The Guardian) | open-platform.theguardian.com/access → «Register developer key» (llega por correo) |
| `APIFY_TOKEN` | Hechos de importancia de la SMV de los 4 bancos (vía tu actor BVL) | console.apify.com → Settings → API & Integrations → Personal API token |
| `FRED_API_KEY` | Respaldo para tasas de EE. UU. (hoy ya funciona sin llave) | fredaccount.stlouisfed.org → API Keys |

YouTube queda fuera de la v1 (lo decidiste así).

## 3. Lo que ya está hecho (no tienes que tocarlo)

- Repositorio privado: github.com/usuario852/el-meridiano (rama `main`).
- Proyecto Vercel **el-meridiano** (equipo «hola») enlazado a `main`: cada push publica.
- Variables ya cargadas en Vercel y GitHub: URL y llave pública de Supabase, `PIN_HASH_SECRET`,
  `REVALIDATION_SECRET`, `OPENAI_CHEAP_MODEL`.
- Supabase con el esquema v1.1 y RLS aplicados.
- Workflows: edición maestra a las 06:02 Lima (lista a las 06:45) y pulso cada 2 horas.

## 4. Cuando avises «listo», Claude hará

1. Subir tus llaves a GitHub Actions y Vercel.
2. Correr la primera Edición Maestra real y publicarla en Supabase.
3. Revisar la portada en producción (móvil y escritorio) y la suite E2E contra la URL real.
4. Activar los horarios automáticos.

## 5. Estado al 15/11/2026 (noche)

Todo encendido. Llaves cargadas en GitHub Actions y Vercel; la Edición Maestra corre sola a las
06:02 (lista a las 06:45) y el pulso cada 2 horas. Para cambiar una llave: edita `.env.local`
y pídele a Claude que la vuelva a subir.

## 6. Vigilante de la edición (v1.4, 16/11/2026) — 2 minutos

El horario de GitHub no disparó la edición del lunes. Supabase ahora vigila a las 06:08 y 06:45 y la
lanza si falta, pero necesita un token de GitHub que solo tú puedes crear:

1. github.com → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → «Generate new token».
2. Nombre `meridiano-vigilante`, expiración 1 año, **Repository access: Only select repositories → el-meridiano**.
3. Permissions → Repository → **Actions: Read and write**. Generar y copiar (`github_pat_…`).
4. supabase.com → proyecto **el-meridiano** → SQL Editor → pegar y ejecutar (con tu token):
   `select vault.create_secret('github_pat_…', 'github_dispatch_token');`
5. Listo. Para comprobar: `select * from edition_watchdog_log order by ran_at desc limit 5;`

## 7. Pendientes de la v3.1 (31/12/2026)

1. **Cambia el PIN del editor.** Estuvo escrito en un archivo de este repositorio, que es público, y sigue en
   el historial de git. Pon uno nuevo en `ADMIN_PERSONAL_PIN`, en Vercel y en los secretos de GitHub, y vuelve a
   publicar en Vercel para que lo tome.
2. **Aplica la migración** `supabase/migrations/20261231_v31_seguridad_y_vigilante.sql` en el SQL Editor de Supabase.
3. **Enciende el pulso de cada 30 minutos.** Falta un secreto en Supabase, con el mismo valor que
   `REVALIDATION_SECRET` tiene en Vercel. En el SQL Editor:

   ```sql
   select vault.create_secret('<REVALIDATION_SECRET>', 'revalidation_secret');
   ```

   En Vercel faltan `GEMINI_API_KEY` y `GROQ_API_KEY`: sin ellas el pulso usa solo OpenAI, que es de pago.
   También falta `VAPID_PRIVATE_KEY`, para los avisos.
4. **`JINA_API_KEY`** (gratuita, jina.ai/reader) en los secretos de GitHub: reactiva las tasas de la SBS,
   Teleticket y MALI.
