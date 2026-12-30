// Validación de formularios (test 3) y lógica del micrófono (test 18)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notebookTextError, parseStudyMinutes } from '../forms.ts';
import { micDeniedView, voiceNoticeNeeded } from '../mic-core.ts';

test('minutos por semana a mano: 30–2100 enteros; lo demás no vale', () => {
  assert.equal(parseStudyMinutes('120'), 120);
  assert.equal(parseStudyMinutes(' 30 '), 30);
  assert.equal(parseStudyMinutes('2100'), 2100);
  for (const bad of ['', '29', '2101', '12.5', '-40', 'abc', '99999']) assert.equal(parseStudyMinutes(bad), null, bad);
});

test('frase del carnet: obligatoria y como mucho 500 caracteres', () => {
  assert.equal(notebookTextError('   '), 'required');
  assert.equal(notebookTextError('x'.repeat(501)), 'tooLong');
  assert.equal(notebookTextError('Je voudrais un café.'), null);
});

test('aviso de voz solo hasta aceptarlo; denegado ≠ cancelado', () => {
  assert.equal(voiceNoticeNeeded(null), true);
  assert.equal(voiceNoticeNeeded('1'), false);
  assert.equal(micDeniedView('denied'), true);
  assert.equal(micDeniedView('cancelled'), false);
  assert.equal(micDeniedView('granted'), false);
});
