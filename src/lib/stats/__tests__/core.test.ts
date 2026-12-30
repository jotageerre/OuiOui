import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyProgress, settleSession, type SettleInput } from '../../cartes/select.ts';
import type { Attempt } from '../../expression/store.ts';
import { ACHIEVEMENTS, buildStats, longestRun, type StatsInput } from '../core.ts';

const NOW = new Date(2026, 5, 10, 12, 0).getTime();
const DAY = 86_400_000;
const setup = { level: 'B1' as const, mode: 'text' as const };
const session = (id: string, at: number, cards: SettleInput['cards'], completed = true): SettleInput => {
  const ids = Object.keys(cards);
  const passed = ids.filter((k) => cards[k].passed).length;
  return { sessionId: id, now: at, setup, completed, total: ids.length, passed, attempts: ids.length + 2, firstTryCorrect: passed - 1, seconds: 120, cards };
};
const attempt = (id: string, activityId: string, at: number, words: number, errors: Attempt['result']['errors'] = []): Attempt => ({
  id, activityId, at, modality: 'text', helpsUsed: false, words, text: 't',
  result: { criteria: { adequacy: 20, grammar: 15, vocabulary: 12, coherence: 14, instructions: 8 }, total: 69, level_feedback: '', strengths: [], errors, corrected_text: 'x', improved_version: 'y', alternative_vocabulary: [], connectors: [], missing_elements: [], grammar_tips: [], related_exercises: [], unrelated: false },
});
const input = (over: Partial<StatsInput> = {}): StatsInput => ({
  cartes: emptyProgress(), attempts: [], reading: {}, now: NOW,
  conceptOf: (id) => (id.startsWith('gr') ? 'imparfait.formation' : null), kindOf: (id) => (id.startsWith('img') ? 'image' : id.startsWith('op') ? 'opinion' : null), ...over,
});

test('sin datos: todo a cero, sin precisión inventada y ningún logro desbloqueado', () => {
  const s = buildStats(input());
  assert.equal(s.accuracy, null);
  assert.equal(s.cardsMastered, 0);
  assert.equal(s.achievements.every((a) => !a.unlocked), true);
  assert.equal(s.achievements.length, ACHIEVEMENTS.length);
});

test('precisión, tiempo y sesiones salen de las sesiones guardadas', () => {
  let p = emptyProgress();
  p = settleSession(p, session('a', NOW, { 'tr-001': { passed: true, failures: 0 }, 'tr-002': { passed: true, failures: 1 } })).progress;
  const s = buildStats(input({ cartes: p }));
  assert.equal(s.sessions, 1);
  assert.equal(s.completedSessions, 1);
  assert.equal(s.studySeconds, 120);
  assert.equal(s.accuracy, Math.round((2 / 4) * 100));
  assert.equal(s.distinctCardsPassed, 2);
});

test('REPETIR lo mismo no da recompensas: «100 tarjetas» cuenta tarjetas DISTINTAS', () => {
  let p = emptyProgress();
  for (let k = 0; k < 300; k++) p = settleSession(p, session(`s${k}`, NOW - k * 1000, { 'tr-001': { passed: true, failures: 0 } })).progress;
  const s = buildStats(input({ cartes: p }));
  assert.equal(s.distinctCardsPassed, 1);
  assert.equal(s.totalPassesAllTime, 300);
  assert.equal(s.achievements.find((a) => a.id === 'cards_100')!.unlocked, false);
  assert.equal(s.cardsMastered, 1);
});

test('logro «100 tarjetas» con 100 tarjetas distintas; «primer mazo» solo con una sesión COMPLETADA', () => {
  const cards = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`c${i}`, { passed: true, failures: 0 }]));
  let p = settleSession(emptyProgress(), session('x', NOW, cards, false)).progress;
  let s = buildStats(input({ cartes: p }));
  assert.equal(s.achievements.find((a) => a.id === 'cards_100')!.unlocked, true);
  assert.equal(s.achievements.find((a) => a.id === 'first_deck')!.unlocked, false, 'terminar antes no es completar');
  p = settleSession(p, session('y', NOW, { c1: { passed: true, failures: 0 } }, true)).progress;
  s = buildStats(input({ cartes: p }));
  assert.equal(s.achievements.find((a) => a.id === 'first_deck')!.unlocked, true);
});

test('verbos practicados = verbos distintos con alguna tarjeta de verbo superada', () => {
  const cards = { 'vb:parler:present:0': { passed: true, failures: 0 }, 'vb:parler:imparfait:1': { passed: true, failures: 0 }, 'vb:finir:present:0': { passed: true, failures: 0 }, 'vb:aller:present:0': { passed: false, failures: 2 } };
  const p = settleSession(emptyProgress(), session('v', NOW, cards)).progress;
  assert.equal(buildStats(input({ cartes: p })).verbsPracticed, 2);
});

test('expresión: actividades distintas, tipo (imagen/opinión), primera descripción > 100 palabras y evolución', () => {
  const at = [attempt('1', 'op-b1-reseaux', NOW - 3 * DAY, 80), attempt('2', 'op-b1-reseaux', NOW - 2 * DAY, 120), attempt('3', 'img-a2-cafe', NOW - DAY, 40)];
  const s = buildStats(input({ attempts: at }));
  assert.equal(s.expressionAnswers, 2, 'dos intentos de la misma actividad cuentan una vez');
  assert.equal(s.opinionAnswers, 1);
  assert.equal(s.imageDescriptions, 1);
  assert.equal(s.longestWords, 120);
  assert.equal(s.achievements.find((a) => a.id === 'first_100_words')!.unlocked, true);
  assert.equal(s.writingTrend.length, 3);
  assert.ok(s.writingTrend[0].at < s.writingTrend[2].at);
});

test('gramática a reforzar: conceptos de tarjetas falladas y de errores reales del texto; sin conceptos desconocidos', () => {
  const p = settleSession(emptyProgress(), session('w', NOW, { 'gr-001': { passed: false, failures: 3 }, 'tr-001': { passed: false, failures: 5 } })).progress;
  const errors = [{ original: 'a', correction: 'b', explanation: 'c', concept: 'accord.sujet_verbe', error_type: 'agreement', severity: 'error' as const }, { original: 'd', correction: 'e', explanation: 'f', concept: 'estilo', error_type: 'other', severity: 'style' as const }];
  const s = buildStats(input({ cartes: p, attempts: [attempt('a', 'op-b1-reseaux', NOW, 70, errors)] }));
  assert.deepEqual(s.weakConcepts, [{ concept: 'imparfait.formation', count: 3 }, { concept: 'accord.sujet_verbe', count: 1 }]);
});

test('constancia: racha más larga de días consecutivos y actividad de la semana', () => {
  assert.equal(longestRun(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-05']), 3);
  assert.equal(longestRun(['2026-06-01', '2026-06-01']), 1);
  assert.equal(longestRun([]), 0);
  assert.equal(longestRun(['2026-02-28', '2026-03-01']), 2, 'cruza el fin de mes');
  let p = emptyProgress();
  for (let k = 0; k < 7; k++) p = settleSession(p, session(`d${k}`, NOW - k * DAY, { [`z${k}`]: { passed: true, failures: 0 } })).progress;
  const s = buildStats(input({ cartes: p }));
  assert.equal(s.weekActiveDays, 7);
  assert.equal(s.achievements.find((a) => a.id === 'week_streak')!.unlocked, true);
  const old = settleSession(emptyProgress(), session('old', NOW - 30 * DAY, { q: { passed: true, failures: 0 } })).progress;
  assert.equal(buildStats(input({ cartes: old })).weekActiveDays, 0);
});

test('los logros son idempotentes: calcular dos veces con los mismos datos da lo mismo', () => {
  const p = settleSession(emptyProgress(), session('i', NOW, { a: { passed: true, failures: 0 } })).progress;
  assert.deepEqual(buildStats(input({ cartes: p })), buildStats(input({ cartes: p })));
});
