// Registro de eventos de anuncios: solo en desarrollo, acotado y sin datos sensibles.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adsLog, clearAdsLog, describeAdError, getAdsLog } from '../ads-debug.ts';

const g = globalThis as unknown as { __DEV__?: boolean };

test('DBG1 · en producción (__DEV__ falso o ausente) no registra nada', () => {
  clearAdsLog();
  g.__DEV__ = false; adsLog('LOADED'); assert.equal(getAdsLog().length, 0);
  delete g.__DEV__; adsLog('LOADED'); assert.equal(getAdsLog().length, 0);
});

test('DBG2 · en desarrollo registra, con tope de 40 y orden cronológico', () => {
  g.__DEV__ = true; clearAdsLog();
  const orig = console.log; console.log = () => {};
  try { for (let i = 0; i < 55; i++) adsLog(`e${i}`, 'x'); } finally { console.log = orig; }
  const l = getAdsLog();
  assert.equal(l.length, 40);
  assert.equal(l[0].name, 'e15');
  assert.equal(l.at(-1)!.name, 'e54');
  delete g.__DEV__;
});

test('DBG3 · describeAdError no vuelca objetos enteros', () => {
  assert.equal(describeAdError({ code: 'googleMobileAds/error-code-no-fill', message: 'No fill' }), 'googleMobileAds/error-code-no-fill No fill');
  assert.equal(describeAdError(null), 'desconocido');
  assert.ok(describeAdError({ code: 3, message: 'x'.repeat(500) }).length < 160);
});

test('DBG4 · el código no registra user_ref ni el nonce completo', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../ads-native.ts', import.meta.url), 'utf8') + readFileSync(new URL('../ads.ts', import.meta.url), 'utf8');
  assert.ok(!/adsLog\([^)]*userRef/.test(src) && !/adsLog\([^)]*user_ref/.test(src), 'sin user_ref');
  assert.ok(/nonce\.slice\(0, 8\)/.test(src), 'solo 8 caracteres del nonce');
  assert.ok(!/adsLog\([^)]*\bnonce\}/.test(src.replace(/nonce\.slice\(0, 8\)/g, '')), 'nonce completo nunca');
});
