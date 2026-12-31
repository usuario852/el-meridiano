/**
 * Utilidades de red compartidas por los recolectores (MD #5, Regla de Resiliencia):
 * toda llamada externa lleva `AbortSignal.timeout(8000)` y se ejecuta con `Promise.allSettled`.
 */

export const FETCH_TIMEOUT_MS = 8000;

/** Varios CDN (ESPN/Akamai, BVL, Kiosko) rechazan user-agents que no son de navegador. */
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  return fetch(url, {
    redirect: 'follow',
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': BROWSER_UA, ...(init.headers ?? {}) },
  });
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  const res = await fetchWithTimeout(url, { ...init, headers: { Accept: 'application/json', ...(init.headers ?? {}) } }, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${redactUrl(url)}`);
  return (await res.json()) as T;
}

export async function fetchText(url: string, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<string> {
  const res = await fetchWithTimeout(url, init, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${redactUrl(url)}`);
  return res.text();
}

/**
 * Lector `r.jina.ai` (MD #5 §2.3): devuelve la página en Markdown limpio. Más lento: 30 s.
 * Desde mediados de diciembre de 2026 responde 401 sin clave: `JINA_API_KEY` (gratuita) lo reactiva.
 */
export function fetchViaJina(url: string): Promise<string> {
  const key = process.env.JINA_API_KEY;
  return fetchText(`https://r.jina.ai/${url}`, { headers: { Accept: 'text/plain', ...(key ? { Authorization: `Bearer ${key}` } : {}) } }, 30_000);
}

/** Quita claves de API de una URL antes de registrarla en logs o errores. */
export function redactUrl(url: string): string {
  return url.replace(/([?&](?:api_key|apikey|api-key|token|key)=)[^&]+/gi, '$1***');
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Registro de avisos de una corrida: ninguna caída parcial aborta la edición. */
export class RunLog {
  readonly warnings: string[] = [];

  warn(scope: string, err: unknown): void {
    const line = `[${scope}] ${errorMessage(err)}`;
    this.warnings.push(line);
    console.warn(`  ⚠ ${line}`);
  }

  info(message: string): void {
    console.log(`  · ${message}`);
  }
}

/** `Promise.allSettled` con concurrencia limitada (para no saturar sitios de prensa ni r.jina.ai). */
export async function settleWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await worker(items[i]!, i) };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

export function round(value: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
