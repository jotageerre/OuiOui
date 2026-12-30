// app.config.js por perfil: la development build es otra app (no pisa la tuya) y los demás perfiles conservan su identificador y sus comprobaciones.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const base = () => structuredClone(require('../../app.json').expo);
const env = { EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'x' };
const build = (profile, extra = {}) => {   // APP_VARIANT lo pone eas.json en el perfil development
  const saved = { ...process.env };
  Object.assign(process.env, extra); if (profile) process.env.EAS_BUILD_PROFILE = profile; else delete process.env.EAS_BUILD_PROFILE;
  try { delete require.cache[require.resolve('../../app.config.js')]; return require('../../app.config.js')({ config: base() }); }
  finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
};

test('development: otro identificador y otro nombre (no sobrescribe la app actual)', () => {
  const c = build('development', { ...env, APP_VARIANT: 'development' });
  assert.equal(c.android.package, 'com.ouioui.app.dev');
  assert.equal(c.name, 'OuiOui Dev');
  assert.equal(c.scheme, require('../../app.json').expo.scheme, 'mismo scheme: el servidor de desarrollo abre esta build');
});

test('production, preview y Expo Go conservan com.ouioui.app y el nombre', () => {
  for (const p of ['preview', undefined]) {
    const c = build(p, p ? env : {});
    assert.equal(c.android.package, 'com.ouioui.app');
    assert.equal(c.name, 'OuiOui');
  }
  // production sigue exigiendo el email de soporte (comprobación previa a publicar) y conserva el identificador definitivo
  assert.throws(() => build('production', env), /supportEmail/);
});

test('development sin las variables públicas de Supabase se rechaza (no sale una build sin backend)', () => {
  const saved = { u: process.env.EXPO_PUBLIC_SUPABASE_URL, k: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY };
  delete process.env.EXPO_PUBLIC_SUPABASE_URL; delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  try { assert.throws(() => build('development', { APP_VARIANT: 'development' }), /Faltan variables/); }
  finally { if (saved.u) process.env.EXPO_PUBLIC_SUPABASE_URL = saved.u; if (saved.k) process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = saved.k; }
});

test('eas.json: el perfil development es un APK de cliente de desarrollo con APP_VARIANT; production es AAB con el identificador definitivo', () => {
  const eas = require('../../eas.json').build;
  assert.equal(eas.development.developmentClient, true);
  assert.equal(eas.development.android.buildType, 'apk');
  assert.equal(eas.development.env.APP_VARIANT, 'development');
  assert.equal(eas.development.distribution, 'internal');
  assert.equal(eas.production.android.buildType, 'app-bundle');
  assert.ok(!eas.production.env && !eas.preview.env, 'solo development cambia el identificador');
});
