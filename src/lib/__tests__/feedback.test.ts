import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReportText, canSendFeedback, cleanComment, FEEDBACK_CATEGORIES, MAX_FEEDBACK_COMMENT, sanitizeMeta } from '../feedback-core.ts';

test('hay 9 categorías, las que pide la beta', () => {
  assert.deepEqual([...FEEDBACK_CATEGORIES], ['technical', 'translation', 'conjugation', 'grammar', 'image', 'audio', 'speech', 'ai_evaluation', 'suggestion']);
});

test('los metadatos de la ruta se sanean: nada raro llega al informe', () => {
  const m = sanitizeMeta({ screen: 'alaune/[id]', itemId: 'rd-a2-marche', level: 'B1', appVersion: '1.2.3', platform: 'android', osVersion: '14' });
  assert.deepEqual(m, { screen: 'alaune/[id]', itemId: 'rd-a2-marche', level: 'B1', appVersion: '1.2.3', platform: 'android', osVersion: '14' });
  const bad = sanitizeMeta({ screen: '<script>alert(1)</script>', itemId: 'a b', level: 'Z9', platform: 'windows', appVersion: 'x'.repeat(40) });
  assert.deepEqual(bad, { screen: null, itemId: null, level: null, platform: null, appVersion: null, osVersion: null });
});

test('el comentario pierde caracteres de control y se recorta', () => {
  assert.equal(cleanComment('a\u0000b\n\nc\t d'), 'a b c d');
  assert.equal(cleanComment('x'.repeat(2000)).length, MAX_FEEDBACK_COMMENT);
});

test('el informe de reserva solo contiene categoría, contexto técnico y el comentario', () => {
  const text = buildReportText('conjugation', 'Conjugación incorrecta', 'Falta «nous finissons»', sanitizeMeta({ screen: 'conjugator/index', itemId: 'finir', level: 'A2', appVersion: '1.0.0', platform: 'android', osVersion: '14' }));
  assert.match(text, /Conjugación incorrecta \(conjugation\)/);
  assert.match(text, /Actividad: finir/);
  assert.match(text, /Versión: 1\.0\.0 · android 14/);
  assert.ok(!/@|token|password/i.test(text));
});

test('se exige categoría; la sugerencia pide unas palabras', () => {
  assert.equal(canSendFeedback(null, 'hola hola'), false);
  assert.equal(canSendFeedback('technical', ''), true);
  assert.equal(canSendFeedback('suggestion', 'hey'), false);
  assert.equal(canSendFeedback('suggestion', 'más ejemplos, por favor'), true);
});
