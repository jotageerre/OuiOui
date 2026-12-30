// Recuento de palabras (regla DELF) y objetivo orientativo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWords, targetStatus } from '../words.ts';

test('frases normales', () => {
  assert.equal(countWords('bonjour tout le monde'), 4);
  assert.equal(countWords('Bonjour !'), 1, 'la puntuación suelta no cuenta');
});

test('elisiones, guiones y apóstrofos tipográficos', () => {
  assert.equal(countWords("j'ai compris"), 2, "j'ai = 1 palabra");
  assert.equal(countWords('c’est-à-dire'), 1, 'c’est-à-dire = 1 palabra');
  assert.equal(countWords("Aujourd'hui, peut-être, l'école."), 3);
});

test('espacios múltiples, tabuladores y saltos de línea', () => {
  assert.equal(countWords('  je   suis\t\tlà  '), 3);
  assert.equal(countWords('Salut Marco !\n\n\nTu dois pratiquer.\n'), 5, 'líneas vacías no cuentan');
  assert.equal(countWords(''), 0);
  assert.equal(countWords('   \n  '), 0);
  assert.equal(countWords(null), 0);
});

test('cifras y puntuación', () => {
  assert.equal(countWords('En 2026 — 3 fois …'), 4);
  assert.equal(countWords('— … !'), 0);
});

test('objetivo orientativo', () => {
  const target = { min: 40, max: 60 };
  assert.equal(targetStatus(32, target), 'below');
  assert.equal(targetStatus(40, target), 'in');
  assert.equal(targetStatus(60, target), 'in');
  assert.equal(targetStatus(61, target), 'above');
  assert.equal(targetStatus(10, null), 'none');
});
