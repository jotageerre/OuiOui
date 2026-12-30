// Mensajes de auth sin enumeración de usuarios y validación de formularios
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authErrorMessage, isRateLimited, resetSentMessage, retryAfterSeconds, validateEmail, validateNewPassword, validateUsername } from '../auth-errors.ts';

test('login: credenciales y email inexistente dan el mismo mensaje', () => {
  const wrongPass = authErrorMessage({ message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' }, 'login');
  const noUser = authErrorMessage({ message: 'Invalid login credentials', status: 400 }, 'login');
  assert.equal(wrongPass, noUser);
  assert.equal(wrongPass, 'Email o contraseña incorrectos.');
});

test('signup: «ya registrado» no se revela', () => {
  const m = authErrorMessage({ message: 'User already registered', status: 422, code: 'user_already_exists' }, 'signup');
  assert.doesNotMatch(m, /ya existe|registrado/i);
  assert.match(authErrorMessage({ code: 'weak_password', message: 'Password should be at least 6 characters' }, 'signup'), /débil/);
});

test('rate limit y red', () => {
  assert.match(authErrorMessage({ status: 429, message: 'For security purposes, you can only request this after 30 seconds.' }, 'reset'), /Demasiados intentos/);
  assert.match(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'Network request failed' }, 'login'), /conexión/);
  assert.match(resetSentMessage(), /Si existe una cuenta/);
});

test('validación de formularios', () => {
  assert.equal(validateEmail('ana@example.com'), null);
  assert.ok(validateEmail('ana@'));
  assert.ok(validateEmail(''));
  assert.equal(validateNewPassword('bonjour2026'), null);
  assert.ok(validateNewPassword('corta1'));
  assert.ok(validateNewPassword('soloLetrasLargas'));
  assert.equal(validateUsername('Ana María'), null);
  assert.ok(validateUsername('A'));
  assert.ok(validateUsername('<script>'));
  assert.ok(validateUsername('x'.repeat(25)));
});

// ------------------------------------------------------------------ 5 · límite de intentos con espera (readiness)

test('429 con segundos del servidor → «Prueba de nuevo en N s»; sin segundos → mensaje general', () => {
  const withSeconds = { status: 429, message: 'For security purposes, you can only request this after 37 seconds.' };
  assert.equal(retryAfterSeconds(withSeconds), 37);
  assert.ok(isRateLimited(withSeconds));
  assert.match(authErrorMessage(withSeconds, 'reset'), /37/);
  assert.equal(retryAfterSeconds({ status: 429, message: 'Too many requests' }), null);
  assert.ok(isRateLimited({ code: 'over_email_send_rate_limit' }));
  assert.ok(!/37|undefined|NaN/.test(authErrorMessage({ status: 429 }, 'login')));
  assert.ok(!isRateLimited({ status: 400, message: 'Invalid login credentials' }));
});
