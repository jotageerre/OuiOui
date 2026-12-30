// AI Gateway de OuiOui: TODA llamada a IA pasa por aquí.
//   1. _ai_claim (una RPC): función registrada, interruptor, circuito, tamaño, ritmo, cupo diario, presupuesto global,
//      idempotencia y reserva — todo atómico en la base de datos. El modelo y los límites los devuelve el servidor.
//   2. Adaptador del proveedor con el timeout de la configuración y la política de reintentos de la función.
//   3. _ai_finalize (una RPC): uso REAL (tokens del proveedor, segundos de audio de Whisper), coste si hay tarifa.
//      Si algo falla se reconcilia igualmente (nunca quedan reservas colgadas; el cron cierra las huérfanas).
// Se registra SOLO metadata (función, modelo, estado, tokens, audio, latencias, categoría de error): nunca el prompt,
// la respuesta, el texto del alumno, la transcripción ni el audio.
import { claimCode, GatewayError, providerCode } from './errors.ts';
import { ProviderError, type ProviderErrorCategory, type ProviderSet, type TokenUsage } from './providers.ts';
import { AI_FEATURES, type AiFeature } from './registry.ts';

export interface Rpc {
  (fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface GatewayDeps {
  rpc: Rpc;
  providers: ProviderSet;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface AiContext {
  userId: string;
  feature: AiFeature;
  requestId: string;
  /** longitud del texto del alumno (o bytes del audio): se compara con max_input_chars, nunca se guarda el contenido */
  inputSize?: number | null;
  expectedTokens?: number | null;
  /**
   * Operación del alumno a efectos de crédito de IA (por defecto, el requestId). Las llamadas que comparten opKey cobran
   * UN solo uso: p. ej. todos los turnos de una conversación. Las funciones internas (credit_cost 0) nunca cobran.
   */
  opKey?: string;
}

export interface Claim {
  usage_id: number;
  provider: string;
  model: string;
  kind: string;
  timeout_ms: number;
  max_retries: number;
  max_output_tokens: number | null;
  max_input_chars: number | null;
  max_context_chars: number | null;
  max_audio_seconds: number | null;
  essential: boolean;
  budget_level: string;
}

/** Espera máxima que se acepta para reintentar un 429 del proveedor dentro de la misma petición. */
export const MAX_RATE_WAIT_MS = 6000;

const nowOf = (d: GatewayDeps) => (d.now ?? Date.now)();
const sleepOf = (d: GatewayDeps) => d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

/** ¿Se reintenta? Nunca por cuota, autenticación, petición inválida, saldo o timeout (multiplicaría el coste). */
export function shouldRetry(e: unknown, attemptsLeft: number): boolean {
  if (attemptsLeft <= 0) return false;
  if (!(e instanceof ProviderError)) return false;
  if (e.category === 'invalid_output' || e.category === 'provider_down') return true;
  if (e.category === 'provider_busy') return e.retryAfterMs !== undefined && e.retryAfterMs <= MAX_RATE_WAIT_MS;
  return false;
}

async function rpcJson(deps: GatewayDeps, fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await deps.rpc(fn, args);
  if (error) throw new GatewayError('ai_failed', null, 'rpc');
  return (data ?? {}) as Record<string, unknown>;
}

/** Reserva o lanza GatewayError (código para la app + espera si se conoce). */
export async function claim(deps: GatewayDeps, ctx: AiContext): Promise<{ claim: Claim; claimMs: number }> {
  if (!AI_FEATURES[ctx.feature]) throw new GatewayError('ai_failed', null, 'unknown_feature');
  const t0 = nowOf(deps);
  const r = await rpcJson(deps, '_ai_claim', {
    p_user: ctx.userId, p_feature: ctx.feature, p_request_id: ctx.requestId,
    p_input_size: ctx.inputSize ?? null, p_expected_tokens: ctx.expectedTokens ?? null, p_expected_audio: null,
    p_op_key: ctx.opKey ?? null,
  });
  const claimMs = nowOf(deps) - t0;
  if (r.ok !== true) {
    const reason = String(r.reason ?? 'unknown');
    throw new GatewayError(claimCode(reason), typeof r.retry_after_s === 'number' ? r.retry_after_s : null, reason);
  }
  return { claim: r as unknown as Claim, claimMs };
}

interface Outcome { status: 'ok' | 'failed' | 'released'; usage?: TokenUsage; audio?: number | null; category?: string | null;
  attempts: number; providerMs: number }

async function finalize(deps: GatewayDeps, c: Claim, claimMs: number, started: number, o: Outcome) {
  // Si la reconciliación falla, el cron (_ai_reap_stale) cerrará la reserva: no se rompe la respuesta al alumno
  try {
    await rpcJson(deps, '_ai_finalize', {
      p_usage_id: c.usage_id, p_status: o.status,
      p_input_tokens: o.usage?.input_tokens ?? null, p_output_tokens: o.usage?.output_tokens ?? null,
      p_audio_seconds: o.audio ?? null, p_latency_ms: Math.round(nowOf(deps) - started), p_provider_latency_ms: Math.round(o.providerMs),
      p_attempts: o.attempts, p_error_category: o.category ?? null, p_claim_ms: Math.round(claimMs),
    });
  } catch { /* reserva cerrada después por el cron */ }
}

const addUsage = (a: TokenUsage, b: TokenUsage | undefined): TokenUsage => (!b ? a : {
  input_tokens: b.input_tokens === null ? a.input_tokens : (a.input_tokens ?? 0) + b.input_tokens,
  output_tokens: b.output_tokens === null ? a.output_tokens : (a.output_tokens ?? 0) + b.output_tokens,
});

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export interface JsonRequest {
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  safetyId: string;
  /** tope propio de la petición (p. ej. según el tamaño del mazo); nunca supera el de la configuración */
  maxOutputTokens?: number;
}

/** Texto estructurado (JSON con esquema estricto) + validación propia. La salida inválida se reintenta si la política lo permite. */
export async function runJson<T>(deps: GatewayDeps, ctx: AiContext, req: JsonRequest, validate: (data: unknown) => Validation<T>,
  pre?: (c: Claim) => void): Promise<{ value: T; model: string; usage: TokenUsage; claim: Claim }> {
  const started = nowOf(deps);
  const { claim: c, claimMs } = await claim(deps, ctx);
  try { pre?.(c); } catch (e) {
    await finalize(deps, c, claimMs, started, { status: 'released', attempts: 0, providerMs: 0 });
    throw e;
  }
  const adapter = deps.providers.llm(c.provider);
  if (!adapter) {
    await finalize(deps, c, claimMs, started, { status: 'released', category: 'not_configured', attempts: 0, providerMs: 0 });
    throw new GatewayError('not_configured');
  }
  const maxOut = Math.min(req.maxOutputTokens ?? c.max_output_tokens ?? 2000, c.max_output_tokens ?? 2000);
  let usage: TokenUsage = { input_tokens: null, output_tokens: null };
  let providerMs = 0;
  let lastCat: ProviderErrorCategory | 'internal' = 'internal';
  let retryAfter: number | null = null;
  const maxAttempts = 1 + Math.max(0, Math.min(2, c.max_retries));
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts++;
    const p0 = nowOf(deps);
    try {
      const res = await adapter.json({ ...req, model: c.model, maxOutputTokens: maxOut, timeoutMs: c.timeout_ms });
      providerMs += nowOf(deps) - p0;
      usage = addUsage(usage, res.usage);
      const v = validate(res.data);
      if (v.ok) {
        await finalize(deps, c, claimMs, started, { status: 'ok', usage, attempts, providerMs });
        return { value: v.value, model: c.model, usage, claim: c };
      }
      lastCat = 'invalid_output';
      if (attempts >= maxAttempts) break;
    } catch (e) {
      providerMs += nowOf(deps) - p0;
      usage = addUsage(usage, (e as { usage?: TokenUsage }).usage);
      lastCat = e instanceof ProviderError ? e.category : 'internal';
      retryAfter = e instanceof ProviderError && e.retryAfterMs !== undefined ? Math.ceil(e.retryAfterMs / 1000) : null;
      if (!shouldRetry(e, maxAttempts - attempts)) break;
      if (e instanceof ProviderError && e.category === 'provider_busy' && e.retryAfterMs) await sleepOf(deps)(e.retryAfterMs + 250);
    }
  }
  await finalize(deps, c, claimMs, started, { status: 'failed', usage, category: lastCat, attempts, providerMs });
  throw new GatewayError(providerCode(lastCat), lastCat === 'provider_busy' ? retryAfter : null, lastCat);
}

/** Transcripción: uso = segundos REALES de audio que devuelve Whisper (sin tokens inventados). Sin reintentos por defecto. */
export async function runTranscription(deps: GatewayDeps, ctx: AiContext, file: Blob, filename: string, keyterms: string[] = []):
  Promise<{ text: string; duration: number | null; claim: Claim }> {
  const started = nowOf(deps);
  const { claim: c, claimMs } = await claim(deps, { ...ctx, inputSize: ctx.inputSize ?? file.size });
  const adapter = deps.providers.stt(c.provider);
  if (!adapter) {
    await finalize(deps, c, claimMs, started, { status: 'released', category: 'not_configured', attempts: 0, providerMs: 0 });
    throw new GatewayError('not_configured');
  }
  const maxAttempts = 1 + Math.max(0, Math.min(2, c.max_retries));
  let attempts = 0;
  let providerMs = 0;
  let lastErr: unknown = null;
  while (attempts < maxAttempts) {
    attempts++;
    const p0 = nowOf(deps);
    try {
      const res = await adapter.transcribe({ model: c.model, file, filename, keyterms, timeoutMs: c.timeout_ms });
      providerMs += nowOf(deps) - p0;
      await finalize(deps, c, claimMs, started, { status: 'ok', audio: res.duration, attempts, providerMs });
      return { ...res, claim: c };
    } catch (e) {
      providerMs += nowOf(deps) - p0;
      lastErr = e;
      if (!shouldRetry(e, maxAttempts - attempts)) break;
    }
  }
  const cat = lastErr instanceof ProviderError ? lastErr.category : 'internal';
  await finalize(deps, c, claimMs, started, { status: 'failed', category: cat, attempts, providerMs });
  throw new GatewayError(providerCode(cat), null, cat);
}

/** Voz (TTS). */
export async function runTts(deps: GatewayDeps, ctx: AiContext, text: string): Promise<{ audio: Uint8Array; claim: Claim }> {
  const started = nowOf(deps);
  const { claim: c, claimMs } = await claim(deps, { ...ctx, inputSize: ctx.inputSize ?? text.length });
  const adapter = deps.providers.tts(c.provider);
  if (!adapter) {
    await finalize(deps, c, claimMs, started, { status: 'released', category: 'not_configured', attempts: 0, providerMs: 0 });
    throw new GatewayError('not_configured');
  }
  const p0 = nowOf(deps);
  try {
    const audio = await adapter.speak({ model: c.model, text, timeoutMs: c.timeout_ms });
    await finalize(deps, c, claimMs, started, { status: 'ok', attempts: 1, providerMs: nowOf(deps) - p0 });
    return { audio, claim: c };
  } catch (e) {
    const cat = e instanceof ProviderError ? e.category : 'internal';
    await finalize(deps, c, claimMs, started, { status: 'failed', category: cat, attempts: 1, providerMs: nowOf(deps) - p0 });
    throw new GatewayError(providerCode(cat), null, cat);
  }
}

/** Devuelve una reserva sin haber llamado al proveedor (p. ej. el resultado ya existía al terminar de reservar). */
export async function release(deps: GatewayDeps, c: Claim) {
  await finalize(deps, c, 0, nowOf(deps), { status: 'released', attempts: 0, providerMs: 0 });
}
