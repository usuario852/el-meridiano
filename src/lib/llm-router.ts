/**
 * Enrutador de modelos (v2.0):
 * - Cadenas de proveedores por tarea con fallback automático (OpenAI → Gemini → Groq).
 * - Adapta automáticamente `max_completion_tokens` y compatibilidad de `json_schema` por proveedor.
 * - Marca como agotados en la corrida tanto cuotas diarias (429) como modelos inexistentes (404).
 */
import OpenAI from 'openai';

export type LlmTask = 'lead' | 'body' | 'cable' | 'classify' | 'brief' | 'vision';

interface Route {
  provider: 'openai' | 'gemini' | 'groq';
  model: string;
  extra?: Record<string, unknown>;
  timeoutMs: number;
  maxOutputTokens: number;
}

const env = (k: string, d: string) => process.env[k] || d;

function routes(task: LlmTask): Route[] {
  const luna: Route = {
    provider: 'openai',
    model: env('OPENAI_CHEAP_MODEL', 'gpt-6-luna'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 240_000,
    maxOutputTokens: 28_000,
  };
  const nano: Route = {
    provider: 'openai',
    model: env('OPENAI_NANO_MODEL', 'gpt-5.4-nano'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 180_000,
    maxOutputTokens: 24_000,
  };
  const gemini: Route = {
    provider: 'gemini',
    model: env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 150_000,
    maxOutputTokens: 16_000,
  };
  const geminiStrong: Route = {
    provider: 'gemini',
    model: env('GEMINI_STRONG_MODEL', 'gemini-3.5-flash'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 150_000,
    maxOutputTokens: 16_000,
  };
  const geminiAlt: Route = {
    provider: 'gemini',
    model: env('GEMINI_ALT_MODEL', 'gemini-3.1-flash-lite'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 150_000,
    maxOutputTokens: 16_000,
  };
  const groq: Route = {
    provider: 'groq',
    model: env('GROQ_MODEL', 'openai/gpt-oss-120b'),
    extra: { reasoning_effort: 'low' },
    timeoutMs: 90_000,
    maxOutputTokens: 8_000,
  };
  const groqAlt: Route = {
    provider: 'groq',
    model: env('GROQ_ALT_MODEL', 'qwen/qwen3.8-27b'),
    timeoutMs: 90_000,
    maxOutputTokens: 8_000,
  };

  const chains: Record<LlmTask, Route[]> = {
    lead: [luna, geminiStrong, gemini, nano],
    body: [gemini, geminiAlt, geminiStrong, groq, nano],
    // v3.0: cables rápidos en mega-lotes de 8–10 notas: siempre capas gratuitas primero, nano solo como respaldo.
    cable: [gemini, geminiAlt, groq, groqAlt, nano],
    classify: [groq, groqAlt, gemini, nano],
    brief: [groq, groqAlt, gemini, nano],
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

/** Proveedores agotados o no disponibles en esta corrida: no se reintentan. */
const exhausted = new Set<string>();

/** Cortocircuito de presupuesto (< $5/mes): limita llamadas de pago (OpenAI) por corrida. */
let paidCallLimit = Number(process.env.MAX_PAID_LLM_CALLS_PER_RUN || 45);
let paidCallsUsed = 0;
let freeCallsUsed = 0;

export function setPaidCallBudget(limit: number): void {
  paidCallLimit = Math.max(0, limit);
  paidCallsUsed = 0;
  freeCallsUsed = 0;
}

export function getLlmUsageStats(): { freeCalls: number; paidCalls: number; paidBudget: number } {
  return { freeCalls: freeCallsUsed, paidCalls: paidCallsUsed, paidBudget: paidCallLimit };
}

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
  model: string;
}

/**
 * Normaliza esquemas JSON con `type: ['X', 'null']` para endpoints que prefieren `anyOf`
 * (ej. Gemini OpenAI-compat / Groq) manteniendo `strict` solo donde está garantizado.
 */
function adaptSchemaForProvider(
  reqSchema: StructuredRequest['schema'],
  provider: Route['provider'],
): StructuredRequest['schema'] {
  if (provider === 'openai') return reqSchema;
  const transform = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(transform);
    if (!node || typeof node !== 'object') return node;
    const obj = node as Record<string, unknown>;
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) copy[k] = transform(v);
    if (Array.isArray(copy.type) && copy.type.includes('null')) {
      const nonNull = copy.type.filter((t) => t !== 'null');
      if (nonNull.length === 1) {
        const rest = { ...copy };
        delete rest.type;
        return { anyOf: [{ ...rest, type: nonNull[0] }, { type: 'null' }] };
      }
    }
    return copy;
  };
  return {
    name: reqSchema.name,
    strict: provider === 'groq' ? false : reqSchema.strict,
    schema: transform(reqSchema.schema) as Record<string, unknown>,
  };
}

/**
 * Pide JSON estructurado siguiendo la cadena de la tarea. `validate` puede rechazar respuestas
 * incompletas (por ejemplo, menos dossiers que clústeres) para pasar al siguiente modelo.
 */
export async function structured<T>(
  task: LlmTask,
  req: StructuredRequest,
  validate?: (data: T) => string | null,
  log?: (msg: string) => void,
): Promise<StructuredResult<T>> {
  const chain = routes(task);
  if (!chain.length) throw new Error(`Sin proveedores configurados para «${task}»`);
  const errors: string[] = [];

  for (const r of chain) {
    const tag = `${r.provider}/${r.model}`;
    if (exhausted.has(tag)) continue;
    // Protege el presupuesto mensual (< $5): si se alcanza el tope de llamadas pagas, salta OpenAI en tareas de volumen.
    if (r.provider === 'openai' && paidCallsUsed >= paidCallLimit && (task === 'cable' || task === 'body')) {
      errors.push(`${tag}: presupuesto de llamadas pagas alcanzado (${paidCallsUsed}/${paidCallLimit})`);
      continue;
    }
    try {
      const schema = adaptSchemaForProvider(req.schema, r.provider);
      const completion = await clientFor(r).chat.completions.create({
        model: r.model,
        ...(r.extra ?? {}),
        max_completion_tokens: Math.min(req.maxTokens, r.maxOutputTokens),
        response_format: { type: 'json_schema', json_schema: schema },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user as string },
        ],
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming);

      const raw = completion.choices[0]?.message.content;
      if (!raw) throw new Error('respuesta vacía');
      const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
      const data = JSON.parse(cleaned) as T;
      const problem = validate?.(data);
      if (problem) throw new Error(problem);
      if (r.provider === 'openai') paidCallsUsed++;
      else freeCallsUsed++;
      return { data, model: tag };
    } catch (err) {
      const status = (err as { status?: number }).status;
      const msg = err instanceof Error ? err.message : String(err);
      if (status === 429 && /day|daily|quota|per day|RPD|TPD/i.test(msg)) exhausted.add(tag);
      if (status === 404 || /model_not_found|does not exist/i.test(msg)) exhausted.add(tag);
      errors.push(`${tag}: ${status ?? ''} ${msg.slice(0, 140)}`);
      log?.(`${task} → ${tag} falló (${status ?? 'error'}); probando el siguiente`);
    }
  }
  throw new Error(`Todos los modelos fallaron para «${task}»: ${errors.join(' | ')}`);
}
