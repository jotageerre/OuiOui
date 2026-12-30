// 19 · Versión y contacto: se leen de la configuración; un contacto vacío o inválido queda PENDIENTE (no se inventa).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appVersionInfo } from '../app-info.ts';

test('versión de app.json y build del binario (o Expo Go)', () => {
  const app = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8')).expo;
  const info = appVersionInfo({ version: app.version, nativeBuild: '42', expoGo: false, supportEmail: app.extra?.supportEmail });
  assert.equal(info.version, app.version);
  assert.match(info.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/); // p. ej. 1.0.0-beta.1
  assert.equal(info.build, '42');
  assert.equal(appVersionInfo({ version: null, nativeBuild: null, expoGo: true, supportEmail: null }).version, '—');
});

test('email de soporte: solo si es un email válido configurado', () => {
  assert.equal(appVersionInfo({ version: '1.0.0', nativeBuild: null, expoGo: true, supportEmail: '' }).supportEmail, null);
  assert.equal(appVersionInfo({ version: '1.0.0', nativeBuild: null, expoGo: true, supportEmail: 'no-es-un-email' }).supportEmail, null);
  assert.equal(appVersionInfo({ version: '1.0.0', nativeBuild: null, expoGo: true, supportEmail: ' soporte@ouioui.app ' }).supportEmail, 'soporte@ouioui.app');
});
