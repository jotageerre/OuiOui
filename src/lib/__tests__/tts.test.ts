import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasFrenchVoice, voiceStatus } from '../tts-core.ts';

test('reconoce voces francesas en sus variantes y no confunde otros idiomas', () => {
  assert.equal(hasFrenchVoice([{ language: 'fr-FR' }]), true);
  assert.equal(hasFrenchVoice([{ language: 'fr_CA' }]), true);
  assert.equal(hasFrenchVoice([{ language: 'fr' }]), true);
  assert.equal(hasFrenchVoice([{ language: 'es-ES' }, { language: 'en-US' }]), false);
  assert.equal(hasFrenchVoice([{ language: 'fil-PH' }, { language: 'frr' }]), false);
  assert.equal(hasFrenchVoice([{}, { language: null }]), false);
});

test('estado de la voz: disponible, falta, o desconocido (lista vacía/no accesible → no se concluye que falte)', () => {
  assert.equal(voiceStatus([{ language: 'fr-FR' }, { language: 'en-US' }]), 'available');
  assert.equal(voiceStatus([{ language: 'es-ES' }]), 'missing');
  assert.equal(voiceStatus([]), 'unknown');
  assert.equal(voiceStatus(null), 'unknown');
});
