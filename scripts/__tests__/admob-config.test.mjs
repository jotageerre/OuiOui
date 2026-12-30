// Configuración del plugin de AdMob por perfil: pruebas siempre con IDs de prueba; producción solo con IDs reales (o sin anuncios).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { admobPlugin, TEST_APP_IDS } = require('../admob-config.js');
const REAL = { ADMOB_ANDROID_APP_ID: 'ca-app-pub-1234567890123456~1234567890', ADMOB_IOS_APP_ID: 'ca-app-pub-1234567890123456~0987654321' };

test('desarrollo, development y preview: IDs de prueba de Google y consentimiento antes de medir', () => {
  for (const profile of [undefined, 'development', 'preview']) {
    const [name, opts] = admobPlugin(profile, {});
    assert.equal(name, 'react-native-google-mobile-ads');
    assert.equal(opts.androidAppId, TEST_APP_IDS.android);
    assert.equal(opts.iosAppId, TEST_APP_IDS.ios);
    assert.equal(opts.delayAppMeasurementInit, true);
    assert.ok(opts.userTrackingUsageDescription.length > 20);
  }
});

test('producción sin IDs reales: build SIN anuncios (no falla, no lleva el módulo)', () => {
  assert.equal(admobPlugin('production', {}), null);
  assert.equal(admobPlugin('production', { ADMOB_ANDROID_APP_ID: REAL.ADMOB_ANDROID_APP_ID }), null, 'faltan los dos');
});

test('producción con IDs reales: plugin con esos IDs (si los textos legales ya no dicen «sin publicidad»)', () => {
  const root = mkdtempSync(join(tmpdir(), 'ouioui-ads-'));   // proyecto de prueba con los textos ya actualizados
  const [, opts] = admobPlugin('production', REAL, root);
  assert.equal(opts.androidAppId, REAL.ADMOB_ANDROID_APP_ID);
  assert.equal(opts.iosAppId, REAL.ADMOB_IOS_APP_ID);
});

test('la política y los textos de la app YA no afirman «sin publicidad» (describen los anuncios opcionales para adultos)', () => {
  const [, opts] = admobPlugin('production', REAL);   // proyecto real: no lanza
  assert.equal(opts.androidAppId, REAL.ADMOB_ANDROID_APP_ID);
});

test('la barrera sigue activa: un proyecto cuyos textos aún digan «sin publicidad» no puede publicar con anuncios', () => {
  const root = mkdtempSync(join(tmpdir(), 'ouioui-ads-old-'));
  mkdirSync(join(root, 'src/i18n/content'), { recursive: true });
  writeFileSync(join(root, 'src/i18n/content/legal.ts'), "'OuiOui no muestra publicidad, no vende datos.'");
  assert.throws(() => admobPlugin('production', REAL, root), /sin publicidad|política de privacidad/);
});

test('development con el App ID real en el entorno de EAS: se usa ese App ID (los anuncios de la prueba siguen siendo los de demostración de Google)', () => {
  const [, opts] = admobPlugin('development', { ADMOB_ANDROID_APP_ID: REAL.ADMOB_ANDROID_APP_ID });
  assert.equal(opts.androidAppId, REAL.ADMOB_ANDROID_APP_ID);
  assert.equal(opts.iosAppId, TEST_APP_IDS.ios, 'iOS no se usa: sigue el ID de prueba');
});

test('producción con IDs de PRUEBA o mal formados: se rechaza antes de compilar', () => {
  assert.throws(() => admobPlugin('production', { ADMOB_ANDROID_APP_ID: TEST_APP_IDS.android, ADMOB_IOS_APP_ID: REAL.ADMOB_IOS_APP_ID }), /PRUEBA/);
  assert.throws(() => admobPlugin('production', { ADMOB_ANDROID_APP_ID: 'abc', ADMOB_IOS_APP_ID: REAL.ADMOB_IOS_APP_ID }), /formato/);
});

test('app.config.js añade el plugin sin tocar app.json y la configuración de menores/personalización está declarada', () => {
  const cfg = require('../../app.config.js')({ config: structuredClone(require('../../app.json').expo) });
  assert.ok(cfg.plugins.some((p) => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads'));
  assert.ok(!require('../../app.json').expo.plugins.some((p) => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads'));
  const ads = cfg.extra.ads;
  assert.deepEqual([ads.nonPersonalizedOnly, ads.maxAdContentRating, ads.minimumAge], [true, 'PG', 18]);
  assert.ok(!('tagForChildDirectedTreatment' in ads) && !('tagForUnderAgeOfConsent' in ads), 'sin flags deprecados: solo llegan adultos y se usa ageRestrictedTreatment');
});
