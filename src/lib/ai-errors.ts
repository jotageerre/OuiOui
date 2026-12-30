import { t } from '../i18n/core.ts';

// Mapeo centralizado de errores de las Edge Functions de IA → código estable +
// mensaje en español. Sin dependencias de React Native: se prueba con node --test.
//
// Importante: en Expo SDK 57 `fetch` es expo/fetch y su respuesta NO es
// `instanceof Response`. Por eso aquí todo se detecta por forma (status, json…)
// y nunca con instanceof. Un error desconocido NUNCA se presenta como "sin conexión".

export const AI_CODES = ['network', 'timeout', 'unauthorized', 'forbidden', 'not_configured', 'no_credit', 'rate_limited',
  'busy', 'server_error', 'invalid_input', 'ai_invalid', 'not_found', 'payload_too_large',
  'user_rate_limit', 'daily_limit', 'credits_exhausted', 'global_limit', 'disabled', 'input_too_large', 'in_progress', 'provider_down'] as const;

export type AiErrorCode =
  | 'network'           // NETWORK_ERROR: la petición no llegó a salir / no hubo respuesta
  | 'timeout'           // TIMEOUT: la IA o la red tardaron demasiado
  | 'unauthorized'      // UNAUTHORIZED: sesión caducada (tras intentar refrescarla)
  | 'forbidden'         // sesión válida, acción no permitida
  | 'not_configured'    // AI_NOT_CONFIGURED: falta la clave del proveedor o es inválida
  | 'no_credit'         // XAI_NO_CREDIT: la cuenta del proveedor no tiene saldo
  | 'rate_limited'      // RATE_LIMIT: límite diario de OuiOui o del servidor
  | 'busy'              // el proveedor está saturado
  | 'server_error'      // SERVER_ERROR
  | 'invalid_input'     // INVALID_INPUT
  | 'ai_invalid'        // la IA devolvió algo que no pasó la validación
  | 'not_found'
  | 'payload_too_large'
  // AI Gateway (iteración 13). A = lo decide OuiOui; B = falla el proveedor
  | 'user_rate_limit'   // A · demasiado seguido / demasiadas a la vez
  | 'daily_limit'       // A · límite de esta función por hoy
  | 'credits_exhausted' // A · se acabaron los usos gratuitos de IA de hoy (compartidos entre todas las funciones)
  | 'global_limit'      // A · la IA de OuiOui llegó a su límite de hoy (para todos)
  | 'disabled'          // A · función desactivada temporalmente desde el servidor
  | 'input_too_large'   // A · texto o audio por encima del límite (no se recorta)
  | 'in_progress'       // A · la misma petición ya se está procesando (doble toque)
  | 'provider_down';    // B · la IA no responde ahora mismo (el «busy» es su 429: muy ocupada)

/** Mensaje para cada código, en el idioma de interfaz actual. */
export const aiMessage = (code: AiErrorCode, retryAfterS?: number | null): string => {
  // Con espera conocida (Retry-After real) y corta, se dice cuánto
  if (retryAfterS && retryAfterS > 0 && retryAfterS <= 120) {
    if (code === 'busy') return t('errors.ai.busyIn', { s: String(retryAfterS) });
    if (code === 'user_rate_limit') return t('errors.ai.userRateIn', { s: String(retryAfterS) });
  }
  return t(`errors.ai.${code}`);
};

/** @deprecated usa aiMessage(code); se mantiene como vista (getter) en el idioma actual. */
export const AI_MESSAGES = new Proxy({} as Record<AiErrorCode, string>, {
  get: (_target, code: string) => aiMessage(code as AiErrorCode),
  ownKeys: () => [...AI_CODES],
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
});

/** ¿Tiene sentido ofrecer "Reintentar"? (nunca para 400/401/403/429 ni falta de configuración) */
export const RETRYABLE: ReadonlySet<AiErrorCode> = new Set(['network', 'timeout', 'busy', 'server_error', 'ai_invalid', 'provider_down',
  'in_progress', 'user_rate_limit']);

/** Ahora mismo no hay IA para esto (cupo, presupuesto, apagada o caída): ofrecer la alternativa sin IA. */
export const AI_UNAVAILABLE_NOW: ReadonlySet<AiErrorCode> = new Set(['not_configured', 'no_credit', 'rate_limited', 'daily_limit', 'credits_exhausted',
  'global_limit', 'disabled', 'provider_down']);

/** Para la analítica anónima: límite de OuiOui (A) o IA no disponible (B); null = otro error. */
export function aiErrorFamily(code: AiErrorCode): 'limit' | 'unavailable' | null {
  if (code === 'rate_limited' || code === 'user_rate_limit' || code === 'daily_limit' || code === 'credits_exhausted' || code === 'global_limit') return 'limit';
  if (code === 'busy' || code === 'provider_down' || code === 'disabled' || code === 'not_configured' || code === 'no_credit') return 'unavailable';
  return null;
}

/** Espera en segundos que indica el servidor ({ retry_after_s }), si la hay. */
export function retryAfterFrom(body: unknown): number | null {
  const v = body && typeof body === 'object' ? (body as { retry_after_s?: unknown }).retry_after_s : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.ceil(v) : null;
}

/** Sin IA disponible en el servidor: la app pasa a su modo sin IA. */
export const AI_OFF: ReadonlySet<AiErrorCode> = new Set(['not_configured', 'no_credit']);

// Códigos que devuelven las Edge Functions de OuiOui (supabase/functions/_shared/http.ts)
const SERVER_CODES: Record<string, AiErrorCode> = {
  not_configured: 'not_configured',
  ai_unavailable: 'not_configured',
  ai_no_credit: 'no_credit',
  rate_limited: 'rate_limited',
  ai_busy: 'busy',
  ai_timeout: 'timeout',
  invalid_params: 'invalid_input',
  payload_too_large: 'payload_too_large',
  unauthorized: 'unauthorized',
  forbidden: 'forbidden',
  not_found: 'not_found',
  ai_invalid: 'ai_invalid',
  ai_failed: 'server_error',
  method_not_allowed: 'server_error',
  ai_user_rate_limit: 'user_rate_limit',
  ai_daily_limit: 'daily_limit',
  ai_credits_exhausted: 'credits_exhausted',
  ai_global_limit: 'global_limit',
  ai_disabled: 'disabled',
  ai_input_too_large: 'input_too_large',
  ai_in_progress: 'in_progress',
  ai_duplicate: 'in_progress',
  ai_provider_busy: 'busy',
  ai_provider_down: 'provider_down',
};

/** Código a partir del estado HTTP y, si existe, del cuerpo `{ error }` de OuiOui. */
export function mapHttpError(status: number, body?: unknown): AiErrorCode {
  const code = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  if (typeof code === 'string' && SERVER_CODES[code]) return SERVER_CODES[code];
  if (status === 400 || status === 422) return 'invalid_input';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'server_error'; // función no desplegada: no es "no encontrado" para el usuario
  if (status === 408 || status === 504) return 'timeout';
  if (status === 409) return 'in_progress';
  if (status === 413) return 'payload_too_large';
  if (status === 429) return 'rate_limited';
  return 'server_error';
}

interface ResponseLike {
  status: number;
  clone?: () => ResponseLike;
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
}

const isResponseLike = (v: unknown): v is ResponseLike =>
  !!v && typeof v === 'object' && typeof (v as { status?: unknown }).status === 'number';

async function readBody(res: ResponseLike): Promise<unknown> {
  try {
    const r = typeof res.clone === 'function' ? res.clone() : res;
    if (typeof r.text === 'function') {
      const text = await r.text();
      return text ? JSON.parse(text) : undefined;
    }
    if (typeof r.json === 'function') return await r.json();
  } catch {
    // cuerpo vacío o no JSON: se decide por el estado
  }
  return undefined;
}

const TIMEOUT_RE = /timeout|timed out|abort/i;
const NETWORK_RE = /network request failed|failed to fetch|network ?error|internet|offline|unable to resolve host|ENOTFOUND|ECONNREFUSED|ECONNRESET|connection/i;

/**
 * Convierte cualquier error de `supabase.functions.invoke` o de `fetch` en un código.
 *  · FunctionsHttpError  → estado + cuerpo de la respuesta (context)
 *  · FunctionsRelayError → error del relay de Supabase (servidor)
 *  · FunctionsFetchError → la petición no salió: red o timeout (según la causa)
 *  · AbortError / TimeoutError → timeout
 */
export async function mapAiError(err: unknown): Promise<AiErrorCode> {
  return (await mapAiErrorDetail(err)).code;
}

/** Igual que mapAiError, con la espera que indique el servidor (retry_after_s). */
export async function mapAiErrorDetail(err: unknown): Promise<{ code: AiErrorCode; retryAfterS: number | null }> {
  if (err && typeof err === 'object' && isResponseLike((err as { context?: unknown }).context)
      && (err as { name?: string }).name !== 'FunctionsRelayError') {
    const res = (err as { context: ResponseLike }).context;
    const body = await readBody(res);
    return { code: mapHttpError(res.status, body), retryAfterS: retryAfterFrom(body) };
  }
  return { code: await mapAiErrorCode(err), retryAfterS: null };
}

async function mapAiErrorCode(err: unknown): Promise<AiErrorCode> {
  if (!err || typeof err !== 'object') return 'server_error';
  const e = err as { name?: string; message?: string; context?: unknown; status?: unknown };
  const name = e.name ?? '';
  const message = e.message ?? '';

  if (isResponseLike(e.context)) {
    if (name === 'FunctionsRelayError') return 'server_error';
    return mapHttpError(e.context.status, await readBody(e.context));
  }
  if (name === 'AbortError' || name === 'TimeoutError') return 'timeout';
  if (name === 'FunctionsFetchError') {
    const cause = e.context as { name?: string; message?: string } | undefined;
    const detail = `${cause?.name ?? ''} ${cause?.message ?? ''} ${message}`;
    if (TIMEOUT_RE.test(detail)) return 'timeout';
    // Fallos del propio cliente (p. ej. un FormData que fetch no sabe enviar) no son "sin conexión"
    if (/unsupported|not supported|invalid|is not a function|cannot/i.test(detail) && !NETWORK_RE.test(detail)) return 'server_error';
    return 'network';
  }
  if (name === 'TypeError' && NETWORK_RE.test(message)) return 'network';
  if (TIMEOUT_RE.test(message)) return 'timeout';
  if (NETWORK_RE.test(message) && /fetch/i.test(message)) return 'network';
  return 'server_error';
}
