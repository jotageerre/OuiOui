// Soporte de C1 en las Edge Functions: niveles válidos, descriptor MCER, apertura de escena con respaldo y sin alterar A2–B2.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CEFR, writingInstructions, speakingInstructions } from '../pedagogy.ts';
import { LEVELS, pickOpener, type Level } from '../validation.ts';

test('C1 es un nivel válido y A2–B2 siguen siéndolo (en ese orden)', () => {
  assert.deepEqual(LEVELS, ['A2', 'B1', 'B2', 'C1']);
});

test('cada nivel tiene descriptor MCER y el de C1 no está vacío ni es "undefined"', () => {
  for (const l of LEVELS) {
    assert.ok(CEFR[l].startsWith(`${l} (MCER)`), `descriptor de ${l}`);
    assert.ok(CEFR[l].length > 60);
  }
});

test('las instrucciones de evaluación de C1 mencionan su nivel y nunca interpolan undefined', () => {
  for (const l of LEVELS) {
    const w = writingInstructions(l, 'es');
    const s = speakingInstructions(l, 'es');
    assert.ok(w.includes('C1 (MCER)') === (l === 'C1'), `escritura ${l}`);
    assert.ok(s.includes('C1 (MCER)') === (l === 'C1'), `habla ${l}`);
    assert.ok(!w.includes('undefined') && !s.includes('undefined'));
  }
});

test('pickOpener: usa el nivel pedido y, si falta, el más alto disponible por debajo (C1 → B2)', () => {
  const op: Partial<Record<Level, string>> = { A2: 'Bonjour !', B1: 'Salut, ça va ?', B2: 'Bonsoir, que puis-je pour vous ?' };
  assert.equal(pickOpener(op, 'A2'), 'Bonjour !');
  assert.equal(pickOpener(op, 'B1'), 'Salut, ça va ?');
  assert.equal(pickOpener(op, 'B2'), 'Bonsoir, que puis-je pour vous ?');
  assert.equal(pickOpener(op, 'C1'), 'Bonsoir, que puis-je pour vous ?');
  assert.equal(pickOpener({ C1: 'Mesdames, messieurs…', ...op }, 'C1'), 'Mesdames, messieurs…');
  assert.equal(pickOpener({}, 'C1'), undefined);
  assert.equal(pickOpener({ B2: 'x' }, 'A2'), undefined, 'un nivel inferior nunca recibe la apertura de uno superior');
});
