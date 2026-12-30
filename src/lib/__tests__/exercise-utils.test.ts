// Tests de las utilidades del motor de ejercicios: npm test
/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatTime, joinTokens, shuffle, shuffleOptions, splitBlank } from '../exercise-utils.ts';

// Generador pseudoaleatorio fijo para que los tests sean deterministas
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);

test('shuffleOptions conserva cada opción con su índice original', () => {
  const options = ['finis', 'finisses', 'finir', 'fini'];
  const shuffled = shuffleOptions(options, seeded(42));
  assert.equal(shuffled.length, options.length);
  for (const o of shuffled) assert.equal(options[o.index], o.label);
  assert.deepEqual(new Set(shuffled.map((o) => o.index)), new Set([0, 1, 2, 3]));
});

test('shuffle no modifica el array original', () => {
  const items = [1, 2, 3, 4, 5];
  const copy = shuffle(items, seeded(7));
  assert.deepEqual(items, [1, 2, 3, 4, 5]);
  assert.deepEqual([...copy].sort(), [1, 2, 3, 4, 5]);
});

test('splitBlank separa la frase por el hueco', () => {
  assert.deepEqual(splitBlank('Il faut que tu ___ le rapport.'), ['Il faut que tu ', ' le rapport.']);
  assert.equal(splitBlank('Sin hueco'), null);
});

test('joinTokens une las fichas respetando los apóstrofos', () => {
  assert.equal(joinTokens(['Je', 'ne', 'me', 'lève', 'pas']), 'Je ne me lève pas');
  assert.equal(joinTokens(["l'", 'avion', 'a', 'atterri']), "l'avion a atterri");
  assert.equal(joinTokens([]), '');
});

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65.7), '1:05');
  assert.equal(formatTime(-3), '0:00');
});
