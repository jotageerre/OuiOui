// App · errores del AI Gateway (A: límite de OuiOui ≠ B: proveedor ocupado), espera real, alternativa sin IA,
// aviso de usos restantes y analítica anónima de avisos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiErrorFamily, aiMessage, AI_UNAVAILABLE_NOW, mapAiError, mapHttpError, RETRYABLE, retryAfterFrom } from '../ai-errors.ts';
import { sanitizeEvent } from '../analytics-core.ts';
import { t } from '../../i18n/core.ts';

test('19 · cuota de OuiOui y 429 del proveedor son mensajes distintos', () => {
  assert.equal(mapHttpError(429, { error: 'ai_daily_limit' }), 'daily_limit');
  assert.equal(mapHttpError(503, { error: 'ai_provider_busy' }), 'busy');
  assert.equal(aiMessage('daily_limit'), t('errors.ai.daily_limit'));
  assert.equal(aiMessage('busy'), t('errors.ai.busy'));
  assert.notEqual(aiMessage('daily_limit'), aiMessage('busy'));
  assert.match(t('errors.ai.daily_limit'), /límite de esta función por hoy/);
  assert.match(t('errors.ai.busy'), /muy ocupada/);
});

test('18 · todos los códigos nuevos del servidor tienen mensaje y nunca dicen «Groq», TPM ni RPM', async () => {
  const map: Record<string, string> = {
    ai_user_rate_limit: 'user_rate_limit', ai_daily_limit: 'daily_limit', ai_credits_exhausted: 'credits_exhausted', ai_global_limit: 'global_limit', ai_disabled: 'disabled',
    ai_input_too_large: 'input_too_large', ai_in_progress: 'in_progress', ai_duplicate: 'in_progress', ai_provider_busy: 'busy',
    ai_provider_down: 'provider_down', ai_timeout: 'timeout',
  };
  for (const [server, client] of Object.entries(map)) {
    assert.equal(mapHttpError(400, { error: server }), client, server);
    const msg = aiMessage(mapHttpError(400, { error: server }) as never);
    assert.ok(msg && !/groq|tpm|rpm|token|xai|whisper|gpt/i.test(msg), `${server}: ${msg}`);
  }
  // por la respuesta de supabase-js (FunctionsHttpError con el cuerpo de OuiOui)
  const res = { status: 429, clone() { return this; }, text: async () => JSON.stringify({ error: 'ai_global_limit' }) };
  assert.equal(await mapAiError({ name: 'FunctionsHttpError', context: res }), 'global_limit');
});

test('Retry-After real: «Inténtalo de nuevo en N s» solo si el servidor lo indica', () => {
  assert.equal(retryAfterFrom({ error: 'ai_provider_busy', retry_after_s: 7 }), 7);
  assert.equal(retryAfterFrom({ error: 'ai_provider_busy' }), null);
  assert.equal(aiMessage('busy', 7), t('errors.ai.busyIn', { s: '7' }));
  assert.equal(aiMessage('busy', null), t('errors.ai.busy'));
  assert.equal(aiMessage('user_rate_limit', 30), t('errors.ai.userRateIn', { s: '30' }));
});

test('reintentar solo cuando tiene sentido; alternativa sin IA cuando no hay IA para esto ahora', () => {
  for (const c of ['busy', 'provider_down', 'timeout', 'in_progress'] as const) assert.ok(RETRYABLE.has(c), c);
  for (const c of ['daily_limit', 'global_limit', 'disabled', 'input_too_large'] as const) assert.ok(!RETRYABLE.has(c), c);
  for (const c of ['daily_limit', 'global_limit', 'disabled', 'provider_down', 'not_configured'] as const) assert.ok(AI_UNAVAILABLE_NOW.has(c), c);
  assert.equal(aiErrorFamily('daily_limit'), 'limit');
  assert.equal(aiErrorFamily('busy'), 'unavailable');
  assert.equal(aiErrorFamily('network'), null);
});

test('32 · sin usos de IA hoy es un límite de OuiOui (A), no un fallo del proveedor, y se ofrece la alternativa sin IA', () => {
  assert.equal(mapHttpError(429, { error: 'ai_credits_exhausted' }), 'credits_exhausted');
  assert.equal(aiErrorFamily('credits_exhausted'), 'limit');
  assert.ok(AI_UNAVAILABLE_NOW.has('credits_exhausted'));
  assert.ok(!RETRYABLE.has('credits_exhausted'), 'reintentar no sirve hasta la renovación');
  assert.notEqual(aiMessage('credits_exhausted'), aiMessage('daily_limit'));
  assert.match(aiMessage('credits_exhausted'), /usos gratuitos de IA de hoy/);
});

test('33 · analítica anónima: avisos de IA sin usuario, prompt ni transcripción', () => {
  const ok = sanitizeEvent('ai_limit_shown', { reason: 'daily_limit', fn: 'evaluate-writing' });
  assert.deepEqual(ok, { event: 'ai_limit_shown', props: { reason: 'daily_limit', fn: 'evaluate-writing' } });
  assert.equal(sanitizeEvent('ai_unavailable_shown', { reason: 'busy', transcript: 'Je voudrais' }), null);
  assert.equal(sanitizeEvent('ai_limit_shown', { reason: 'daily_limit', user_id: 'x' })?.props.user_id, undefined);
});
