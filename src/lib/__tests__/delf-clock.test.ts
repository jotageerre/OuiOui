// Reloj del DELF: el tiempo restante sale del límite del SERVIDOR corrigiendo el desfase del móvil.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockOffset, formatClock, secondsLeft, speakingPhase } from '../delf-clock.ts';

const T0 = Date.parse('2026-10-09T10:00:00Z');

test('el desfase del móvil no cambia el tiempo restante', () => {
  // El móvil va 2 min adelantado: al recibir server_now = T0 su reloj marca T0 + 120 s
  const off = clockOffset('2026-10-09T10:00:00Z', T0 + 120_000);
  assert.equal(off, -120_000);
  assert.equal(secondsLeft('2026-10-09T10:45:00Z', off, T0 + 120_000), 45 * 60);
  assert.equal(secondsLeft('2026-10-09T10:45:00Z', 0, T0 + 120_000), 43 * 60, 'sin corregir saldría otro tiempo');
});

test('reabrir más tarde: el tiempo sigue corriendo y nunca es negativo', () => {
  assert.equal(secondsLeft('2026-10-09T10:45:00Z', 0, T0 + 30 * 60_000), 15 * 60);
  assert.equal(secondsLeft('2026-10-09T10:45:00Z', 0, T0 + 50 * 60_000), 0);
  assert.equal(secondsLeft(null, 0, T0), null, 'entrenamiento sin reloj');
  assert.equal(clockOffset(undefined), 0);
});

test('formato', () => {
  assert.equal(formatClock(75), '1:15');
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(45 * 60), '45:00');
});

test('fases de la Production orale', () => {
  const base = { prep_deadline: '2026-10-09T10:05:00Z', deadline: '2026-10-09T10:17:00Z', production_started_at: null, done: false };
  assert.equal(speakingPhase(base, 0, T0), 'prep');
  assert.equal(speakingPhase(base, 0, T0 + 6 * 60_000), 'production', 'la producción empieza sola');
  assert.equal(speakingPhase({ ...base, production_started_at: '2026-10-09T10:01:00Z' }, 0, T0 + 60_000), 'production');
  assert.equal(speakingPhase(base, 0, T0 + 18 * 60_000), 'over');
  assert.equal(speakingPhase({ ...base, deadline: null, prep_deadline: null }, 0, T0), 'open');
  assert.equal(speakingPhase({ ...base, done: true }, 0, T0), 'done');
});
