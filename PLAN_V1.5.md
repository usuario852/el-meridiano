# Plan v1.5 · Un periódico para todos (decidido con el editor el 17/11/2026)

Base: la v1.4 ya publicada (nota completa primero, 85 hechos, vigilante). Esto es lo que sigue.

## 1. Para todos, no solo para el editor
- Público: **peruanos en general**. Portada neutral por defecto; nada de Alianza Lima ni bancos
  destacados para quien no los elija.
- Cuentas: **usuario + PIN de 4 dígitos** (reemplaza el PIN de 6 dígitos de la v1.3.1).
  Editor: credenciales solo en los secretos del servidor (`ADMIN_USERNAME`, `ADMIN_PERSONAL_PIN`); conserva su historial.
- Al crear la cuenta, cada lector elige temas (todos disponibles):
  Política y Congreso · Economía y bolsillo · Mercados y bancos · Deportes con **su equipo**
  (Alianza, Universitario, Cristal, otro, ninguno) · Tecnología, ciencia y salud ·
  Lima y regiones · Entretenimiento · Clima y desastres · Educación y trabajo.
- El analista (preguntas directas) sigue **solo para el editor**.

## 2. Que se sienta un periódico
- Firma transparente: «Redacción El Meridiano · escrito con IA a partir de …» con enlace a cada
  fuente original.
- Horas: **hora del hecho** (la publicación más temprana entre las fuentes del clúster) +
  tiempo relativo («hace 2 h»); «Actualizado 13:00» si el pulso trae novedades; nada de más de
  36 h en portada salvo temas en desarrollo.
- Portada rediseñada como diario completo (a criterio de Claude): última hora, en 1 minuto,
  gran portada, secciones por tema, breves, opinión y análisis citados.

## 3. Qué noticias y cómo se leen
- Importancia = **portadas impresas del día** (quiosco) + **impacto en el Perú**.
- Cantidad: **lo más posible** (hasta ~100 hechos).
- Geografía por **dónde ocurre el hecho**, no por el medio (una nota de EE. UU. en Gestión es Mundo).
- Nota normal: **datos clave arriba** (3–5 viñetas) → **nota completa**. Sin divergencias ni
  posturas.
- Nota de debate: nota primero; «Cómo lo contó cada medio» y «Las dos posturas» plegados al final.

## 4. IA (OpenAI < US$ 8/mes)
- gpt-6-luna: solo las notas principales (nivel A) y el analista del editor.
- **Gemini** (gratis): redacción de notas medias y breves; verificación de cifras contra fuentes.
- **Groq** (gratis): clasificación (sección, geografía, importancia), resumen «En 1 minuto».
- gpt-5.4-nano: respaldo si Gemini o Groq fallan o se agotan sus cuotas gratuitas.

## 5. App
- Android: **APK** descargable desde un botón en la web.
- iPhone: **guía dentro de la web** («Instalar en iPhone», 3 toques).
- Notificaciones: **edición lista** (06:45) y **última hora** (solo hechos muy grandes).

## 6. Fuentes (objetivo > 60)
- Nuevas: **oficiales del Perú** (El Peruano, gob.pe, INEI, BCRP, MEF, Indeci, IGP, Senamhi) y
  **América Latina y mundo** (El Tiempo, La Tercera, Clarín, Folha, Reuters, AP, Al Jazeera,
  CNN en Español).
- Muros de pago: solo su parte pública (título, entradilla, foto, datos); la nota se completa con
  las fuentes abiertas que cubren el mismo hecho. No se evaden muros de pago.

## 7. Pendientes del editor
- Pegar `GEMINI_API_KEY` y `GROQ_API_KEY` en `.env.local`.
- Token del vigilante (PASOS_MANUALES.md §6).
