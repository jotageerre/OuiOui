// Errores del AI Gateway → códigos estables para la app (nunca «Groq», «TPM», trazas ni el error crudo).
// Dos familias distintas, como pide la UX:
//   A) OuiOui decide no llamar (cuota del alumno, presupuesto global, función apagada…)
//   B) el proveedor falla (saturado = su 429/503, caído, sin respuesta)
import type { ProviderErrorCategory } from './providers.ts';

export type GatewayCode =
  | 'ai_user_rate_limit'   // A · demasiado seguido / demasiadas a la vez / bloqueo temporal por abuso
  | 'ai_daily_limit'       // A · cupo diario de esta función (o tope diario de uso del alumno)
  | 'ai_credits_exhausted' // A · se agotaron los usos de IA del día (compartidos entre todas las funciones)
  | 'ai_global_limit'      // A · presupuesto global de OuiOui para hoy
  | 'ai_disabled'          // A · función o IA desactivada desde el servidor (interruptor / circuito)
  | 'ai_input_too_large'   // A · entrada por encima del límite (no se trunca)
  | 'ai_in_progress'       // A · la misma petición ya se está procesando (doble toque)
  | 'ai_duplicate'         // A · la misma petición ya se hizo
  | 'ai_provider_busy'     // B · el proveedor limita o está saturado (su 429)
  | 'ai_provider_down'     // B · el proveedor no responde / circuito abierto
  | 'ai_timeout'           // B · sin respuesta a tiempo
  | 'ai_invalid'           // B · salida inválida tras los reintentos permitidos
  | 'ai_no_credit'         // configuración: la cuenta del proveedor sin saldo
  | 'not_configured'       // configuración: falta la clave del proveedor
  | 'ai_failed';           // cualquier otro fallo

export class GatewayError extends Error {
  code: GatewayCode;
  retryAfterS: number | null;
  reason: string | null;
  constructor(code: GatewayCode, retryAfterS: number | null = null, reason: string | null = null) {
    super(code);
    this.name = 'GatewayError';
    this.code = code;
    this.retryAfterS = retryAfterS;
    this.reason = reason;
  }
}

/** Razón de rechazo de _ai_claim → código. */
export function claimCode(reason: string): GatewayCode {
  switch (reason) {
    case 'user_rate': case 'too_many_concurrent': case 'abuse_blocked': return 'ai_user_rate_limit';
    case 'user_daily': case 'user_tokens_daily': case 'user_audio_daily': return 'ai_daily_limit';
    case 'credits_exhausted': return 'ai_credits_exhausted';
    case 'global_limit': case 'global_degraded': return 'ai_global_limit';
    case 'feature_disabled': case 'circuit_disabled': case 'degraded': return 'ai_disabled';
    case 'breaker_open': return 'ai_provider_down';
    case 'input_too_large': return 'ai_input_too_large';
    case 'in_progress': return 'ai_in_progress';
    case 'duplicate': return 'ai_duplicate';
    default: return 'ai_failed';  // unknown_feature, invalid_request, unauthorized: fallos del servidor, no del alumno
  }
}

/** Categoría del fallo del proveedor → código. */
export function providerCode(cat: ProviderErrorCategory | 'internal'): GatewayCode {
  switch (cat) {
    case 'provider_busy': return 'ai_provider_busy';
    case 'provider_down': return 'ai_provider_down';
    case 'timeout': return 'ai_timeout';
    case 'invalid_output': return 'ai_invalid';
    case 'no_credit': return 'ai_no_credit';
    case 'auth': case 'not_configured': return 'not_configured';
    default: return 'ai_failed';
  }
}
