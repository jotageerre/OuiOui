import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addStudy, dayKeyLocal, emptyDay, forToday, goalProgress, isStudyRoute, type DailyRecord, type GoalInput } from '../daily-goal-core.ts';
import { defaultPrefs, planReminders, sanitizePrefs } from '../notifications/plan.ts';

const NOW = new Date(2026, 5, 10, 9, 0);
const base = (over: Partial<GoalInput> = {}): GoalInput => ({ kind: 'minutes', goalMinutes: 10, goalActivities: 2, daily: emptyDay(NOW), xpToday: null, xpGoal: null, ...over });

test('objetivo de TIEMPO: solo cuenta minutos; el XP no lo cumple', () => {
  const daily: DailyRecord = { day: dayKeyLocal(NOW), seconds: 9 * 60 + 59, activities: 0 };
  assert.equal(goalProgress(base({ daily, xpToday: 500, xpGoal: 50 })).reached, false, 'mucho XP no cumple un objetivo de minutos');
  assert.equal(goalProgress(base({ daily: addStudy(daily, NOW, 1) })).reached, true);
  assert.deepEqual(goalProgress(base({ daily })), { reached: false, done: 9, target: 10 });
});

test('objetivo de XP: solo cuenta XP; el tiempo no lo cumple; sin dato → desconocido, nunca «cumplido»', () => {
  const daily = addStudy(null, NOW, 3 * 3600, 20);
  assert.equal(goalProgress(base({ kind: 'xp', daily, xpToday: 10, xpGoal: 50 })).reached, false);
  assert.equal(goalProgress(base({ kind: 'xp', xpToday: 50, xpGoal: 50 })).reached, true);
  assert.equal(goalProgress(base({ kind: 'xp' })).reached, null);
  assert.equal(goalProgress(base({ kind: 'xp', xpToday: 5, xpGoal: 0 })).reached, null);
});

test('objetivo de ACTIVIDADES: solo cuenta actividades terminadas', () => {
  assert.equal(goalProgress(base({ kind: 'activities', daily: addStudy(null, NOW, 7200, 1) })).reached, false);
  assert.equal(goalProgress(base({ kind: 'activities', daily: addStudy(null, NOW, 0, 2) })).reached, true);
});

test('nuevo día = contadores a cero (también si el registro es de ayer); no se acumula entre días', () => {
  const yesterday: DailyRecord = { day: dayKeyLocal(new Date(2026, 5, 9, 23, 0)), seconds: 3600, activities: 5 };
  assert.deepEqual(forToday(yesterday, NOW), emptyDay(NOW));
  assert.equal(addStudy(yesterday, NOW, 30).seconds, 30);
  assert.equal(addStudy(null, NOW, -50).seconds, 0, 'nunca resta');
  assert.ok(addStudy(null, NOW, 10 ** 9).seconds <= 24 * 3600, 'tope de un día');
});

test('qué pantallas cuentan como estudio', () => {
  assert.equal(isStudyRoute(['(app)', 'cartes']), true);
  assert.equal(isStudyRoute(['(app)', 'conjugator', 'practice']), true);
  assert.equal(isStudyRoute(['(app)', '(tabs)', 'profile']), false);
  assert.equal(isStudyRoute(['(app)', 'reminders']), false);
  assert.equal(isStudyRoute(['(auth)', 'login']), false);
  assert.equal(isStudyRoute([]), false);
});

test('recordatorios: con objetivo de minutos cumplido hoy NO hay recordatorio hoy; con XP alto pero minutos sin cumplir SÍ', () => {
  const prefs = { ...defaultPrefs(), enabled: true, time: { hour: 19, minute: 0 }, goalKind: 'minutes' as const };
  const snap = (goalReached: boolean | null) => ({ goalReached, streak: null, pendingVocab: null, pendingErrors: null, unfinishedActivity: null });
  const today = (g: boolean | null) => planReminders(prefs, snap(g), NOW).filter((p) => p.at.getDate() === NOW.getDate()).length;
  assert.equal(today(true), 0);
  assert.equal(today(false), 1);
  assert.equal(today(null), 1, 'estado desconocido: se recuerda');
  // lo que decide goalReached es el TIPO elegido
  const d = addStudy(null, NOW, 2 * 60);
  const reachedByXp = goalProgress({ kind: 'xp', goalMinutes: 10, goalActivities: 1, daily: d, xpToday: 99, xpGoal: 50 }).reached;
  const reachedByMin = goalProgress({ kind: 'minutes', goalMinutes: 10, goalActivities: 1, daily: d, xpToday: 99, xpGoal: 50 }).reached;
  assert.equal(today(reachedByXp), 0);
  assert.equal(today(reachedByMin), 1);
});

test('preferencias: tipo de objetivo y actividades se validan', () => {
  assert.equal(sanitizePrefs({ goalKind: 'xp' }).goalKind, 'xp');
  assert.equal(sanitizePrefs({ goalKind: 'otro' }).goalKind, 'minutes');
  assert.equal(sanitizePrefs({ goalActivities: 3 }).goalActivities, 3);
  assert.equal(sanitizePrefs({ goalActivities: 7 }).goalActivities, 1);
  assert.equal(sanitizePrefs(null).goalKind, 'minutes');
});
