// Estadísticas anónimas: nunca salen datos sensibles ni contenido del alumno.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorEventProps, routePattern, sanitizeEvent, scrubText, wordBand } from '../analytics-core.ts';

test('14 · un evento con campos sensibles se rechaza entero', () => {
  for (const key of ['email', 'password', 'access_token', 'refresh_token', 'full_transcript', 'full_writing_text', 'transcript', 'answer', 'username']) {
    assert.equal(sanitizeEvent('writing_submitted', { [key]: 'x', delf: true }), null, key);
  }
});

test('eventos desconocidos y propiedades fuera del esquema no se envían', () => {
  assert.equal(sanitizeEvent('evento_inventado', {}), null);
  const e = sanitizeEvent('lesson_completed', { kind: 'path', total: 8.4, correct: 6, extra: 'algo', nested: { a: 1 } });
  assert.deepEqual(e, { event: 'lesson_completed', props: { kind: 'path', total: 8, correct: 6 } });
  assert.deepEqual(sanitizeEvent('delf_started', { level: 'B1 con espacios', mode: 'mock' })?.props, { mode: 'mock' }, 'un id con espacios no pasa');
  assert.deepEqual(sanitizeEvent('lesson_completed', { total: Number.NaN, correct: Infinity })?.props, {}, 'sin NaN ni infinito');
});

test('el texto libre (mensaje de error) se limpia de emails, tokens, URLs y números largos', () => {
  const s = scrubText('Fallo para ana@example.com con eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc en https://x.y/?code=123 código 1234567 y clave abcdefghijklmnopqrstuvwxyz0123');
  assert.ok(!s.includes('@') && !s.includes('eyJ') && !s.includes('https') && !s.includes('1234567') && !s.includes('abcdefghijklmnopqrstuvwxyz'), s);
  assert.ok(scrubText('x'.repeat(300)).length <= 80);
  const p = errorEventProps(new TypeError('Cannot read properties of undefined (reading ana@example.com)'), '(app)/delf/[id]', false);
  assert.equal(p.name, 'TypeError');
  assert.ok(!p.message.includes('@'));
  assert.deepEqual(sanitizeEvent('app_error', p)?.props.route, '(app)/delf/[id]');
});

test('la ruta se envía como patrón, nunca con ids reales', () => {
  assert.equal(routePattern(['(app)', 'delf', '[id]']), '(app)/delf/[id]');
  assert.equal(routePattern([]), 'index');
  assert.equal(sanitizeEvent('screen_viewed', { route: '/delf/2b1c?token=abc' })?.props.route, undefined, 'una URL con query no pasa');
});

test('banda de palabras en lugar del texto', () => {
  assert.equal(wordBand(40, 60, 80), 'short');
  assert.equal(wordBand(70, 60, 80), 'in');
  assert.equal(wordBand(100, 60, 80), 'long');
});
