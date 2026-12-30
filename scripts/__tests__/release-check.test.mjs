// check:release · cada comprobación detecta su bloqueo y acepta la configuración correcta
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as L from '../release-check-lib.mjs';
import { missingLegalFields, PENDING } from '../../src/config/legal.ts';

const good = {
  version: '1.0.0-beta.1', scheme: 'ouiouiapp', extra: { supportEmail: 'hola@ejemplo.org' },
  android: { package: 'com.ouioui.app', allowBackup: false, permissions: ['android.permission.RECORD_AUDIO'],
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'] },
  plugins: [['expo-audio', { enableBackgroundPlayback: false }]],
};
const eas = { cli: { appVersionSource: 'remote' }, build: { preview: {}, production: { environment: 'production', autoIncrement: true, android: { buildType: 'app-bundle' } } } };

test('supportEmail vacío → FAIL «supportEmail missing»; válido → PASS', () => {
  assert.equal(L.checkSupportEmail({ extra: { supportEmail: '' } }).status, L.FAIL);
  assert.match(L.checkSupportEmail({ extra: {} }).detail, /supportEmail missing/);
  assert.equal(L.checkSupportEmail(good).status, L.PASS);
});

test('package y versión', () => {
  assert.equal(L.checkPackage(good).status, L.PASS);
  assert.equal(L.checkPackage({ android: { package: 'com.example.app' } }).status, L.FAIL);
  assert.equal(L.checkPackage({ android: {} }).status, L.FAIL);
  assert.equal(L.checkVersion(good, eas).status, L.PASS);
  assert.equal(L.checkVersion({ version: 'beta' }, eas).status, L.FAIL);
  assert.equal(L.checkVersion(good, { cli: {}, build: { production: {} } }).status, L.FAIL, 'sin estrategia de versionCode');
});

test('legal: campos del responsable y marcadores visibles bloquean', () => {
  const empty = { controllerName: null, controllerAddress: null, contactEmail: null, minimumAge: null, governingLaw: { es: null, en: null },
    suspensionPolicy: { es: null, en: null }, changesNotice: { es: null, en: null }, effectiveDate: { es: null, en: null },
    publicUrls: { privacy: null, terms: null, accountDeletion: null }, reviewedByProfessional: false };
  assert.ok(missingLegalFields(empty).includes('controllerName') && missingLegalFields(empty).includes('reviewedByProfessional'));
  assert.equal(L.checkLegalConfig(missingLegalFields(empty)).status, L.FAIL);
  for (const t of [PENDING.es, PENDING.en, 'TODO: revisar', 'CHANGE_ME', 'Política (BORRADOR)']) assert.equal(L.checkLegalTexts(['ok', t]).status, L.FAIL, t);
  assert.equal(L.checkLegalTexts(['Responsable: Ejemplo SL.', 'Ley aplicable: española.']).status, L.PASS);
});

test('URLs públicas: privacidad y borrado obligatorias y https', () => {
  assert.equal(L.checkPublicUrls({ privacy: null, accountDeletion: null }).status, L.FAIL);
  assert.equal(L.checkPublicUrls({ privacy: 'http://x.org/p', accountDeletion: 'https://x.org/d' }).status, L.FAIL);
  assert.equal(L.checkPublicUrls({ privacy: 'https://x.org/p', accountDeletion: 'https://x.org/d' }).status, L.PASS);
});

test('código: localhost, IPs de desarrollo y secretos (los comentarios no cuentan)', () => {
  const r = L.scanAppCode([['a.ts', "fetch('http://192.168.0.10:8081/x')"], ['b.ts', "const k = 'gsk_abcdefghijklmnopqrstuvwxyz'"], ['c.ts', '// localhost en un comentario']]);
  assert.equal(r.local.status, L.FAIL);
  assert.match(r.local.detail, /a\.ts/);
  assert.ok(!r.local.detail.includes('c.ts'));
  assert.equal(r.secret.status, L.FAIL);
  assert.equal(L.scanAppCode([['ok.ts', "const url = process.env.EXPO_PUBLIC_SUPABASE_URL"]]).local.status, L.PASS);
  assert.equal(L.scanDebugCode([['x.ts', 'console.log("hola")']]).status, L.FAIL);
  assert.equal(L.scanDebugCode([['x.ts', 'if (__DEV__) console.log("hola")']]).status, L.PASS);
});

test('.env: solo variables públicas y Supabase https', () => {
  assert.equal(L.checkEnv('EXPO_PUBLIC_SUPABASE_URL=https://abc.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=x').status, L.PASS);
  assert.equal(L.checkEnv('EXPO_PUBLIC_SUPABASE_URL=http://localhost:54321\nEXPO_PUBLIC_SUPABASE_ANON_KEY=x').status, L.FAIL);
  assert.equal(L.checkEnv('EXPO_PUBLIC_SUPABASE_URL=https://abc.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=x\nGROQ_API_KEY=y').status, L.FAIL);
});

test('permisos: extra, sin bloquear, allowBackup y audio en segundo plano', () => {
  assert.equal(L.checkPermissions(good).status, L.PASS);
  assert.equal(L.checkPermissions({ ...good, android: { ...good.android, permissions: ['android.permission.CAMERA'] } }).status, L.FAIL);
  assert.equal(L.checkPermissions({ ...good, android: { ...good.android, allowBackup: true } }).status, L.FAIL);
  assert.equal(L.checkPermissions({ ...good, plugins: [['expo-audio', {}]] }).status, L.FAIL);
});

test('perfiles de EAS e iconos', () => {
  assert.equal(L.checkEasProfiles(eas).status, L.PASS);
  assert.equal(L.checkEasProfiles({ build: { preview: {}, production: { environment: 'production', autoIncrement: true, android: { buildType: 'apk' } } } }).status, L.FAIL);
  const sq = (n, alpha = false) => ({ width: n, height: n, alpha });
  assert.equal(L.checkIcons({ icon: sq(1024), adaptiveForeground: sq(1024, true), monochrome: sq(432, true), splash: sq(1024), playIcon: sq(512) }).status, L.PASS);
  assert.equal(L.checkIcons({ icon: sq(1024), adaptiveForeground: sq(1024, false), monochrome: null, splash: sq(1024), playIcon: null }).status, L.FAIL);
});
