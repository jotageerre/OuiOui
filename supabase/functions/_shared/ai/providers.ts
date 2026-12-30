// Adaptadores de proveedor (ÚNICO sitio con URLs y cabeceras de proveedores de IA; ver test «sin llamadas directas»).
//   Anthropic · texto JSON estricto: POST /v1/messages (output_config.format json_schema; Claude Haiku 5.5)
//   Groq · texto JSON estricto: POST /openai/v1/chat/completions (response_format json_schema, strict)
//   Groq · transcripción:       POST /openai/v1/audio/transcriptions (verbose_json → duración real en segundos)
//   xAI  · voz (TTS):           POST /v1/tts (solo si existe XAI_API_KEY; hoy no existe → «no configurado»)
// El modelo llega SIEMPRE del servidor (ai_features + allowlist), nunca de la app. Las claves no se registran ni
// se devuelven. `fetch` es inyectable: los tests usan un proveedor falso y nunca gastan cuota real.

export type Provider = 'groq' | 'xai' | 'anthropic';
export type ProviderErrorCategory =
  | 'provider_busy' | 'provider_down' | 'timeout' | 'invalid_output' | 'bad_request' | 'auth' | 'no_credit' | 'not_configured';

export class ProviderError extends Error {
  /** Espera pedida por el proveedor (429), si la indica */
  retryAfterMs?: number;
  category: ProviderErrorCategory;
  status?: number;
  constructor(category: ProviderErrorCategory, message: string, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.category = category;
    this.status = status;
  }
}

export interface TokenUsage { input_tokens: number | null; output_tokens: number | null }

export interface JsonCall {
  model: string;
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  safetyId: string;
  timeoutMs: number;
}

export interface LlmAdapter { json(call: JsonCall): Promise<{ data: unknown; usage: TokenUsage }> }
export interface SttAdapter {
  transcribe(call: { model: string; file: Blob; filename: string; keyterms: string[]; timeoutMs: number }): Promise<{ text: string; duration: number | null }>;
}
export interface TtsAdapter { speak(call: { model: string; text: string; timeoutMs: number }): Promise<Uint8Array> }

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const GROQ_BASE = 'https://api.groq.com/openai/v1';
const XAI_BASE = 'https://api.x.ai/v1';
const ANTHROPIC_BASE = 'https://api.anthropic.com/v1';
// Versión de la API de Anthropic: con 2026-10-21 NO se envían temperature/top_p/top_k (los rechaza)
export const ANTHROPIC_VERSION = '2026-10-21';

/**
 * Modo strict: todo objeto con additionalProperties:false y todas sus propiedades en `required`.
 * Se aplica a cualquier esquema antes de enviarlo.
 */
export function strictSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    out[k] = k === 'properties' && v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, strictSchema(pv)]))
      : strictSchema(v);
  }
  const type = out.type;
  if (type === 'object' || (Array.isArray(type) && type.includes('object')) || out.properties) {
    out.additionalProperties = false;
    if (out.properties) out.required = Object.keys(out.properties as Record<string, unknown>);
  }
  return out;
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } catch (e) {
    if (controller.signal.aborted) throw new ProviderError('timeout', `Sin respuesta en ${ms / 1000}s`);
    if (e instanceof ProviderError) throw e;
    throw new ProviderError('provider_down', 'Sin conexión con el proveedor'); // red / DNS / conexión cortada
  } finally {
    clearTimeout(timer);
  }
}

// Groq valida la salida contra el esquema: si el modelo se sale responde 400 json_validate_failed (salida inválida)
const SCHEMA_MISMATCH = /json_validate_failed|does not match the expected schema/i;
// Sin saldo de verdad (no un enlace a «billing» dentro de otro error)
const NO_CREDIT = /insufficient (credit|balance|funds|quota)|no (remaining )?credit|credit balance is too low|spending limit (reached|exceeded)|payment required/i;

/** Clasifica una respuesta HTTP de error. NUNCA conserva el cuerpo (puede incluir texto generado). */
export async function httpError(res: Response): Promise<ProviderError> {
  const body = (await res.text().catch(() => '')).slice(0, 2000);
  const s = res.status;
  let category: ProviderErrorCategory;
  if (s === 400 && SCHEMA_MISMATCH.test(body)) category = 'invalid_output';
  // 429 SIEMPRE es «ocupado»: el 429 de Groq por TPM incluye «Upgrade to Dev Tier … /settings/billing» y antes se
  // confundía con «sin saldo» (la app apagaba la IA toda la sesión)
  else if (s === 429 || s === 498 || s === 529) category = 'provider_busy'; // 529 = «overloaded» de Anthropic
  else if (s === 402 || (s < 500 && NO_CREDIT.test(body))) category = 'no_credit';
  else if (s === 401 || s === 403) category = 'auth';
  else if (s >= 500) category = s === 503 ? 'provider_busy' : 'provider_down';
  else category = 'bad_request';
  const err = new ProviderError(category, `HTTP ${s}`, s);
  if (s === 429) {
    // «retry-after: 2» o «Please try again in 1.85s» en el mensaje
    const header = Number(res.headers.get('retry-after'));
    const inText = /try again in ([\d.]+)(ms|s)/i.exec(body);
    const ms = Number.isFinite(header) && header > 0 ? header * 1000
      : inText ? Number(inText[1]) * (inText[2] === 'ms' ? 1 : 1000) : undefined;
    if (ms !== undefined) err.retryAfterMs = ms;
  }
  return err;
}

function parseJson(text: string | undefined | null): unknown {
  if (!text) throw new ProviderError('invalid_output', 'Respuesta sin texto');
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError('invalid_output', 'La respuesta no es JSON');
  }
}

interface ChatOutput {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function groqLlm(key: string, fetchImpl: Fetch = fetch, reasoningEffort = 'low'): LlmAdapter {
  return {
    async json(c) {
      const res = await withTimeout(c.timeoutMs, (signal) => fetchImpl(`${GROQ_BASE}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: c.model,
          messages: [{ role: 'system', content: c.instructions }, { role: 'user', content: c.input }],
          // gpt-oss razona antes de responder: el margen de tokens incluye ese razonamiento
          max_completion_tokens: c.maxOutputTokens + 2000,
          reasoning_effort: reasoningEffort,
          include_reasoning: false,
          user: c.safetyId, // identificador seudónimo, nunca el email
          response_format: { type: 'json_schema', json_schema: { name: c.schemaName, schema: strictSchema(c.schema), strict: true } },
        }),
      }));
      if (!res.ok) throw await httpError(res);
      const body = (await res.json()) as ChatOutput;
      const usage = { input_tokens: body.usage?.prompt_tokens ?? null, output_tokens: body.usage?.completion_tokens ?? null };
      try {
        return { data: parseJson(body.choices?.[0]?.message?.content), usage };
      } catch (e) {
        // salida inválida PERO facturada: el uso viaja con el error para contarlo
        (e as ProviderError & { usage?: TokenUsage }).usage = usage;
        throw e;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Anthropic · Messages API. Salida JSON con esquema (output_config.format). Claude Haiku 5.5: el razonamiento adaptativo está
// activo por defecto y cuenta dentro de max_tokens (de ahí el margen); NO admite temperature/top_p/top_k ni prefill.
// El modelo llega del servidor (ai_features → allowlist). La clave solo existe en los secrets de Supabase.
// ---------------------------------------------------------------------------------------------------------------------

/** Margen de max_tokens para el razonamiento adaptativo (se descuenta del mismo tope que la respuesta). */
const ANTHROPIC_THINKING_MARGIN = 3000;
export const ANTHROPIC_EFFORTS = ['low', 'medium', 'high'] as const;

// La decodificación restringida de Anthropic no admite estas palabras clave; validation.ts vuelve a comprobar todo igualmente
const UNSUPPORTED_SCHEMA_KEYS = new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'minItems', 'maxItems', 'uniqueItems']);

/** Esquema estricto sin las restricciones numéricas/de longitud que Anthropic rechaza (los nombres de propiedades no se tocan). */
export function anthropicSchema(node: unknown): unknown {
  const strip = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(strip);
    if (!n || typeof n !== 'object') return n;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(k)) continue;
      out[k] = k === 'properties' && v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, strip(pv)]))
        : strip(v);
    }
    return out;
  };
  return strip(strictSchema(node));
}

interface MessagesOutput {
  content?: { type?: string; text?: string }[];
  stop_reason?: string | null;
  usage?: { input_tokens?: number; output_tokens?: number };
}

const withUsage = (e: ProviderError, usage: TokenUsage): ProviderError => {
  (e as ProviderError & { usage?: TokenUsage }).usage = usage; // facturada igualmente: el uso viaja con el error para contarlo
  return e;
};

export function anthropicLlm(key: string, fetchImpl: Fetch = fetch, effort = 'medium'): LlmAdapter {
  const safeEffort = (ANTHROPIC_EFFORTS as readonly string[]).includes(effort) ? effort : 'medium';
  return {
    async json(c) {
      const res = await withTimeout(c.timeoutMs, (signal) => fetchImpl(`${ANTHROPIC_BASE}/messages`, {
        method: 'POST',
        signal,
        headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: c.model,
          max_tokens: c.maxOutputTokens + ANTHROPIC_THINKING_MARGIN,
          system: c.instructions,
          messages: [{ role: 'user', content: c.input }],
          output_config: { effort: safeEffort, format: { type: 'json_schema', schema: anthropicSchema(c.schema) } },
          metadata: { user_id: c.safetyId }, // identificador seudónimo, nunca el email
        }),
      }));
      if (!res.ok) throw await httpError(res);
      const body = (await res.json()) as MessagesOutput;
      const usage = { input_tokens: body.usage?.input_tokens ?? null, output_tokens: body.usage?.output_tokens ?? null };
      // Un rechazo de seguridad no se reintenta (no cambiaría); salida cortada = JSON incompleto
      if (body.stop_reason === 'refusal') throw withUsage(new ProviderError('bad_request', 'Rechazo del proveedor'), usage);
      if (body.stop_reason === 'max_tokens') throw withUsage(new ProviderError('invalid_output', 'Respuesta cortada'), usage);
      // Los bloques se leen por tipo, no por posición (puede haber bloques «thinking» antes del texto)
      const text = (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
      try {
        return { data: parseJson(text), usage };
      } catch (e) {
        throw withUsage(e as ProviderError, usage);
      }
    },
  };
}

export function groqStt(key: string, fetchImpl: Fetch = fetch): SttAdapter {
  return {
    async transcribe(c) {
      const form = new FormData();
      form.append('model', c.model);
      form.append('language', 'fr');
      form.append('response_format', 'verbose_json'); // incluye la duración real
      form.append('temperature', '0');
      // Whisper admite un «prompt» corto como contexto: las palabras clave de la consigna
      const prompt = c.keyterms.filter((t) => t.length <= 50).slice(0, 20).join(', ');
      if (prompt) form.append('prompt', prompt.slice(0, 400));
      form.append('file', c.file, c.filename);
      const res = await withTimeout(c.timeoutMs, (signal) => fetchImpl(`${GROQ_BASE}/audio/transcriptions`, {
        method: 'POST', signal, headers: { Authorization: `Bearer ${key}` }, body: form,
      }));
      if (!res.ok) throw await httpError(res);
      const body = (await res.json()) as { text?: string; duration?: number };
      return { text: (body.text ?? '').trim(), duration: typeof body.duration === 'number' ? body.duration : null };
    },
  };
}

export function xaiTts(key: string, fetchImpl: Fetch = fetch): TtsAdapter {
  return {
    async speak(c) {
      const voice = c.model.startsWith('tts:') ? c.model.slice(4) : c.model;
      const res = await withTimeout(c.timeoutMs, (signal) => fetchImpl(`${XAI_BASE}/tts`, {
        method: 'POST', signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: c.text, voice_id: voice, language: 'fr' }),
      }));
      if (!res.ok) throw await httpError(res);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

/** Adaptadores disponibles según las claves del servidor (null = ese proveedor no está configurado). */
export interface ProviderSet {
  llm(provider: string): LlmAdapter | null;
  stt(provider: string): SttAdapter | null;
  tts(provider: string): TtsAdapter | null;
}

export function providersFromKeys(keys: { groq: string | null; xai: string | null; anthropic?: string | null }, fetchImpl: Fetch = fetch,
  reasoningEffort = 'low', anthropicEffort = 'medium'): ProviderSet {
  return {
    llm: (p) => (p === 'groq' && keys.groq ? groqLlm(keys.groq, fetchImpl, reasoningEffort)
      : p === 'anthropic' && keys.anthropic ? anthropicLlm(keys.anthropic, fetchImpl, anthropicEffort) : null),
    stt: (p) => (p === 'groq' && keys.groq ? groqStt(keys.groq, fetchImpl) : null),
    tts: (p) => (p === 'xai' && keys.xai ? xaiTts(keys.xai, fetchImpl) : null),
  };
}
