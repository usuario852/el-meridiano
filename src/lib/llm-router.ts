/**
 * Enrutador de modelos (v1.5). Cada tarea tiene una cadena de proveedores; si uno falla (cuota
 * gratuita agotada, saturación 429/503, tiempo de espera o JSON inválido), se pasa al siguiente.
 * La edición nunca depende de un solo proveedor.
 *
 *   lead     notas principales (nivel A)     gpt-6-luna → Gemini → nano      (OpenAI < US$ 8/mes)
 *   body     notas medias y breves (B/C)     Gemini → Groq → nano
 *   classify clasificar y ordenar            Groq → Gemini → nano
 *   brief    «En 1 minuto» y pulso           Groq → nano
 *   vision   leer portadas impresas          Gemini (si falla, se omite)
 *
 * Gemini y Groq se usan por su API compatible con OpenAI, así que el SDK es el mismo.
 */
import OpenAI from 'openai';

export type LlmTask = 'lead' | 'body' | 'classify' | 'brief' | 'vision';

interface Route {
  provider: 'openai' | 'gemini' | 'groq';
  model: string;
  /** Parámetros propios del modelo (razonamiento bajo, etc.). */
  extra?: Record<string, unknown>;
  timeoutMs: number;
}

const env = (k: string, d: string) => process.env[k] || d;

function routes(task: LlmTask): Route[] {
  const luna: Route = { provider: 'openai', model: env('OPENAI_CHEAP_MODEL', 'gpt-6-luna'), extra: { reasoning_effort: 'low' }, timeoutMs: 240_000 };
  const nano: Route = { provider: 'openai', model: env('OPENAI_NANO_MODEL', 'gpt-5.4-nano'), extra: { reasoning_effort: 'low' }, timeoutMs: 180_000 };
  const gemini: Route = { provider: 'gemini', model: env('GEMINI_MODEL', 'gemini-3.5-flash-lite'), extra: { reasoning_effort: 'low' }, timeoutMs: 150_000 };
  const geminiStrong: Route = { provider: 'gemini', model: env('GEMINI_STRONG_MODEL', 'gemini-3.5-flash'), extra: { reasoning_effort: 'low' }, timeoutMs: 150_000 };
  // Segundo Gemini liviano: el plan gratuito responde 503 («alta demanda») a ratos en un solo modelo.
  const geminiAlt: Route = { provider: 'gemini', model: env('GEMINI_ALT_MODEL', 'gemini-3.1-flash-lite'), extra: { reasoning_effort: 'low' }, timeoutMs: 150_000 };
  const groq: Route = { provider: 'groq', model: env('GROQ_MODEL', 'openai/gpt-oss-120b'), extra: { reasoning_effort: 'low' }, timeoutMs: 90_000 };
  const groqAlt: Route = { provider: 'groq', model: env('GROQ_ALT_MODEL', 'qwen/qwen3.8-27b'), timeoutMs: 90_000 };
  const chains: Record<LlmTask, Route[]> = {
    lead: [luna, geminiStrong, gemini, nano],
    body: [gemini, geminiAlt, geminiStrong, groq, nano],
    classify: [groq, groqAlt, gemini, nano],
    brief: [groq, groqAlt, nano],
    vision: [gemini, geminiAlt, geminiStrong, nano],
  };
  return chains[task].filter((r) => configured(r.provider));
}

function configured(provider: Route['provider']): boolean {
  if (provider === 'openai') return Boolean(process.env.OPENAI_API_KEY);
  if (provider === 'gemini') return Boolean(process.env.GEMINI_API_KEY);
  return Boolean(process.env.GROQ_API_KEY);
}

const clients = new Map<string, OpenAI>();
function clientFor(r: Route): OpenAI {
  const key = `${r.provider}:${r.timeoutMs}`;
  let c = clients.get(key);
  if (!c) {
    c =
      r.provider === 'openai'
        ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: r.timeoutMs, maxRetries: 1 })
        : r.provider === 'gemini'
          ? new OpenAI({ apiKey: process.env.GEMINI_API_KEY, baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/', timeout: r.timeoutMs, maxRetries: 0 })
          : new OpenAI({ apiKey: process.env.GROQ_API_KEY, baseURL: 'https://api.groq.com/openai/v1', timeout: r.timeoutMs, maxRetries: 0 });
    clients.set(key, c);
  }
  return c;
}

/** Proveedores agotados en esta corrida (cuota diaria gratuita): no se reintentan. */
const exhausted = new Set<string>();

export function isAnyLlmConfigured(): boolean {
  return ['openai', 'gemini', 'groq'].some((p) => configured(p as Route['provider']));
}

export interface StructuredRequest {
  system: string;
  user: string | OpenAI.Chat.Completions.ChatCompletionContentPart[];
  schema: { name: string; strict: boolean; schema: Record<string, unknown> };
  maxTokens: number;
}

export interface StructuredResult<T> {
  data: T;
  /** «proveedor/modelo» que respondió, para registrar quién escribió cada nota. */
  model: string;
}

/**
 * Pide JSON con esquema estricto siguiendo la cadena de la tarea. `validate` puede rechazar una
 * respuesta (por ejemplo, menos dossiers que clústeres) para pasar al siguiente modelo.
 */
export async function structured<T>(task: LlmTask, req: StructuredRequest, validate?: (data: T) => string | null, log?: (msg: string) => void): Promise<StructuredResult<T>> {
  const chain = routes(task);
  if (!chain.length) throw new Error(`Sin proveedores configurados para «${task}»`);
  const errors: string[] = [];
  for (const r of chain) {
    const tag = `${r.provider}/${r.model}`;
    if (exhausted.has(tag)) continue;
    try {
      const completion = await clientFor(r).chat.completions.create({
        model: r.model,
        ...(r.extra ?? {}),
        max_completion_tokens: req.maxTokens,
        response_format: { type: 'json_schema', json_schema: req.schema },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user as string },
        ],
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming);
      const raw = completion.choices[0]?.message.content;
      if (!raw) throw new Error('respuesta vacía');
      const data = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T;
      const problem = validate?.(data);
      if (problem) throw new Error(problem);
      return { data, model: tag };
    } catch (err) {
      const status = (err as { status?: number }).status;
      const msg = err instanceof Error ? err.message : String(err);
      // Cuota diaria agotada: ese modelo no vuelve a intentarse en esta corrida.
      if (status === 429 && /day|daily|quota|per day|RPD|TPD/i.test(msg)) exhausted.add(tag);
      errors.push(`${tag}: ${status ?? ''} ${msg.slice(0, 140)}`);
      log?.(`${task} → ${tag} falló (${status ?? 'error'}); probando el siguiente`);
    }
  }
  throw new Error(`Todos los modelos fallaron para «${task}»: ${errors.join(' | ')}`);
}
