import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARTES_BANK } from '../../../content/cartes-bank.ts';
import { emptyProgress, masteredCount, pickCards, seededShuffle, settleSession, type SessionSetup, type SettleInput } from '../select.ts';

const setup: SessionSetup = { level: 'B1', category: null, count: 10, mode: 'text', pools: ['new', 'learned', 'errors'] };

test('selección determinista con la misma semilla, sin duplicados y dentro del tamaño pedido', () => {
  const a = pickCards(CARTES_BANK, emptyProgress(), setup, 7);
  const b = pickCards(CARTES_BANK, emptyProgress(), setup, 7);
  assert.deepEqual(a.map((c) => c.id), b.map((c) => c.id));
  assert.ok(a.length <= 10 && a.length > 0);
  assert.equal(new Set(a.map((c) => c.id)).size, a.length);
  assert.notDeepEqual(seededShuffle([1, 2, 3, 4, 5, 6], 1), seededShuffle([1, 2, 3, 4, 5, 6], 2));
});

test('filtra por categoría y por nivel (completa con el nivel inferior si faltan)', () => {
  const t = pickCards(CARTES_BANK, emptyProgress(), { ...setup, category: 'connecteurs', count: 50 }, 1);
  assert.ok(t.every((c) => c.category === 'connecteurs'));
  assert.ok(t.every((c) => c.level === 'B1' || c.level === 'A2'));
});

test('solo vocabulario nuevo excluye lo ya visto; errores anteriores solo trae lo fallado', () => {
  const first = pickCards(CARTES_BANK, emptyProgress(), { ...setup, count: 10 }, 3);
  const settle: SettleInput = {
    sessionId: 's1', now: 1, setup, completed: true, total: 10, passed: 10, attempts: 12, firstTryCorrect: 8, seconds: 60,
    cards: Object.fromEntries(first.map((c, i) => [c.id, { passed: true, failures: i === 0 ? 1 : 0 }])),
  };
  const { progress } = settleSession(emptyProgress(), settle);
  const onlyNew = pickCards(CARTES_BANK, progress, { ...setup, count: 50, pools: ['new'] }, 3);
  assert.ok(onlyNew.every((c) => !first.some((f) => f.id === c.id)));
  // la 1.ª tarjeta falló pero se superó → no es un «error vigente»
  const errs = pickCards(CARTES_BANK, progress, { ...setup, count: 50, pools: ['errors'] }, 3);
  assert.equal(errs.length, 0);
});

test('una tarjeta abandonada con fallos queda como error vigente y sale primero', () => {
  const [a, b] = pickCards(CARTES_BANK, emptyProgress(), setup, 5);
  const { progress } = settleSession(emptyProgress(), {
    sessionId: 's2', now: 1, setup, completed: false, total: 2, passed: 1, attempts: 3, firstTryCorrect: 1, seconds: 10,
    cards: { [a.id]: { passed: true, failures: 0 }, [b.id]: { passed: false, failures: 2 } },
  });
  const errs = pickCards(CARTES_BANK, progress, { ...setup, count: 50, pools: ['errors'] }, 1);
  assert.deepEqual(errs.map((c) => c.id), [b.id]);
  const mixed = pickCards(CARTES_BANK, progress, { ...setup, count: 10, pools: ['new', 'errors'] }, 1);
  assert.equal(mixed[0].id, b.id);
});

test('settleSession es idempotente: la misma sesión no se cuenta dos veces', () => {
  const s: SettleInput = {
    sessionId: 'dup', now: 5, setup, completed: true, total: 1, passed: 1, attempts: 1, firstTryCorrect: 1, seconds: 3,
    cards: { 'tr-001': { passed: true, failures: 0 } },
  };
  const once = settleSession(emptyProgress(), s);
  assert.equal(once.counted, true);
  const twice = settleSession(once.progress, s);
  assert.equal(twice.counted, false);
  assert.equal(twice.progress.cards['tr-001'].passes, 1);
  assert.equal(twice.progress.sessions.length, 1);
});

test('dominadas: 3 superaciones sin fallo reciente', () => {
  let p = emptyProgress();
  for (let i = 0; i < 3; i++) {
    p = settleSession(p, {
      sessionId: `m${i}`, now: i, setup, completed: true, total: 1, passed: 1, attempts: 1, firstTryCorrect: 1, seconds: 1,
      cards: { 'tr-001': { passed: true, failures: 0 } },
    }).progress;
  }
  assert.equal(masteredCount(p), 1);
});
