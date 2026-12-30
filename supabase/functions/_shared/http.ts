// Respuestas HTTP comunes de las Edge Functions de OuiOui
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/**
 * Códigos de error estables que entiende la app:
 *   not_configured   falta la clave del proveedor en los secrets → la app muestra el modo sin IA
 *   rate_limited     límite diario de uso de IA alcanzado
 *   invalid_params   parámetros fuera de lo permitido
 *   ai_invalid       Grok devolvió contenido que no pasó la validación (tras un reintento)
 *   ai_failed        error del proveedor
 *   ai_timeout       el proveedor no respondió a tiempo
 *   ai_no_credit     la cuenta del proveedor no tiene saldo
 *   ai_unavailable   clave del proveedor inválida o sin permisos (configuración del servidor)
 *   ai_busy          el proveedor está saturado o limita las peticiones
 *   forbidden        la sesión es válida pero no puede hacer esto
 *   ai_*             códigos del AI Gateway (_shared/ai/errors.ts)
 */
export type ErrorCode =
  | 'unauthorized' | 'invalid_params' | 'not_found' | 'not_configured' | 'rate_limited'
  | 'ai_invalid' | 'ai_failed' | 'method_not_allowed' | 'payload_too_large'
  | 'ai_timeout' | 'ai_no_credit' | 'ai_unavailable' | 'ai_busy' | 'forbidden'
  // AI Gateway (iteración 13): A = decide OuiOui, B = falla el proveedor
  | 'ai_user_rate_limit' | 'ai_daily_limit' | 'ai_credits_exhausted' | 'ai_global_limit' | 'ai_disabled' | 'ai_input_too_large'
  | 'ai_in_progress' | 'ai_duplicate' | 'ai_provider_busy' | 'ai_provider_down';

const STATUS: Record<ErrorCode, number> = {
  unauthorized: 401, invalid_params: 400, not_found: 404, not_configured: 503, rate_limited: 429,
  ai_invalid: 502, ai_failed: 502, method_not_allowed: 405, payload_too_large: 413,
  ai_timeout: 504, ai_no_credit: 503, ai_unavailable: 503, ai_busy: 503, forbidden: 403,
  ai_user_rate_limit: 429, ai_daily_limit: 429, ai_credits_exhausted: 429, ai_global_limit: 503, ai_disabled: 503, ai_input_too_large: 413,
  ai_in_progress: 409, ai_duplicate: 409, ai_provider_busy: 503, ai_provider_down: 503,
};

export const fail = (code: ErrorCode, message?: string) => reply(STATUS[code], { error: code, message: message ?? code });

export const preflight = (req: Request) => (req.method === 'OPTIONS' ? new Response('ok', { headers: cors }) : null);
