// Lógica completa de `evaluate-expression` con las dependencias INYECTADAS (sin Deno ni red), para poder probar de punta a
// punta —autenticación, validación, gateway, proveedor, validación de salida— con proveedores simulados.
// La Edge Function (evaluate-expression/index.ts) solo conecta las dependencias reales.
import { GatewayError } from './ai/errors.ts';
import { type GatewayDeps, runJson } from './ai/gateway.ts';
import { requestId } from './ai/registry.ts';
import {
  type ActivityFacts, buildExpressionInput, countWordsServer, expressionInstructions, expressionSchema, parseExpressionRequest,
  validateExpressionEvaluation, type ExpressionEvaluation,
} from './expression.ts';
import { cors, fail, preflight, reply } from './http.ts';
import type { SupportLang } from './pedagogy.ts';
import { looksLikeInjection } from './validation.ts';

export interface HandlerEnv {
  facts: Record<string, ActivityFacts>;
  gateway: GatewayDeps;
  userId: (req: Request) => Promise<string | null>;
  concepts: () => Promise<Set<string>>;
  lang: (userId: string) => Promise<SupportLang>;
  safetyId: (userId: string) => Promise<string>;
  security: (userId: string, event: string, meta: Record<string, unknown>) => Promise<void>;
  /** Alimenta la capa común de errores (solo concepto y fragmento corto). */
  recordError: (userId: string, err: ExpressionEvaluation['errors'][number]) => Promise<void>;
  /** XP fijo e idempotente (RPC de servidor). Opcional: sin la migración aplicada simplemente no hay XP. */
  award?: (userId: string, attemptId: string, unrelated: boolean) => Promise<{ xp: number; new_achievements: unknown[] } | null>;
  /** Traduce un GatewayError a respuesta HTTP (con retry_after). */
  gatewayFail: (e: unknown, message?: string) => Response;
}

/** Factor sobre max_words por encima del cual se rechaza el texto antes de gastar crédito (el cliente ya lo limita). */
export const MAX_WORDS_FACTOR = 1.2;

export async function handleExpression(req: Request, env: HandlerEnv): Promise<Response> {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const userId = await env.userId(req);
  if (!userId) return fail('unauthorized');

  let body: unknown;
  try { body = await req.json(); } catch { return fail('invalid_params'); }
  const parsed = parseExpressionRequest(body);
  if (!parsed) return fail('invalid_params');

  const activity = env.facts[parsed.activityId];
  if (!activity) return fail('not_found');
  if (activity.kind === 'image' && !activity.scene_description) return fail('not_found', 'La imagen de esta actividad aún no está verificada');

  const words = countWordsServer(parsed.text);
  if (words > activity.max_words * MAX_WORDS_FACTOR) return fail('invalid_params', 'Texto demasiado largo');

  if (looksLikeInjection(parsed.text)) await env.security(userId, 'prompt_injection_suspected', { source: 'expression' });

  const [lang, concepts, safetyId] = await Promise.all([env.lang(userId), env.concepts(), env.safetyId(userId)]);
  const labels = activity.observable.map((o) => o.label_fr);

  let value: ExpressionEvaluation;
  try {
    ({ value } = await runJson(env.gateway,
      { userId, feature: 'evaluate_writing', requestId: requestId('expr', parsed.attemptId), inputSize: parsed.text.length },
      {
        instructions: expressionInstructions(activity.level, lang, activity.kind),
        input: buildExpressionInput(activity, parsed.text, parsed.modality, parsed.helpsUsed, words),
        schemaName: 'expression_evaluation', schema: expressionSchema([...concepts], labels), safetyId,
      },
      (d) => validateExpressionEvaluation(d, { concepts, text: parsed.text, observable: labels })));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) return env.gatewayFail(e, 'Ya estamos evaluando este texto');
    return env.gatewayFail(e, 'No se pudo evaluar el texto');
  }

  for (const err of value.errors.filter((x) => x.concept && x.severity === 'error').slice(0, 8)) await env.recordError(userId, err);
  // El XP NO depende de lo que diga la IA (valor fijo del servidor); un fallo aquí nunca estropea la evaluación
  let reward: { xp: number; new_achievements: unknown[] } | null = null;
  try { reward = (await env.award?.(userId, parsed.attemptId, value.unrelated)) ?? null; } catch { reward = null; }
  return reply(200, { evaluation: value, activity_id: parsed.activityId, attempt_id: parsed.attemptId, xp: reward?.xp ?? 0, new_achievements: reward?.new_achievements ?? [] });
}

export { cors };
