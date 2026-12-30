// Mensajes de error para el usuario: sin conexión, códigos de negocio y errores técnicos
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyError, isNetworkError, loadErrorMessage, userMessage } from '../errors.ts';
import { t } from '../../i18n/core.ts';

test('sin conexión → «Necesitas conexión para…»', () => {
  assert.equal(userMessage(new TypeError('Network request failed'), 'saveReview'),
    'Necesitas conexión para guardar tu repaso. Comprueba internet e inténtalo de nuevo.');
  assert.ok(isNetworkError(new Error('TypeError: fetch failed')));
});

test('errores de negocio en español se muestran; los técnicos no', () => {
  assert.equal(userMessage(new Error('Este nodo todavía está bloqueado'), 'startSession'), 'Este nodo todavía está bloqueado.');
  assert.match(userMessage(new Error('RATE_LIMITED'), 'sendReport'), /demasiadas acciones/);
  const technical = userMessage(new Error('duplicate key value violates unique constraint "x"'), 'loadDeck');
  assert.equal(technical, 'No se pudo cargar el mazo. Inténtalo de nuevo en un momento.');
  assert.doesNotMatch(technical, /duplicate|constraint/);
});

test('en inglés: mismo error del servidor, mensaje en inglés', async () => {
  const { setInterfaceLanguageCore } = await import('../../i18n/core.ts');
  setInterfaceLanguageCore('en');
  assert.equal(userMessage(new TypeError('Network request failed'), 'saveReview'),
    'You need a connection to save your review. Check your internet and try again.');
  assert.equal(userMessage(new Error('Este nodo todavía está bloqueado'), 'startSession'), 'This step is still locked.');
  setInterfaceLanguageCore('es-ES');
});

// ------------------------------------------------------------------ readiness · tipo de fallo (tests 4 y 16)

test('clasifica sin conexión, tiempo agotado, límite, servidor y desconocido', () => {
  assert.equal(classifyError(new TypeError('Network request failed')), 'offline');
  assert.equal(classifyError(new Error('The operation timed out')), 'timeout');
  assert.equal(classifyError({ status: 429, message: 'x' }), 'rate_limited');
  assert.equal(classifyError(new Error('Too Many Requests')), 'rate_limited');
  assert.equal(classifyError({ status: 503, message: 'x' }), 'server');
  assert.equal(classifyError(new Error('upstream connect error 502 Bad Gateway')), 'server');
  assert.equal(classifyError(new Error('NO_HEARTS')), 'unknown');
});

test('al cargar: mensaje según el tipo, nunca el texto técnico', () => {
  assert.equal(loadErrorMessage(new TypeError('Failed to fetch')), t('errors.load.offline'));
  assert.equal(loadErrorMessage(new Error('500 Internal Server Error')), t('errors.load.server'));
  assert.ok(!loadErrorMessage(new Error('relation "x" does not exist at character 12')).includes('relation'));
});
