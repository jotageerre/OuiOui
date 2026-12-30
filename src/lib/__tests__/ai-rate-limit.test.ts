import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRate, createLimiter, RATE_RULES } from '../ai-rate-limit-core.ts';

test('la 4.ª evaluación de expresión en un minuto se bloquea y dice cuánto esperar', () => {
  let now = 0;
  const l = createLimiter(() => now);
  for (let i = 0; i < 3; i++) { assert.deepEqual(l.take('evaluate-expression'), { ok: true }); now += 5_000; }
  const d = l.take('evaluate-expression');
  assert.equal(d.ok, false);
  assert.equal(d.ok ? 0 : d.retryAfterS, 45); // la primera caduca a los 60 s; han pasado 15
  now = 60_000;
  assert.deepEqual(l.take('evaluate-expression'), { ok: true });
});

test('un intento bloqueado NO consume cupo (no se alarga el castigo)', () => {
  let now = 0;
  const l = createLimiter(() => now);
  for (let i = 0; i < 3; i++) l.take('evaluate-expression');
  for (let i = 0; i < 10; i++) l.take('evaluate-expression');
  now = 60_001;
  assert.deepEqual(l.take('evaluate-expression'), { ok: true });
});

test('límite por hora y funciones independientes', () => {
  let now = 0;
  const l = createLimiter(() => now);
  let ok = 0;
  for (let i = 0; i < 40; i++) { if (l.take('evaluate-expression').ok) ok++; now += 61_000; }
  assert.equal(ok, 30); // tope por hora
  assert.deepEqual(l.take('evaluate-writing'), { ok: true }); // otra función no se ve afectada
});

test('funciones sin regla propia usan la genérica (20/min)', () => {
  const l = createLimiter(() => 0);
  let ok = 0;
  for (let i = 0; i < 25; i++) if (l.take('generate-practice').ok) ok++;
  assert.equal(ok, 20);
  assert.ok(RATE_RULES.default.length >= 1);
});

test('checkRate con historial vacío siempre cabe', () => {
  assert.deepEqual(checkRate([], 1000, RATE_RULES['evaluate-expression']), { ok: true });
});
