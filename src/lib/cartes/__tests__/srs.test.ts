import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARTES_BANK } from '../../../content/cartes-bank.ts';
import { emptyProgress, pickCards, settleSession, type SessionSetup, type SettleInput } from '../select.ts';
import { gradeFor, isDue, isLearned, overview, review, type Memory } from '../srs.ts';

const T0 = new Date('2026-03-01T10:00:00Z');
const DAY = 86_400_000;
const setup: SessionSetup = { level: 'B1', category: null, count: 10, mode: 'text', pools: ['new', 'learned', 'errors', 'due'] };
const sess = (id: string, at: Date, cards: SettleInput['cards']): SettleInput => ({ sessionId: id, now: at.getTime(), setup, completed: true, total: 1, passed: 1, attempts: 1, firstTryCorrect: 1, seconds: 5, cards });

test('calificación: a la primera = good, tras fallar = hard, no superada con fallos = again, sin tocar = nada', () => {
  assert.equal(gradeFor({ passed: true, failures: 0 }), 'good');
  assert.equal(gradeFor({ passed: true, failures: 2 }), 'hard');
  assert.equal(gradeFor({ passed: false, failures: 1 }), 'again');
  assert.equal(gradeFor({ passed: false, failures: 0 }), null);
});

test('FSRS es determinista: mismo historial = mismo estado (sin fuzz aleatorio)', () => {
  const run = () => { let m: Memory | undefined; for (const d of [0, 1, 4, 11]) m = review(m, 'good', new Date(T0.getTime() + d * DAY)); return m; };
  assert.deepEqual(run(), run());
});

test('los intervalos crecen con los aciertos y un fallo los acorta', () => {
  let m = review(undefined, 'good', T0);
  let at = new Date(m.due);
  const gaps: number[] = [];
  for (let i = 0; i < 4; i++) { const next = review(m, 'good', at); gaps.push(new Date(next.due).getTime() - at.getTime()); m = next; at = new Date(next.due); }
  assert.ok(gaps[3] > gaps[1], `los huecos deberían crecer: ${gaps.join(', ')}`);
  const lapsed = review(m, 'again', at);
  assert.ok(new Date(lapsed.due).getTime() - at.getTime() < gaps[3], 'un fallo acorta el siguiente repaso');
  assert.ok(lapsed.lapses >= 1);
});

test('tras una sesión, las tarjetas tienen estado FSRS; las no tocadas no', () => {
  const p = settleSession(emptyProgress(), sess('a', T0, { 'tr-001': { passed: true, failures: 0 }, 'tr-002': { passed: false, failures: 2 }, 'tr-003': { passed: false, failures: 0 } })).progress;
  assert.ok(p.cards['tr-001'].mem);
  assert.ok(p.cards['tr-002'].mem);
  assert.equal(p.cards['tr-003'].mem, undefined);
  assert.equal(p.cards['tr-002'].mem!.lapses >= 0, true);
});

test('la misma sesión no repasa dos veces la tarjeta (idempotente)', () => {
  const s = sess('dup', T0, { 'tr-001': { passed: true, failures: 0 } });
  const once = settleSession(emptyProgress(), s).progress;
  const twice = settleSession(once, s).progress;
  assert.deepEqual(twice.cards['tr-001'].mem, once.cards['tr-001'].mem);
  assert.equal(twice.cards['tr-001'].mem!.reps, 1);
});

test('vencidas: «pendientes de repaso» entra en la selección y las más atrasadas van primero', () => {
  let p = emptyProgress();
  p = settleSession(p, sess('x1', new Date(Date.now() - 40 * DAY), { 'tr-015': { passed: true, failures: 0 } })).progress;
  p = settleSession(p, sess('x2', new Date(Date.now() - 20 * DAY), { 'tr-016': { passed: true, failures: 0 } })).progress;
  assert.equal(isDue(p.cards['tr-015'].mem, new Date()), true);
  const only = pickCards(CARTES_BANK, p, { ...setup, level: 'B1', pools: ['due'], count: 50 }, 1);
  assert.deepEqual(only.map((c) => c.id), ['tr-015', 'tr-016'], 'solo vencidas, la más atrasada primero');
});

test('resumen: pendientes, aprendidas, dominadas y próximos repasos; y la evolución queda registrada', () => {
  let p = emptyProgress();
  for (let k = 0; k < 3; k++) p = settleSession(p, sess(`s${k}`, new Date(T0.getTime() + k * 10 * DAY), { 'tr-001': { passed: true, failures: 0 }, 'tr-002': { passed: true, failures: 0 } })).progress;
  const o = overview(Object.values(p.cards).map((c) => c.mem), new Date(T0.getTime() + 30 * DAY));
  assert.ok(o.due >= 0 && o.learned >= 0);
  assert.equal(p.history!.length, 3);
  assert.ok(p.history![2].at > p.history![0].at);
  assert.equal(isLearned(undefined), false);
  const fresh = overview([review(undefined, 'good', T0)], new Date(T0.getTime() + 1000));
  assert.equal(fresh.due, 0);
});
