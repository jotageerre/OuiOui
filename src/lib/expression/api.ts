// Cliente de la Edge Function `evaluate-expression` (vía invokeAi: sesión, créditos, errores y reintentos del proyecto).
// La app NUNCA habla con el proveedor de IA ni conoce su clave.
import { invokeAi } from '../ai';
import { parseResult, type ExpressionResult } from './core';

export class InvalidEvaluation extends Error {
  constructor() { super('invalid_evaluation'); this.name = 'InvalidEvaluation'; }
}

export async function evaluateExpression(input: {
  activityId: string; attemptId: string; text: string; modality: 'text' | 'dictation' | 'mixed'; helpsUsed: boolean;
}): Promise<{ result: ExpressionResult; xp: number }> {
  const data = await invokeAi<{ evaluation: unknown; xp?: number }>('evaluate-expression', {
    activity_id: input.activityId, attempt_id: input.attemptId, text: input.text, modality: input.modality, helps_used: input.helpsUsed,
  });
  const parsed = parseResult(data?.evaluation);
  if (!parsed) throw new InvalidEvaluation(); // respuesta malformada: nunca llega a la pantalla
  // El XP lo concede el servidor (valor fijo); aquí solo se muestra y se acota por seguridad
  return { result: parsed, xp: Math.max(0, Math.min(50, Math.trunc(Number(data?.xp) || 0))) };
}
