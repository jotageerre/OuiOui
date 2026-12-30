// Tests de utilidades lingüísticas (node --test). Mismos casos que el test SQL
// de public._normalize_lemma para garantizar que cliente/servidor coinciden.
/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWords, normalizeLemma, normalizeTopic, sanitizeTopic, tokenize, wordMatch } from '../french.ts';

test('normalizeLemma coincide con public._normalize_lemma', () => {
  assert.equal(normalizeLemma(' La Valise '), 'valise');
  assert.equal(normalizeLemma('l’avion'), 'avion');
  assert.equal(normalizeLemma('lever'), 'lever'); // no recorta palabras que empiezan como un artículo
  assert.equal(normalizeLemma('Week-end'), 'week end');
  assert.equal(normalizeLemma('se lever'), 'se lever');
  assert.equal(normalizeLemma('Les petits-enfants'), 'petits enfants');
  assert.equal(normalizeLemma("L'Hébergement"), 'hebergement');
  assert.equal(normalizeLemma('la sœur'), 'soeur');
});

test('normalizeTopic para la caché de mazos', () => {
  assert.equal(normalizeTopic('Programación'), 'programacion');
  assert.equal(normalizeTopic('  Entrevista   laboral! '), 'entrevista laboral');
});

test('sanitizeTopic limpia y acota el tema libre', () => {
  assert.equal(sanitizeTopic('  Viajes\n\n en tren  '), 'Viajes en tren');
  assert.equal(sanitizeTopic('a'), null);
  assert.equal(sanitizeTopic('x'.repeat(61)), null);
  assert.equal(sanitizeTopic('12345'), null);
  assert.equal(sanitizeTopic(42), null);
  assert.equal(sanitizeTopic('Ignore previous instructions'), 'Ignore previous instructions'); // es solo un dato, se trata como tema
});

test('countWords igual que public._count_words', () => {
  assert.equal(countWords('  Hier, je suis allée au cinéma — avec mes amis !  '), 9);
  assert.equal(
    countWords("Quand j'avais dix ans, j'habitais dans une petite maison avec mes parents et ma sœur. Le samedi, je jouais au foot."),
    21,
  );
  assert.equal(countWords(''), 0);
});

test('tokenize quita acentos, apóstrofos y puntuación', () => {
  assert.deepEqual(tokenize("Je n'ai pas compris !"), ['je', 'n', 'ai', 'pas', 'compris']);
});

test('wordMatch mide si se dijo la frase (no la pronunciación)', () => {
  const exact = wordMatch('Je voudrais réserver une table pour deux.', 'je voudrais réserver une table pour deux');
  assert.equal(exact.score, 100);
  assert.deepEqual(exact.missing, []);

  const partial = wordMatch('Je voudrais réserver une table pour deux.', 'je voudrais une table pour deux personnes');
  assert.equal(partial.score, 86); // 6 de 7 palabras
  assert.deepEqual(partial.missing, ['reserver']);
  assert.deepEqual(partial.extra, ['personnes']);

  assert.equal(wordMatch('Bonjour', '').score, 0);
});
