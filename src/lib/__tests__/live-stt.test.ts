// Transcripción en vivo experimental: el flag, la ausencia del módulo (Expo Go) y el texto provisional.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinTranscript, liveSttFlag, liveSttState, provisionalWords } from '../live-stt-core.ts';

test('el flag solo se activa con 1 / true (apagado por defecto)', () => {
  assert.equal(liveSttFlag(undefined), false);
  assert.equal(liveSttFlag(''), false);
  assert.equal(liveSttFlag('0'), false);
  assert.equal(liveSttFlag('1'), true);
  assert.equal(liveSttFlag('TRUE'), true);
});

test('Expo Go (sin módulo nativo) se queda igual aunque el flag esté encendido', () => {
  assert.equal(liveSttState(false, true), 'off');
  assert.equal(liveSttState(true, false), 'unavailable');
  assert.equal(liveSttState(true, true), 'on');
});

test('texto provisional: fragmentos cerrados + el que está en curso, con el mismo recuento de palabras', () => {
  assert.equal(joinTranscript(['Bonjour,', 'je cherche'], ' un appartement'), 'Bonjour, je cherche un appartement');
  assert.equal(joinTranscript([], ''), '');
  assert.equal(provisionalWords('Bonjour, je cherche un appartement'), 5);
  assert.equal(provisionalWords(''), 0);
});
