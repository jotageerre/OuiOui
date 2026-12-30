// Verificación SSV de AdMob con claves ECDSA P-256 propias (nunca se llama a Google ni a AdMob): firma válida/falsa, manipulación,
// clave desconocida, forma exacta del query, DER → r‖s y caché de claves.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { derToRaw, googleKeyProvider, isFreshTimestamp, splitQuery, verifySsv, type KeyProvider } from '../admob-ssv.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** r‖s (64 bytes) → DER, como la envía Google */
function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (v: Uint8Array) => {
    let x = v; while (x.length > 1 && x[0] === 0) x = x.slice(1);
    if (x[0] & 0x80) x = Uint8Array.from([0, ...x]);
    return Uint8Array.from([0x02, x.length, ...x]);
  };
  const r = int(raw.slice(0, 32)), s = int(raw.slice(32));
  return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]);
}

async function makeKey(keyId: string) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return { keyId, pair, base64: b64(spki) };
}
const provider = (...ks: { keyId: string; base64: string }[]): KeyProvider => ({ get: async (id) => ks.find((k) => k.keyId === id) ?? null });

const content = (over: Record<string, string> = {}) => {
  const p = { ad_network: '5450213213286189855', ad_unit: 'ca-app-pub-1111111111111111/2222222222', custom_data: '3f2b8c1e-9d4a-4a4e-8d77-1f0c2b7a9e11',
    reward_amount: '1', reward_item: 'ia', timestamp: '1761900000000', transaction_id: '4D9C2A1B7E5F', user_id: 'a1b2c3d4e5f60718', ...over };
  return Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
};
async function sign(key: Awaited<ReturnType<typeof makeKey>>, c: string, keyId = key.keyId) {
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.pair.privateKey, new TextEncoder().encode(c)));
  return `?${c}&signature=${b64url(rawToDer(raw))}&key_id=${keyId}`;
}

test('S1 · firma válida de la clave correcta → parámetros extraídos (la concesión la decide la base de datos, no este módulo)', async () => {
  const k = await makeKey('3335741209');
  const r = await verifySsv(await sign(k, content()), provider(k));
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.params.customData, '3f2b8c1e-9d4a-4a4e-8d77-1f0c2b7a9e11');
    assert.equal(r.params.transactionId, '4D9C2A1B7E5F');
    assert.equal(r.params.userId, 'a1b2c3d4e5f60718');
    assert.equal(r.params.adUnit, 'ca-app-pub-1111111111111111/2222222222');
    assert.equal(r.params.rewardAmount, 1);
  }
});

test('S2 · firma FALSA (hecha con otra clave) o contenido manipulado → rechazada', async () => {
  const real = await makeKey('1'), attacker = await makeKey('1');
  assert.deepEqual(await verifySsv(await sign(attacker, content()), provider(real)), { ok: false, reason: 'bad_signature' });
  // cambiar el usuario, el nonce, la recompensa o la transacción tras firmar invalida la firma
  const q = await sign(real, content());
  for (const [from, to] of [['user_id=a1b2c3d4e5f60718', 'user_id=ffffffffffffffff'], ['reward_amount=1', 'reward_amount=9'],
    ['transaction_id=4D9C2A1B7E5F', 'transaction_id=OTRA'], ['custom_data=3f2b', 'custom_data=aaaa']]) {
    assert.ok(q.includes(from), from);
    assert.deepEqual(await verifySsv(q.replace(from, to), provider(real)), { ok: false, reason: 'bad_signature' }, to);
  }
  // la firma de un callback no sirve para otro
  const other = await sign(real, content({ transaction_id: 'OTRA' }));
  const swapped = q.split('&signature=')[0] + '&signature=' + other.split('&signature=')[1];
  assert.deepEqual(await verifySsv(swapped, provider(real)), { ok: false, reason: 'bad_signature' });
});

test('S3 · key_id desconocido, firma ausente o forma incorrecta → rechazadas sin lanzar', async () => {
  const k = await makeKey('42');
  const q = await sign(k, content());
  assert.deepEqual(await verifySsv(q.replace('key_id=42', 'key_id=43'), provider(k)), { ok: false, reason: 'unknown_key' });
  for (const bad of ['', '?', '?a=b', `?${content()}`, `?${content()}&signature=abc`, `?${content()}&key_id=42&signature=abc`,
    `?${content()}&signature=!!!&key_id=42`, q + '&extra=1', q.replace('&signature=', '&sig=')]) {
    const r = await verifySsv(bad, provider(k));
    assert.equal(r.ok, false, bad.slice(-30));
  }
  assert.deepEqual(await verifySsv(`?${content()}&signature=AAAA&key_id=42`, provider(k)), { ok: false, reason: 'bad_signature' }, 'DER inválido');
});

test('S4 · firma válida pero sin parámetros obligatorios (p. ej. comprobación de la URL desde AdMob) → missing_params', async () => {
  const k = await makeKey('7');
  const c = 'ad_network=1&timestamp=1';
  assert.deepEqual(await verifySsv(await sign(k, c), provider(k)), { ok: false, reason: 'missing_params' });
});

test('S5 · DER → r‖s: ceros de signo, enteros cortos y estructuras inválidas', () => {
  const r = new Uint8Array(32).fill(0xff), s = new Uint8Array(32); s[31] = 1;     // r con bit alto (lleva 00 delante) y s cortísimo
  const raw = Uint8Array.from([...r, ...s]);
  assert.deepEqual(derToRaw(rawToDer(raw)), raw);
  assert.equal(derToRaw(Uint8Array.from([0x31, 0x00])), null);
  assert.equal(derToRaw(Uint8Array.from([0x30, 0x03, 0x02, 0x01, 0x01])), null);
  assert.equal(derToRaw(new Uint8Array(0)), null);
  const long = Uint8Array.from([0x30, 0x4a, 0x02, 0x25, ...new Uint8Array(0x25).fill(1), 0x02, 0x25, ...new Uint8Array(0x25).fill(1)]);
  assert.equal(derToRaw(long), null, 'enteros de más de 32 bytes');
});

test('S6 · splitQuery exige la forma exacta de Google', () => {
  const ok = splitQuery('?a=1&b=2&signature=AbC-_d&key_id=123')!;
  assert.equal(ok.content, 'a=1&b=2');
  assert.equal(ok.keyId, '123');
  assert.equal(splitQuery('?a=1&key_id=1&signature=x'), null);
  assert.equal(splitQuery('?signature=x&key_id=1'), null, 'sin contenido que firmar');
});

test('S7 · claves de Google: caché, descarga limitada ante key_id desconocidos y lista anterior si falla la red', async () => {
  const k = await makeKey('100');
  let now = 1_000_000, calls = 0, fail = false;
  const f = async () => { calls++; return fail ? new Response('x', { status: 500 }) : new Response(JSON.stringify({ keys: [{ keyId: 100, pem: '', base64: k.base64 }] })); };
  const p = googleKeyProvider(f, () => now);
  assert.equal((await p.get('100'))?.keyId, '100');
  assert.equal((await p.get('100'))?.keyId, '100');
  assert.equal(calls, 1, 'caché');
  for (let i = 0; i < 20; i++) assert.equal(await p.get(String(900 + i)), null);
  assert.ok(calls <= 2, `20 key_id inventados no provocan 20 descargas (${calls})`);
  now += 6 * 60_000;
  await p.get('999');
  assert.ok(calls <= 3);
  now += 25 * 3600_000; fail = true;
  assert.equal((await p.get('100'))?.keyId, '100', 'con la red caída se conserva la lista anterior');
});

test('S8 · el endpoint público no contiene operaciones privilegiadas: solo verifySsv + _ai_ad_redeem', () => {
  const src = readFileSync(join(ROOT, 'supabase/functions/ads-ssv/index.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  const rpcs = [...src.matchAll(/\.rpc\('([a-zA-Z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(rpcs, ['_ai_ad_redeem']);
  assert.ok(!/\.from\(|auth\.admin|storage|delete|update\(|insert\(/.test(src), 'sin acceso directo a tablas');
  assert.ok(src.indexOf('verifySsv(') < src.indexOf('adminClient()'), 'la firma se valida ANTES de crear el cliente privilegiado');
  assert.match(src, /req\.method !== 'GET'/);
  const prepare = readFileSync(join(ROOT, 'supabase/functions/ads-prepare/index.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.deepEqual([...prepare.matchAll(/\.rpc\('([a-zA-Z_]+)'/g)].map((m) => m[1]), ['_ai_ad_prepare']);
  assert.ok(!/_ai_grant_credit|_ai_ad_redeem/.test(prepare), 'preparar no concede');
  assert.match(prepare, /requestUser\(/);
});

test('S9 · frescura del callback: reciente sí; antiguo, futuro lejano o inválido no (Google reintenta solo 5 veces a 1 s)', () => {
  const now = 1_761_900_000_000;
  assert.equal(isFreshTimestamp(String(now - 2000), now), true);
  assert.equal(isFreshTimestamp(String(now - 20 * 60_000), now), false);
  assert.equal(isFreshTimestamp(String(now + 3600_000), now), false);
  for (const bad of ['', 'abc', '0', '-5']) assert.equal(isFreshTimestamp(bad, now), false, bad);
  const src = readFileSync(join(ROOT, 'supabase/functions/ads-ssv/index.ts'), 'utf8');
  assert.ok(src.indexOf('isFreshTimestamp(') < src.indexOf('.rpc('), 'se comprueba antes de tocar la base de datos');
});
