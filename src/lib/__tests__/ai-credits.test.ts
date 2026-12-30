// Contador de usos de IA: validación de la respuesta del servidor, qué se muestra en cada caso y hora de renovación.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creditsStale, creditsView, parseAiCredits, renewalInfo } from '../ai-credits-core.ts';
import { t } from '../../i18n/core.ts';

const RAW = { enabled: true, daily_limit: 5, free_used: 2, free_remaining: 3, extra_remaining: 0, total_remaining: 3,
  resets_at: '2026-10-30T23:00:00+00:00', ads_enabled: false };

test('C1 · respuesta del servidor → saldo; datos corruptos → null (no se inventa un contador)', () => {
  const c = parseAiCredits(RAW)!;
  assert.deepEqual([c.dailyLimit, c.freeRemaining, c.extraRemaining, c.totalRemaining, c.enabled, c.adsEnabled], [5, 3, 0, 3, true, false]);
  assert.equal(parseAiCredits(null), null);
  assert.equal(parseAiCredits({ ...RAW, free_remaining: -1 }), null);
  assert.equal(parseAiCredits({ ...RAW, daily_limit: '5' }), null);
  assert.equal(parseAiCredits({ ...RAW, resets_at: 'mañana' }), null);
});

test('C2 · qué se muestra: nada, «3/5» o «has utilizado tus 5 usos»', () => {
  assert.deepEqual(creditsView(null), { kind: 'hidden' });
  assert.deepEqual(creditsView(parseAiCredits({ ...RAW, enabled: false })), { kind: 'hidden' }, 'cupo no activo en el servidor');
  assert.deepEqual(creditsView(parseAiCredits(RAW)), { kind: 'available', left: 3, limit: 5, extra: 0 });
  assert.deepEqual(creditsView(parseAiCredits({ ...RAW, free_used: 5, free_remaining: 0, total_remaining: 0 })), { kind: 'empty', limit: 5 });
  // con extra se sigue pudiendo usar la IA aunque los gratuitos estén a 0
  assert.deepEqual(creditsView(parseAiCredits({ ...RAW, free_used: 5, free_remaining: 0, extra_remaining: 2, total_remaining: 2 })),
    { kind: 'available', left: 0, limit: 5, extra: 2 });
});

test('C3 · textos ES/EN exactos', () => {
  assert.equal(t('errors.ai.credits.label', { left: 3, limit: 5 }), 'Usos gratuitos de IA hoy: 3/5');
  assert.equal(t('errors.ai.credits.empty', { limit: 5 }), 'Has utilizado tus 5 usos gratuitos de hoy.');
  assert.equal(t('errors.ai.credits.watchAd'), 'Ver anuncio para conseguir +1 uso de IA');
  assert.equal(t('errors.ai.credits.extra', { count: 1 }), '+1 uso extra');
  assert.equal(t('errors.ai.credits.renewsTomorrow', { time: '01:00' }), 'Se renuevan mañana a las 01:00.');
});

test('C4 · hora de renovación en la hora local del dispositivo; hoy o mañana', () => {
  const now = new Date(2026, 9, 30, 20, 15);              // 30-oct 20:15 local
  const tonight = new Date(2026, 9, 30, 23, 30).toISOString();
  const tomorrow = new Date(2026, 9, 31, 1, 0).toISOString();
  assert.deepEqual(renewalInfo(tonight, now), { day: 'today', time: '23:30' });
  assert.deepEqual(renewalInfo(tomorrow, now), { day: 'tomorrow', time: '01:00' });
});

test('C5 · se vuelve a pedir el saldo si es viejo o ya pasó la hora de renovación', () => {
  const c = parseAiCredits(RAW)!;
  const reset = Date.parse(RAW.resets_at);
  assert.equal(creditsStale(null, 0, 1), true);
  assert.equal(creditsStale(c, 1_000, 30_000), false);
  assert.equal(creditsStale(c, 1_000, 70_000), true);
  assert.equal(creditsStale(c, reset - 1_000, reset + 1), true, 'cruzó la renovación: el servidor ya reinició el cupo');
});
