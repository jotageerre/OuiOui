// Escucha progresiva: pista con huecos y pistas por tipo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableHints, gapTranscript } from '../listening.ts';
import { targetBand } from '../words.ts';

test('oculta una de cada dos palabras largas y deja la inicial', () => {
  const g = gapTranscript('Nous habitons à Paris depuis trois ans.');
  // palabras de 4+ letras: Nous, habitons, Paris, depuis, trois → se ocultan la 1.ª, 3.ª y 5.ª
  assert.equal(g, 'N___ habitons à P____ depuis t____ ans.');
});

test('conserva la puntuación y la elisión', () => {
  const g = gapTranscript("Il faut que l'équipe finisse avant midi.");
  assert.equal(g, "Il f___ que l'équipe f______ avant m___.");
  assert.equal(gapTranscript("J'aime l'école."), "J'a___ l'école.");
});

test('sin palabras largas oculta la más larga', () => {
  assert.equal(gapTranscript('Oui, il a un ami.'), 'O__, il a un ami.');
});

test('el dictado no ofrece la transcripción completa', () => {
  assert.deepEqual(availableHints('DICTATION'), ['gap']);
  assert.deepEqual(availableHints('LISTEN_MULTIPLE_CHOICE'), ['gap', 'transcript']);
  assert.deepEqual(availableHints('FILL_BLANK'), []);
});

test('banda del contador de Écrire', () => {
  const t = { min: 60, max: 80 };
  assert.equal(targetBand(10, t), 'below');
  assert.equal(targetBand(70, t), 'in');
  assert.equal(targetBand(88, t), 'slightly_above');
  assert.equal(targetBand(89, t), 'well_above');
  assert.equal(targetBand(5, null), 'none');
});

test('palabras útiles usadas en Parler (sin acentos ni mayúsculas)', async () => {
  const { usedHintWords } = await import('../words.ts');
  assert.deepEqual(usedHintWords("Je préfère l'été, parce que c'est agréable.", ['parce que', 'été', 'pourtant', 'Agréable']),
    ['parce que', 'été', 'Agréable']);
  assert.deepEqual(usedHintWords('', ['été']), []);
  assert.deepEqual(usedHintWords('il a été', ['te']), [], 'solo palabras enteras');
});
