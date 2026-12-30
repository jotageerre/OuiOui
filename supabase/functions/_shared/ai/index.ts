// Punto de entrada del AI Gateway para las Edge Functions. Las claves se leen SOLO aquí, de los secrets de
// Supabase (nunca de la app ni de EXPO_PUBLIC_*). Si falta una clave, las funciones de ese proveedor responden
// «no configurado» sin llamar a nadie.
import { fail, reply } from '../http.ts';
import type { Admin } from '../supabase.ts';
import { GatewayError } from './errors.ts';
import type { GatewayDeps } from './gateway.ts';
import { providersFromKeys } from './providers.ts';

export * from './errors.ts';
export * from './gateway.ts';
export { fitHistory } from './context.ts';
export { AI_FEATURES, type AiFeature, isAiFeature, requestId } from './registry.ts';

export function gatewayDeps(admin: Admin): GatewayDeps {
  const providers = providersFromKeys(
    { groq: Deno.env.get('GROQ_API_KEY') || null, xai: Deno.env.get('XAI_API_KEY') || null,
      anthropic: Deno.env.get('ANTHROPIC_API_KEY') || null },
    fetch,
    Deno.env.get('GROQ_REASONING_EFFORT') ?? 'low',
    Deno.env.get('ANTHROPIC_EFFORT') ?? 'medium',
  );
  return { rpc: (fn, args) => admin.rpc(fn, args), providers };
}

/** Respuesta HTTP para un error del gateway: código estable + espera (si se conoce). Sin detalles del proveedor. */
export function gatewayFail(e: unknown, message?: string): Response {
  if (!(e instanceof GatewayError)) return fail('ai_failed', message);
  if (e.retryAfterS !== null) {
    const res = fail(e.code, message);
    return reply(res.status, { error: e.code, message: message ?? e.code, retry_after_s: e.retryAfterS });
  }
  return fail(e.code, message);
}

/**
 * Comprobación ORIENTATIVA (no reserva nada; la decisión real es la de _ai_claim): ¿tiene sentido empezar algo que
 * necesitará esta función? Sirve para no abrir una conversación que no podrá continuar. null = disponible.
 */
export async function featureUnavailable(admin: Admin, userId: string, feature: string): Promise<GatewayError | null> {
  const day = new Date().toISOString().slice(0, 10);
  const [{ data: f }, { data: s }, { data: c }] = await Promise.all([
    admin.from('ai_features').select('enabled, essential, per_day, provider').eq('feature', feature).maybeSingle(),
    admin.from('ai_settings').select('circuit_state, breaker_open_until').eq('id', 1).maybeSingle(),
    admin.from('ai_user_counters').select('requests').eq('user_id', userId).eq('feature', feature).eq('day', day).maybeSingle(),
  ]);
  if (!f) return new GatewayError('ai_failed', null, 'unknown_feature');
  const keys: Record<string, string | undefined> = { groq: Deno.env.get('GROQ_API_KEY'), xai: Deno.env.get('XAI_API_KEY'),
    anthropic: Deno.env.get('ANTHROPIC_API_KEY') };
  if (!keys[f.provider]) return new GatewayError('not_configured');
  if (!f.enabled || s?.circuit_state === 'disabled' || (s?.circuit_state === 'degraded' && !f.essential)) return new GatewayError('ai_disabled');
  if (s?.breaker_open_until && new Date(s.breaker_open_until).getTime() > Date.now()) return new GatewayError('ai_provider_down');
  if ((c?.requests ?? 0) >= f.per_day) return new GatewayError('ai_daily_limit');
  return null;
}

/**
 * Comprobación ORIENTATIVA de créditos de IA (no reserva nada; la decisión real es la de _ai_claim): ¿queda algún uso
 * para empezar esta operación? Evita transcribir un audio o abrir una conversación que no podrá evaluarse.
 * `opKey` = una operación ya pagada (p. ej. la conversación en curso) no necesita saldo. null = hay saldo (o no hace falta).
 */
export async function creditsUnavailable(admin: Admin, userId: string, feature: string, opKey?: string): Promise<GatewayError | null> {
  const { data, error } = await admin.rpc('_ai_credit_check', { p_user: userId, p_feature: feature, p_op_key: opKey ?? null });
  if (error || !data) return null; // ante la duda decide _ai_claim, que es la fuente de verdad
  const c = data as { ok?: boolean; resets_at?: string };
  if (c.ok !== false) return null;
  const wait = c.resets_at ? Math.max(1, Math.ceil((new Date(c.resets_at).getTime() - Date.now()) / 1000)) : null;
  return new GatewayError('ai_credits_exhausted', wait, 'credits_exhausted');
}
