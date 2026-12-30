// Tests 42–44 · previsión de consumo (100 / 500 / 1000 usuarios; LOW / NORMAL / HEAVY)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fitsFreeTier, forecast, formatForecast } from '../ai-forecast-lib.mjs';

const baseline = JSON.parse(readFileSync(fileURLToPath(new URL('../ai-baseline.json', import.meta.url)), 'utf8'));

test('42 · 100 usuarios NORMAL: DAU, peticiones, tokens, audio y coste coherentes con el baseline', () => {
  const f = forecast(baseline, { users: 100, profile: 'normal' });
  assert.equal(f.dau, 35);
  // Écrire: 35 × 0,6 × (1687 + 811) tokens
  assert.ok(Math.abs(f.by_feature.evaluate_writing.tokens - 35 * 0.6 * 2498) < 1e-6);
  // Transcripción: sin tokens; audio = peticiones × 6,7 s; coste con el mínimo de 10 s
  assert.equal(f.by_feature.speech_transcription.tokens, 0);
  assert.ok(Math.abs(f.by_feature.speech_transcription.audio_seconds - 35 * 4 * 6.7) < 1e-6);
  assert.ok(Math.abs(f.by_feature.speech_transcription.cost - (35 * 4 * 10 / 3600) * 0.111) < 1e-9);
  assert.ok(f.cost_month > 0 && Math.abs(f.cost_month - f.cost_day * 30) < 1e-9);
  assert.match(formatForecast(f), /^ESTIMATE/);
});

test('43 · 500 usuarios: escala lineal y la daily-active de la línea de comandos manda', () => {
  const a = forecast(baseline, { users: 100, profile: 'normal', dailyActive: 0.35 });
  const b = forecast(baseline, { users: 500, profile: 'normal', dailyActive: 0.35 });
  assert.equal(b.dau, 175);
  assert.ok(Math.abs(b.tokens_day / a.tokens_day - 5) < 0.01);
  assert.ok(forecast(baseline, { users: 500, profile: 'normal', dailyActive: 0.1 }).dau === 50);
});

test('44 · 1000 usuarios: LOW < NORMAL < HEAVY y el plan gratuito no alcanza en NORMAL/HEAVY', () => {
  const [low, normal, heavy] = ['low', 'normal', 'heavy'].map((p) => forecast(baseline, { users: 1000, profile: p }));
  assert.ok(low.tokens_day < normal.tokens_day && normal.tokens_day < heavy.tokens_day);
  assert.ok(low.cost_day < normal.cost_day && normal.cost_day < heavy.cost_day);
  assert.equal(fitsFreeTier(normal).fits, false);
  assert.equal(fitsFreeTier(heavy).fits, false);
  assert.throws(() => forecast(baseline, { users: 10, profile: 'extreme' }));
});
