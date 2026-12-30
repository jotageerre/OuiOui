// Recuperación de contraseña: interpretación del enlace y validación (ES / EN).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setInterfaceLanguageCore } from '../../i18n/core.ts';
import { describeLink, isResetPasswordPath, isValidRecoveryRedirect, linkParams, parseRecoveryLink, passwordResetRequest, recoveryErrorKind, recoveryRedirect,
  recoveryRedirectFrom, validatePasswordPair } from '../recovery.ts';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

test('enlace implícito con tokens de recuperación (app instalada y Expo Go)', () => {
  for (const base of ['ouiouiapp://reset-password', 'exp://192.168.1.50:8081/--/reset-password']) {
    const r = parseRecoveryLink(`${base}#access_token=aaa.bbb&expires_in=3600&refresh_token=rrr&token_type=bearer&type=recovery`);
    assert.deepEqual(r, { kind: 'tokens', accessToken: 'aaa.bbb', refreshToken: 'rrr' });
  }
});

test('PKCE y token_hash', () => {
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password?code=abc-123'), { kind: 'code', code: 'abc-123' });
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password?token_hash=hhh&type=recovery'), { kind: 'token_hash', tokenHash: 'hhh' });
});

test('enlace caducado, ya usado o no válido → pantalla controlada', () => {
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'),
    { kind: 'expired' });
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password#error=server_error&error_description=Something'), { kind: 'invalid' });
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password'), { kind: 'invalid' }, 'sin parámetros');
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password#access_token=a&refresh_token=b&type=signup'), { kind: 'invalid' },
    'una sesión que no es de recuperación no abre el cambio de contraseña');
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password#access_token=a'), { kind: 'invalid' }, 'tokens incompletos');
  assert.deepEqual(parseRecoveryLink('ouiouiapp://reset-password#%E0%A4%A=x'), { kind: 'invalid' }, 'mal codificado: sin crash');
  assert.deepEqual(parseRecoveryLink(null), { kind: 'none' });
  assert.deepEqual(parseRecoveryLink('ouiouiapp://'), { kind: 'none' }, 'otra ruta: no es un enlace de recuperación');
});

test('linkParams: query y fragmento', () => {
  assert.deepEqual(linkParams('x://a?b=1&c=dos+palabras#d=4'), { b: '1', c: 'dos palabras', d: '4' });
});

test('errores de supabase-js al abrir la sesión', () => {
  assert.equal(recoveryErrorKind({ message: 'Invalid Refresh Token: Already Used' }), 'expired');
  assert.equal(recoveryErrorKind({ message: 'Token has expired or is invalid', code: 'otp_expired' }), 'expired');
  assert.equal(recoveryErrorKind({ name: 'AuthRetryableFetchError', message: 'Network request failed' }), 'network');
  assert.equal(recoveryErrorKind({ message: 'invalid JWT' }), 'invalid');
  assert.equal(recoveryErrorKind(null), 'invalid');
});

test('validación de la contraseña nueva en español', () => {
  setInterfaceLanguageCore('es-ES');
  assert.deepEqual(validatePasswordPair('', ''), { password: 'Escribe la contraseña nueva.', confirm: 'Repite la contraseña nueva.' });
  assert.equal(validatePasswordPair('abc1', 'abc1').password, 'Usa al menos 8 caracteres.');
  assert.equal(validatePasswordPair('nouveau2026', 'nouveau2025').confirm, 'Las contraseñas no coinciden.');
  assert.deepEqual(validatePasswordPair('nouveau2026', 'nouveau2026'), { password: null, confirm: null });
});

test('validación de la contraseña nueva en inglés', () => {
  setInterfaceLanguageCore('en');
  assert.equal(validatePasswordPair('', 'x').password, 'Enter the new password.');
  assert.equal(validatePasswordPair('short1', 'short1').password, 'Use at least 8 characters.');
  assert.equal(validatePasswordPair('nouveau2026', 'nouveau2026x').confirm, "The passwords don't match.");
  assert.equal(validatePasswordPair('nouveau2026', '').confirm, 'Repeat the new password.');
  setInterfaceLanguageCore('es-ES');
});

// ---------------------------------------------------------------- enlace sin ruta (Supabase vuelve a la Site URL)
test('Supabase sin la ruta (ouiouiapp://#…&type=recovery) se reconoce y va a /reset-password', () => {
  const root = 'ouiouiapp://#access_token=aaa.bbb&expires_at=1&expires_in=3600&refresh_token=rrr&sb=&token_type=bearer&type=recovery';
  assert.deepEqual(parseRecoveryLink(root), { kind: 'tokens', accessToken: 'aaa.bbb', refreshToken: 'rrr' });
  assert.equal(recoveryRedirect(root), '/reset-password');
  assert.equal(recoveryRedirect('exp://192.168.0.10:8081/--/#access_token=a&refresh_token=b&type=recovery'), '/reset-password');
  assert.equal(recoveryRedirect('ouiouiapp://#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'),
    '/reset-password', 'enlace caducado → pantalla controlada, no la anterior');
  assert.equal(recoveryRedirect('exp://192.168.0.10:8081/--/reset-password#access_token=a&refresh_token=b&type=recovery'), '/reset-password');
  assert.equal(recoveryRedirect('/reset-password'), '/reset-password');
});

test('los demás enlaces no se tocan', () => {
  for (const url of ['ouiouiapp://', 'ouiouiapp://session?node=3', 'exp://192.168.0.10:8081/--/', 'exp://192.168.0.10:8081',
    'ouiouiapp://#access_token=a&refresh_token=b&type=signup', 'ouiouiapp://?code=abc', '/legal']) {
    assert.equal(recoveryRedirect(url), null, url);
  }
  assert.equal(isResetPasswordPath('ouiouiapp://reset-password#x=1'), true);
  assert.equal(isResetPasswordPath('ouiouiapp://not-reset-password-x'), false);
});

test('el diagnóstico nunca incluye tokens ni códigos', () => {
  const url = 'ouiouiapp://#access_token=SECRET1&refresh_token=SECRET2&type=recovery&code=SECRET3&token_hash=SECRET4';
  const d = describeLink(url);
  assert.ok(!JSON.stringify(d).includes('SECRET'));
  assert.deepEqual(d, { path: 'ouiouiapp://', hasCode: true, hasTokenHash: true, hasAccessToken: true, hasRefreshToken: true, type: 'recovery', errorCode: '' });
});

// ---------------------------------------------------------------- Expo Router real: URL → ruta
test('Expo Router: qué ruta saca de cada URL (por qué se perdía /reset-password)', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const { extractExpoPathFromURL } = req('expo-router/build/fork/extractPathFromURL');
  const hash = '#access_token=a&refresh_token=b&type=recovery';
  // App instalada
  assert.equal(extractExpoPathFromURL([], `ouiouiapp://${hash}`), '', 'sin la ruta Supabase lleva a «/»: era el fallo');
  assert.equal(extractExpoPathFromURL([], `ouiouiapp://reset-password${hash}`), 'reset-password');
  assert.equal(extractExpoPathFromURL([], recoveryRedirect(`ouiouiapp://${hash}`)), 'reset-password', 'con +native-intent');
  // Expo Go
  const g = globalThis as { expo?: unknown };
  const prev = g.expo;
  g.expo = { modules: { ExpoGo: {} } };
  try {
    assert.equal(extractExpoPathFromURL([], `exp://192.168.0.10:8081/--/reset-password${hash}`), 'reset-password');
    assert.equal(extractExpoPathFromURL([], recoveryRedirect(`exp://192.168.0.10:8081/--/reset-password${hash}`)), 'reset-password');
  } finally {
    g.expo = prev;
  }
});

// ---------------------------------------------------------------- redirectTo del email (el fallo real: redirect_to=ouiouiapp://)
test('redirectTo de la petición: siempre con /reset-password, nunca «ouiouiapp://»', () => {
  // Lo que produce Linking.createURL('/reset-password') en cada entorno
  const expoGo = 'exp://192.168.0.10:8081/--/reset-password';
  const installed = 'ouiouiapp://reset-password';
  assert.equal(passwordResetRequest(' ana@example.org ', expoGo).options.redirectTo, expoGo, 'Expo Go: URL exacta de Expo');
  assert.equal(passwordResetRequest('ana@example.org', installed).options.redirectTo, installed, 'app instalada');
  assert.equal(passwordResetRequest(' ana@example.org ', installed).email, 'ana@example.org');
  assert.equal(recoveryRedirectFrom('ouiouiapp:///reset-password'), 'ouiouiapp:///reset-password', 'variante con triple barra');
  // Cualquier resultado sin la ruta se corrige: jamás se pide volver a la raíz de la app
  for (const bad of ['ouiouiapp://', 'ouiouiapp:///', '', null, undefined, 'exp://192.168.1.2:8081/--/', 'exp://192.168.1.2:8081',
    'ouiouiapp://login', 'https://evil.example/reset-password', 'ouiouiapp://reset-password?x=1', 'otherapp://reset-password']) {
    const r = passwordResetRequest('a@b.c', bad).options.redirectTo;
    assert.notEqual(r, 'ouiouiapp://', String(bad));
    assert.equal(r, 'ouiouiapp://reset-password', `corrige ${String(bad)}`);
  }
  for (const ok of [expoGo, installed, 'exps://u.expo.dev/abc/--/reset-password']) {
    assert.ok(isValidRecoveryRedirect(ok) && passwordResetRequest('a@b.c', ok).options.redirectTo.includes('reset-password'), ok);
  }
});

test('solo hay una llamada a resetPasswordForEmail y usa la URL central', () => {
  const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) { if (f !== '__tests__') walk(p); } else if (/\.(ts|tsx)$/.test(f)) files.push(p);
    }
  };
  walk(root);
  const calls = files.filter((f) => readFileSync(f, 'utf8').includes('resetPasswordForEmail('));
  assert.equal(calls.length, 1, `llamadas: ${calls.join(', ')}`);
  const api = readFileSync(calls[0], 'utf8');
  assert.ok(api.includes('passwordResetRequest(email, getRecoveryRedirectUrl())'), 'usa passwordResetRequest + getRecoveryRedirectUrl');
  assert.ok(!files.some((f) => /redirectTo:\s*['"`]ouiouiapp:\/\/['"`]/.test(readFileSync(f, 'utf8'))), 'ningún redirectTo «ouiouiapp://» escrito a mano');
  const redirect = readFileSync(join(root, 'lib/recovery-redirect.ts'), 'utf8');
  assert.ok(redirect.includes("Linking.createURL('/reset-password')"), 'la URL sale de Linking.createURL (sin IPs escritas a mano)');
  assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(redirect), 'sin IPs');
});
