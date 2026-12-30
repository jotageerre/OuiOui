// Tests de la lógica de repaso: npm test
/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTyped, countWords, formatInterval, scoreBand, scoreTitle, withoutArticle } from '../srs.ts';

const now = new Date('2026-10-03T10:00:00Z');
const plus = (minutes: number) => new Date(now.getTime() + minutes * 60000).toISOString();

test('formatInterval: etiquetas bajo los botones', () => {
  assert.equal(formatInterval(plus(1), now), '1 min');
  assert.equal(formatInterval(plus(6), now), '6 min');
  assert.equal(formatInterval(plus(10), now), '10 min');
  assert.equal(formatInterval(plus(180), now), '3 h');
  assert.equal(formatInterval(plus(1440), now), '1 día');
  assert.equal(formatInterval(plus(1440 * 8), now), '8 días');
  assert.equal(formatInterval(plus(1440 * 45), now), '1 mes');
  assert.equal(formatInterval(plus(1440 * 400), now), '1,1 años');
  assert.equal(formatInterval(plus(-5), now), '1 min'); // nunca negativo
});

test('checkTyped: artículo opcional, acentos con aviso', () => {
  assert.equal(checkTyped('valise', 'la valise'), 'correct');
  assert.equal(checkTyped('La Valise', 'la valise'), 'correct');
  assert.equal(checkTyped("l'hébergement", "l'hébergement"), 'correct');
  assert.equal(checkTyped('hébergement', "l'hébergement"), 'correct');
  assert.equal(checkTyped('l’hébergement', "l'hébergement"), 'correct');
  assert.equal(checkTyped('hebergement', "l'hébergement"), 'accent');
  assert.equal(checkTyped('naitre', 'naître'), 'accent');
  assert.equal(checkTyped('valises', 'la valise'), 'wrong');
  assert.equal(checkTyped('', 'la valise'), 'wrong');
  assert.equal(checkTyped('se lever', 'se lever'), 'correct');
});

test('withoutArticle para el hueco del ejemplo', () => {
  assert.equal(withoutArticle('la valise'), 'valise');
  assert.equal(withoutArticle("l'embarquement"), 'embarquement');
  assert.equal(withoutArticle('rater'), 'rater');
});

test('scoreBand y títulos de Écrire', () => {
  assert.equal(scoreBand(90), 'great');
  assert.equal(scoreBand(78), 'good');
  assert.equal(scoreTitle(78), 'Très bien !');
  assert.equal(scoreBand(10), 'low');
});

test('countWords igual que el servidor', () => {
  assert.equal(countWords('  Hier, je suis allée au cinéma — avec mes amis !  '), 9);
  assert.equal(countWords(''), 0);
});
