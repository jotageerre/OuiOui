// Anuncios recompensados · lógica pura: qué se ofrece, cuándo se considera confirmada la recompensa y que el cliente nunca concede nada.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseBirthYear } from '../ads-age-core.ts';
import { adOffer, baselineOf, phaseForPrepare, rewardConfirmed, VERIFY_DELAYS_MS } from '../ads-core.ts';
import { parseAiCredits, shortDate } from '../ai-credits-core.ts';

const RAW = { enabled: true, daily_limit: 5, free_used: 5, free_remaining: 0, extra_remaining: 0, total_remaining: 0, resets_at: '2026-10-30T23:00:00+00:00',
  ads_enabled: true, ads_daily_cap: 3, ads_left: 3, ads_pending: 0, ads_watched_today: 0, extra_max: 5, extra_ttl_days: 7, extra_expires_at: null,
  can_watch_ad: true, ad_block_reason: null, ads_age: 'adult' };
const c = (over: Record<string, unknown> = {}) => parseAiCredits({ ...RAW, ...over })!;

test('AD1 · el saldo interpreta los campos de anuncios; un servidor antiguo sin ellos da valores neutros', () => {
  const x = c();
  assert.deepEqual([x.adsDailyCap, x.adsLeft, x.extraMax, x.extraTtlDays, x.canWatchAd], [3, 3, 5, 7, true]);
  const old = parseAiCredits({ enabled: true, daily_limit: 5, free_used: 0, free_remaining: 5, extra_remaining: 0, total_remaining: 5, resets_at: RAW.resets_at, ads_enabled: false })!;
  assert.deepEqual([old.adsLeft, old.canWatchAd, old.extraExpiresAt, old.adBlockReason], [0, false, null, null]);
  assert.equal(c({ ad_block_reason: 'hack' }).adBlockReason, null);
  assert.match(shortDate('2026-11-06T10:00:00Z'), /^\d\d\/\d\d$/);
});

test('AD2 · oferta: apagada = nada; sin soporte = aviso; topes = explicación; solo «ready» muestra el botón', () => {
  assert.deepEqual(adOffer(null, true), { kind: 'hidden' });
  assert.deepEqual(adOffer(c({ ads_enabled: false, can_watch_ad: false, ad_block_reason: 'ads_disabled' }), true), { kind: 'hidden' });
  assert.deepEqual(adOffer(c({ enabled: false }), true), { kind: 'hidden' }, 'sin cupo compartido activo no hay nada que ampliar');
  assert.deepEqual(adOffer(c(), false), { kind: 'unsupported' });
  assert.deepEqual(adOffer(c({ can_watch_ad: false, ad_block_reason: 'daily_cap', ads_left: 0 }), true), { kind: 'blocked', reason: 'daily_cap', dailyCap: 3, extraMax: 5 });
  assert.deepEqual(adOffer(c({ can_watch_ad: false, ad_block_reason: 'extra_cap' }), true), { kind: 'blocked', reason: 'extra_cap', dailyCap: 3, extraMax: 5 });
  assert.deepEqual(adOffer(c(), true), { kind: 'ready', adsLeft: 3, ttlDays: 7, extraMax: 5 });
});

test('AD2b · SOLO ADULTOS: menor = nada (ni botón ni mensaje); edad desconocida = comprobación neutral; IA sin presupuesto = no se ofrece', () => {
  assert.deepEqual(adOffer(c({ ads_age: 'not_adult', can_watch_ad: false, ad_block_reason: 'age_not_adult' }), true), { kind: 'hidden' });
  assert.deepEqual(adOffer(c({ ads_age: 'not_adult', can_watch_ad: false, ad_block_reason: 'age_not_adult' }), false), { kind: 'hidden' }, 'ni siquiera el aviso de «no disponible»');
  assert.deepEqual(adOffer(c({ ads_age: 'not_adult' }), true), { kind: 'hidden' }, 'aunque el servidor dijera «puede», un menor no ve nada');
  assert.deepEqual(adOffer(c({ ads_age: 'unknown', can_watch_ad: false, ad_block_reason: 'age_unknown' }), true), { kind: 'age_needed' });
  assert.deepEqual(adOffer(c({ ads_age: 'unknown' }), true), { kind: 'age_needed' }, 'sin edad comprobada nunca «ready»');
  assert.deepEqual(adOffer(c({ can_watch_ad: false, ad_block_reason: 'ai_unavailable' }), true), { kind: 'unavailable' });
  assert.equal(c({ ads_age: 'raro' }).adsAge, 'unknown', 'un valor desconocido se trata como edad desconocida');
  assert.equal(c({ ad_block_reason: 'hack' }).adBlockReason, null);
  assert.equal(parseAiCredits({ enabled: true, daily_limit: 5, free_used: 0, free_remaining: 5, extra_remaining: 0, total_remaining: 5, resets_at: RAW.resets_at, ads_enabled: true })!.adsAge,
    'unknown', 'un servidor antiguo sin campo de edad = desconocida = sin anuncios');
});

test('AD3 · la recompensa solo está confirmada si el SERVIDOR sube el saldo extra o los anuncios vistos', () => {
  const base = baselineOf(c());
  assert.equal(rewardConfirmed(base, c()), false, 'sin cambios en el servidor no hay recompensa (aunque el SDK diga «ganado»)');
  assert.equal(rewardConfirmed(base, c({ extra_remaining: 1, total_remaining: 1 })), true);
  assert.equal(rewardConfirmed(base, c({ ads_watched_today: 1 })), true, 'aunque ya se haya gastado el extra');
  assert.equal(rewardConfirmed(baselineOf(c({ extra_remaining: 2 })), c({ extra_remaining: 1 })), false, 'gastar un extra no es una recompensa');
  assert.ok(VERIFY_DELAYS_MS.reduce((a, b) => a + b, 0) >= 45_000 && VERIFY_DELAYS_MS.reduce((a, b) => a + b, 0) <= 90_000);
});

test('AD4 · razones de ads-prepare → fase de la interfaz', () => {
  assert.equal(phaseForPrepare('daily_cap'), 'blocked');
  assert.equal(phaseForPrepare('extra_cap'), 'blocked');
  assert.equal(phaseForPrepare('not_configured'), 'no_fill');
  assert.equal(phaseForPrepare('ads_disabled'), 'no_fill');
  assert.equal(phaseForPrepare(undefined), 'error');
});

test('AD5 · el cliente no puede conceder créditos: ningún código de la app escribe créditos ni llama a las RPC privilegiadas', () => {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
  for (const f of ['src/lib/ads.ts', 'src/lib/ads-native.ts', 'src/lib/ads-core.ts', 'src/components/RewardedAdOffer.tsx', 'src/components/AiCreditsIndicator.tsx', 'src/components/AdsPrivacyRow.tsx', 'src/lib/ads-age.ts']) {
    const src = readFileSync(join(root, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/_ai_grant_credit|_ai_ad_redeem|_ai_ad_prepare|ai_credit_grants|ai_ad_sessions/.test(src), `${f} no toca créditos`);
    assert.ok(!/\.from\(/.test(src), `${f} sin acceso directo a tablas`);
  }
  const ads = readFileSync(join(root, 'src/lib/ads.ts'), 'utf8');
  assert.deepEqual([...ads.matchAll(/functions\.invoke[^(]*\(\s*'([a-z-]+)'/g)].map((m) => m[1]), ['ads-prepare']);
  assert.deepEqual([...ads.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1]), []);
  const age = readFileSync(join(root, 'src/lib/ads-age.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.deepEqual([...age.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1]), ['set_my_age_band']);
  assert.ok(!/AsyncStorage|SecureStore|localStorage/.test(age), 'el año de nacimiento no se guarda en el dispositivo');
  // el módulo nativo solo se importa en un sitio y de forma perezosa
  const importers = ['src/lib/ads.ts', 'src/lib/ads-core.ts', 'src/components/RewardedAdOffer.tsx', 'src/components/AiCreditsIndicator.tsx', 'src/components/AdsPrivacyRow.tsx']
    .filter((f) => /from 'react-native-google-mobile-ads'|require\('react-native-google-mobile-ads'\)/.test(readFileSync(join(root, f), 'utf8')));
  assert.deepEqual(importers, []);
  assert.match(readFileSync(join(root, 'src/lib/ads-native.ts'), 'utf8'), /require\('react-native-google-mobile-ads'\)/);
  assert.ok(!/^import .* from 'react-native-google-mobile-ads'/m.test(readFileSync(join(root, 'src/lib/ads-native.ts'), 'utf8')), 'import estático prohibido (rompería Expo Go)');
});

test('AD6 · año de nacimiento: solo 4 cifras entre 1900 y el año actual', () => {
  const now = new Date(2026, 9, 31);
  assert.equal(parseBirthYear('1990', now), 1990);
  assert.equal(parseBirthYear(' 2008 ', now), 2008);
  for (const bad of ['', '90', '19900', 'abcd', '1899', '2027', '12.5', '-1990']) assert.equal(parseBirthYear(bad, now), null, bad);
});
